/**
 * Read-only preflight for agent benchmark infrastructure.
 * Reports connectivity, quota, and fixture readiness without storing keys.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { config } from "../../config.js";
import { getCloudDb, getPlatformMeta } from "../../core-db.js";
import { decryptSecret } from "../holdings/crypto-box.js";
import { runBenchFixtureBaseline } from "./bench-artifacts.js";
import { TOOL_PACK_NAMES } from "./tool-packs.js";

export type BenchPreflightCheck = {
  name: string;
  ok: boolean;
  detail: string;
};

export type BenchQuotaProvider =
  | "cohere"
  | "nvidia_nim"
  | "openrouter"
  | "routeway";

export type BenchQuotaCandidate = {
  provider: BenchQuotaProvider;
  ok: boolean;
  remaining: number | null;
  limit: number | null;
  modelId: string | null;
  latencyMs: number | null;
  detail: string;
};

export type BenchPreflight = {
  ok: boolean;
  checks: BenchPreflightCheck[];
  quotaCandidates: BenchQuotaCandidate[];
  recommendedThirdSeat: BenchQuotaCandidate | null;
};

const OPENROUTER_KEY_URL = "https://openrouter.ai/api/v1/key";
const OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models";
const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
const OPENROUTER_THIRD_SEAT = "nvidia/nemotron-3-ultra-550b-a55b:free";
/** Live Cohere catalog id. The product catalog also accepts the hyphen alias. */
const COHERE_THIRD_SEAT = "north-mini-code-1.0";
const COHERE_PRODUCT_ALIAS = "north-mini-code-1-0";
const COHERE_MODELS_URL = "https://api.cohere.ai/compatibility/v1/models";
const COHERE_CHAT_URL = "https://api.cohere.ai/compatibility/v1/chat/completions";
/** NIM does not expose a daily-remaining header, so tool verification is the gate. */
const NIM_THIRD_SEAT = "stepfun-ai/step-5-preview";
const NIM_MODELS_URL = "https://integrate.api.nvidia.com/v1/models";
const NIM_CHAT_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const MIN_THIRD_SEAT_HEADROOM = 40;
const ROUTEWAY_THIRD_SEAT = "minimax-m3.1-flash:free";
const ROUTEWAY_MODELS_URL = "https://api.routeway.ai/v1/models";
const ROUTEWAY_CHAT_URL = "https://api.routeway.ai/v1/chat/completions";
const META_OPENROUTER = "godmode_inference.openrouter_api_key_enc";
const META_FREE_BAG = "godmode_inference.free_provider_keys_enc";

function checkVersion(name: string, args: string[]): BenchPreflightCheck {
  try {
    const out = execFileSync(name, args, {
      encoding: "utf8",
      timeout: 10_000,
      stdio: ["ignore", "pipe", "pipe"],
      shell: process.platform === "win32",
    });
    return { name, ok: true, detail: out.trim().slice(0, 200) };
  } catch (err) {
    return {
      name,
      ok: false,
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

function checkOpencodeModel(): BenchPreflightCheck {
  try {
    const out = execFileSync("opencode", ["models"], {
      encoding: "utf8",
      timeout: 15_000,
      stdio: ["ignore", "pipe", "pipe"],
      shell: process.platform === "win32",
    });
    const ok = out.includes("opencode/big-pickle");
    return {
      name: "opencode-model",
      ok,
      detail: ok ? "opencode/big-pickle" : "opencode/big-pickle missing",
    };
  } catch (err) {
    return {
      name: "opencode-model",
      ok: false,
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

async function checkLocalEndpoint(): Promise<BenchPreflightCheck> {
  const host = String(process.env.LLAMA_SERVER_HOST ?? "127.0.0.1").trim();
  const port = String(process.env.LLAMA_SERVER_PORT ?? "8080").trim();
  const url = `http://${host}:${port}/v1/models`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) {
      return { name: "local-gemma", ok: false, detail: `HTTP ${res.status}` };
    }
    const body = (await res.json()) as { data?: Array<{ id?: string }> };
    const ids = (body.data ?? []).map((m) => String(m.id ?? ""));
    if (ids.length === 0) {
      return { name: "local-gemma", ok: false, detail: "no models" };
    }
    const modelId = ids[0];
    const completionUrl = url.replace(/\/models$/, "/chat/completions");
    const completion = await fetch(completionUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: modelId,
        messages: [{ role: "user", content: "Reply with OK." }],
        max_tokens: 1,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    return {
      name: "local-gemma",
      ok: completion.ok,
      detail: `${modelId}; completion HTTP ${completion.status}`,
    };
  } catch (err) {
    return {
      name: "local-gemma",
      ok: false,
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function errorDetail(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.replace(/\s+/g, " ").trim().slice(0, 240) || "request failed";
}

/**
 * Narrow supply read for preflight. This mirrors the Admin supply resolution
 * for these providers without importing the full inference stack, which has an
 * existing public-channels cycle in compiled ESM. Keys are used for the
 * request only and never included in returned details.
 */
function readMetaSecret(key: string): string | null {
  try {
    const enc = getPlatformMeta(getCloudDb(), key);
    if (!enc) return null;
    return decryptSecret(enc).trim() || null;
  } catch {
    return null;
  }
}

function benchSupplyKey(provider: BenchQuotaProvider): string | null {
  if (provider === "openrouter") {
    return (
      readMetaSecret(META_OPENROUTER) ||
      process.env.OPENROUTER_API_KEY?.trim() ||
      process.env.TRIAL_PLATFORM_API_KEY?.trim() ||
      null
    );
  }
  const rawBag = readMetaSecret(META_FREE_BAG);
  if (rawBag) {
    try {
      const bag = JSON.parse(rawBag) as Record<string, unknown>;
      const slot =
        provider === "cohere"
          ? bag.cohere
          : provider === "nvidia_nim"
            ? bag.nvidia_nim
            : bag.routeway;
      if (typeof slot === "string" && slot.trim()) return slot.trim();
    } catch {
      // fall through to env
    }
  }
  if (provider === "cohere") return process.env.COHERE_API_KEY?.trim() || null;
  if (provider === "nvidia_nim") {
    return (
      process.env.NVIDIA_NIM_API_KEY?.trim() ||
      process.env.NVIDIA_API_KEY?.trim() ||
      null
    );
  }
  return process.env.ROUTEWAY_API_KEY?.trim() || null;
}

function modelIdsFromPayload(payload: unknown): string[] {
  const rows = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object"
      ? (payload as { data?: unknown }).data ??
        (payload as { models?: unknown }).models ??
        []
      : [];
  if (!Array.isArray(rows)) return [];
  return rows
    .map((row) =>
      row && typeof row === "object"
        ? String((row as { id?: unknown }).id ?? (row as { name?: unknown }).name ?? "")
        : ""
    )
    .filter(Boolean);
}

/** Pure parser so quota behavior is testable without a live key. */
export function parseOpenRouterQuota(payload: unknown): {
  remaining: number | null;
  limit: number | null;
} {
  const data =
    payload && typeof payload === "object"
      ? (payload as { data?: unknown }).data ?? payload
      : {};
  const free =
    data && typeof data === "object"
      ? (data as { free_model_daily_requests?: unknown })
          .free_model_daily_requests ?? {}
      : {};
  const row = free && typeof free === "object" ? (free as Record<string, unknown>) : {};
  return {
    remaining: num(row.remaining ?? row.dailyRemaining ?? row.requests_remaining),
    limit: num(row.limit ?? row.daily ?? row.requests ?? row.requestLimit),
  };
}

/** Cohere exposes trial headroom in response headers, not a usage endpoint. */
export function parseCohereQuota(headers: Headers): {
  remaining: number | null;
  limit: number | null;
  monthlyLimit: number | null;
} {
  return {
    remaining: num(headers.get("x-trial-endpoint-call-remaining")),
    limit: num(headers.get("x-trial-endpoint-call-limit")),
    monthlyLimit: num(headers.get("x-endpoint-monthly-call-limit")),
  };
}

/** Routeway reports daily and minute headroom on each completion response. */
export function parseRoutewayQuota(headers: Headers): {
  remaining: number | null;
  limit: number | null;
  minuteRemaining: number | null;
} {
  return {
    remaining: num(headers.get("x-ratelimit-remaining-day")),
    limit: num(headers.get("x-ratelimit-limit-day")),
    minuteRemaining: num(headers.get("x-ratelimit-remaining-minute")),
  };
}

export function recommendBenchThirdSeat(
  candidates: BenchQuotaCandidate[]
): BenchQuotaCandidate | null {
  // Tool rounds consume several provider calls per trial. A ten-trial seat
  // needs a counted allowance well above ten, so smaller allowances stay smoke
  // only. NIM reports no daily remaining count, so a live tool-verified
  // completion is its headroom proof.
  const eligible = candidates
    .filter(
      (c) =>
        c.ok &&
        c.modelId &&
        (c.remaining == null || c.remaining >= MIN_THIRD_SEAT_HEADROOM)
    )
    .sort((a, b) => {
      // Unmetered, tool-verified capacity outranks a small counted allowance.
      if (a.remaining == null && b.remaining != null) return -1;
      if (b.remaining == null && a.remaining != null) return 1;
      const diff = (b.remaining ?? 0) - (a.remaining ?? 0);
      if (diff !== 0) return diff;
      // Ties keep Cohere: the requirement says use OpenRouter only when it has
      // strictly more daily headroom.
      return a.provider === "cohere" ? -1 : 1;
    });
  return eligible[0] ?? null;
}

async function probeOpenRouterQuota(
  key: string
): Promise<BenchQuotaCandidate> {
  const started = Date.now();
  const headers = { Authorization: `Bearer ${key}` };
  try {
    const res = await fetch(OPENROUTER_KEY_URL, {
      headers,
      signal: AbortSignal.timeout(6_000),
    });
    if (!res.ok) {
      return {
        provider: "openrouter",
        ok: false,
        remaining: null,
        limit: null,
        modelId: null,
        latencyMs: Date.now() - started,
        detail: `key endpoint HTTP ${res.status}`,
      };
    }
    const { remaining, limit } = parseOpenRouterQuota(await res.json());
    let modelId: string | null = OPENROUTER_THIRD_SEAT;
    try {
      const modelsRes = await fetch(OPENROUTER_MODELS_URL, {
        headers,
        signal: AbortSignal.timeout(6_000),
      });
      if (modelsRes.ok) {
        const ids = modelIdsFromPayload(await modelsRes.json());
        if (!ids.includes(OPENROUTER_THIRD_SEAT)) modelId = null;
      }
    } catch {
      // Quota is authoritative; the pinned model is rechecked in smoke trials.
    }
    let completionStatus = 0;
    if (modelId) {
      try {
        const completion = await fetch(OPENROUTER_CHAT_URL, {
          method: "POST",
          headers: {
            ...headers,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: modelId,
            messages: [{ role: "user", content: "Reply with OK." }],
            max_tokens: 1,
          }),
          signal: AbortSignal.timeout(20_000),
        });
        completionStatus = completion.status;
      } catch {
        completionStatus = 0;
      }
    }
    return {
      provider: "openrouter",
      ok:
        remaining != null &&
        remaining > 0 &&
        modelId != null &&
        completionStatus === 200,
      remaining,
      limit,
      modelId,
      latencyMs: Date.now() - started,
      detail: `remaining=${remaining ?? "unknown"}, limit=${limit ?? "unknown"}, model=${modelId ?? "missing"}, completion=${completionStatus || "failed"}`,
    };
  } catch (err) {
    return {
      provider: "openrouter",
      ok: false,
      remaining: null,
      limit: null,
      modelId: null,
      latencyMs: Date.now() - started,
      detail: errorDetail(err),
    };
  }
}

async function probeCohereQuota(key: string): Promise<BenchQuotaCandidate> {
  const started = Date.now();
  const headers = { Authorization: `Bearer ${key}` };
  try {
    const modelsRes = await fetch(COHERE_MODELS_URL, {
      headers,
      signal: AbortSignal.timeout(6_000),
    });
    if (!modelsRes.ok) {
      return {
        provider: "cohere",
        ok: false,
        remaining: null,
        limit: null,
        modelId: null,
        latencyMs: Date.now() - started,
        detail: `models endpoint HTTP ${modelsRes.status}`,
      };
    }
    const ids = modelIdsFromPayload(await modelsRes.json());
    const modelId =
      ids.find((id) => id.toLowerCase() === COHERE_THIRD_SEAT) ??
      ids.find((id) => id.toLowerCase() === COHERE_PRODUCT_ALIAS) ??
      null;
    if (!modelId) {
      return {
        provider: "cohere",
        ok: false,
        remaining: null,
        limit: null,
        modelId: null,
        latencyMs: Date.now() - started,
        detail: `model missing (${COHERE_THIRD_SEAT} / ${COHERE_PRODUCT_ALIAS})`,
      };
    }

    // The /models quota headers are stale on this trial key; completion
    // headers are authoritative for remaining daily-use headroom.
    const completion = await fetch(COHERE_CHAT_URL, {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: modelId,
        messages: [{ role: "user", content: "Reply with OK." }],
        max_tokens: 1,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!completion.ok) {
      return {
        provider: "cohere",
        ok: false,
        remaining: null,
        limit: null,
        modelId,
        latencyMs: Date.now() - started,
        detail: `completion HTTP ${completion.status}`,
      };
    }
    const quota = parseCohereQuota(completion.headers);
    return {
      provider: "cohere",
      ok: quota.remaining != null && quota.remaining > 0,
      remaining: quota.remaining,
      limit: quota.limit,
      modelId,
      latencyMs: Date.now() - started,
      detail: `remaining=${quota.remaining ?? "unknown"}, trialLimit=${quota.limit ?? "unknown"}, monthlyLimit=${quota.monthlyLimit ?? "unknown"}, model=${modelId}, alias=${COHERE_PRODUCT_ALIAS}`,
    };
  } catch (err) {
    return {
      provider: "cohere",
      ok: false,
      remaining: null,
      limit: null,
      modelId: null,
      latencyMs: Date.now() - started,
      detail: errorDetail(err),
    };
  }
}

async function probeNimQuota(key: string): Promise<BenchQuotaCandidate> {
  const started = Date.now();
  const headers = { Authorization: `Bearer ${key}` };
  try {
    const modelsRes = await fetch(NIM_MODELS_URL, {
      headers,
      signal: AbortSignal.timeout(6_000),
    });
    if (!modelsRes.ok) {
      return {
        provider: "nvidia_nim",
        ok: false,
        remaining: null,
        limit: null,
        modelId: null,
        latencyMs: Date.now() - started,
        detail: `models endpoint HTTP ${modelsRes.status}`,
      };
    }
    const ids = modelIdsFromPayload(await modelsRes.json());
    const modelId = ids.find((id) => id.toLowerCase() === NIM_THIRD_SEAT) ?? null;
    if (!modelId) {
      return {
        provider: "nvidia_nim",
        ok: false,
        remaining: null,
        limit: null,
        modelId: null,
        latencyMs: Date.now() - started,
        detail: `model missing (${NIM_THIRD_SEAT})`,
      };
    }

    const completion = await fetch(NIM_CHAT_URL, {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: modelId,
        messages: [{ role: "user", content: "Call the ping tool once." }],
        tools: [
          {
            type: "function",
            function: {
              name: "ping",
              description: "Return pong",
              parameters: {
                type: "object",
                properties: {},
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "ping" } },
        max_tokens: 256,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!completion.ok) {
      return {
        provider: "nvidia_nim",
        ok: false,
        remaining: null,
        limit: null,
        modelId,
        latencyMs: Date.now() - started,
        detail: `tool completion HTTP ${completion.status}`,
      };
    }
    const payload = (await completion.json()) as {
      choices?: Array<{
        message?: { tool_calls?: unknown[] };
      }>;
    };
    const toolCalls = payload.choices?.[0]?.message?.tool_calls?.length ?? 0;
    if (toolCalls < 1) {
      return {
        provider: "nvidia_nim",
        ok: false,
        remaining: null,
        limit: null,
        modelId,
        latencyMs: Date.now() - started,
        detail: "tool completion returned no tool calls",
      };
    }
    return {
      provider: "nvidia_nim",
      ok: true,
      remaining: null,
      limit: null,
      modelId,
      latencyMs: Date.now() - started,
      detail: `quota=not-exposed, toolCompletion=200, toolCalls=${toolCalls}, model=${modelId}`,
    };
  } catch (err) {
    return {
      provider: "nvidia_nim",
      ok: false,
      remaining: null,
      limit: null,
      modelId: null,
      latencyMs: Date.now() - started,
      detail: errorDetail(err),
    };
  }
}

async function probeRoutewayQuota(key: string): Promise<BenchQuotaCandidate> {
  const started = Date.now();
  const headers = { Authorization: `Bearer ${key}` };
  try {
    const modelsRes = await fetch(ROUTEWAY_MODELS_URL, {
      headers,
      signal: AbortSignal.timeout(6_000),
    });
    if (!modelsRes.ok) {
      return {
        provider: "routeway",
        ok: false,
        remaining: null,
        limit: null,
        modelId: null,
        latencyMs: Date.now() - started,
        detail: `models endpoint HTTP ${modelsRes.status}`,
      };
    }
    const ids = modelIdsFromPayload(await modelsRes.json());
    const modelId = ids.find(
      (id) => id.toLowerCase() === ROUTEWAY_THIRD_SEAT
    ) ?? null;
    if (!modelId) {
      return {
        provider: "routeway",
        ok: false,
        remaining: null,
        limit: null,
        modelId: null,
        latencyMs: Date.now() - started,
        detail: `model missing (${ROUTEWAY_THIRD_SEAT})`,
      };
    }

    const completion = await fetch(ROUTEWAY_CHAT_URL, {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: modelId,
        messages: [{ role: "user", content: "Call the ping tool once." }],
        tools: [
          {
            type: "function",
            function: {
              name: "ping",
              description: "Return pong",
              parameters: {
                type: "object",
                properties: {},
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "ping" } },
        max_tokens: 64,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!completion.ok) {
      return {
        provider: "routeway",
        ok: false,
        remaining: null,
        limit: null,
        modelId,
        latencyMs: Date.now() - started,
        detail: `completion HTTP ${completion.status}`,
      };
    }
    const quota = parseRoutewayQuota(completion.headers);
    return {
      provider: "routeway",
      ok: quota.remaining != null && quota.remaining > 0,
      remaining: quota.remaining,
      limit: quota.limit,
      modelId,
      latencyMs: Date.now() - started,
      detail: `remaining=${quota.remaining ?? "unknown"}, dayLimit=${quota.limit ?? "unknown"}, minuteRemaining=${quota.minuteRemaining ?? "unknown"}, model=${modelId}`,
    };
  } catch (err) {
    return {
      provider: "routeway",
      ok: false,
      remaining: null,
      limit: null,
      modelId: null,
      latencyMs: Date.now() - started,
      detail: errorDetail(err),
    };
  }
}

export async function probeBenchQuota(
  provider: BenchQuotaProvider
): Promise<BenchQuotaCandidate> {
  const key = benchSupplyKey(provider);
  if (!key) {
    return {
      provider,
      ok: false,
      remaining: null,
      limit: null,
      modelId: null,
      latencyMs: null,
      detail: "no supply key",
    };
  }
  if (provider === "openrouter") return probeOpenRouterQuota(key);
  if (provider === "routeway") return probeRoutewayQuota(key);
  if (provider === "nvidia_nim") return probeNimQuota(key);
  return probeCohereQuota(key);
}

export async function runBenchPreflight(): Promise<BenchPreflight> {
  const codingTools = TOOL_PACK_NAMES.coding.map((n) => String(n));
  const scaffoldDir = path.resolve(
    config.repoRoot || process.cwd(),
    "apps/bridge/data/scaffolds/plugin-domain"
  );
  const fixture = runBenchFixtureBaseline();
  const quotaCandidates = await Promise.all([
    probeBenchQuota("cohere"),
    probeBenchQuota("nvidia_nim"),
    probeBenchQuota("openrouter"),
    probeBenchQuota("routeway"),
  ]);
  const recommendedThirdSeat = recommendBenchThirdSeat(quotaCandidates);
  const checks: BenchPreflightCheck[] = [
    checkVersion("node", ["--version"]),
    checkVersion("npm", ["--version"]),
    checkVersion("opencode", ["--version"]),
    checkOpencodeModel(),
    await checkLocalEndpoint(),
    {
      name: "coding-tool-pack",
      ok:
        codingTools.includes("scaffold_plugin") &&
        codingTools.includes("build_plugin"),
      detail: "scaffold_plugin,build_plugin",
    },
    {
      name: "plugin-scaffold-template",
      ok: fs.existsSync(path.join(scaffoldDir, "godmode.plugin.json")),
      detail: scaffoldDir,
    },
    {
      name: "third-seat-quota",
      ok: recommendedThirdSeat != null,
      detail: recommendedThirdSeat
        ? `${recommendedThirdSeat.provider}:${recommendedThirdSeat.modelId} remaining=${recommendedThirdSeat.remaining ?? "unmetered"}`
        : quotaCandidates
            .map((c) => `${c.provider}: ${c.detail}`)
            .join("; "),
    },
    {
      name: "fixture-baseline",
      ok: fixture.pass,
      detail: JSON.stringify(fixture.gates),
    },
  ];
  return {
    ok: checks.every((c) => c.ok),
    checks,
    quotaCandidates,
    recommendedThirdSeat,
  };
}
