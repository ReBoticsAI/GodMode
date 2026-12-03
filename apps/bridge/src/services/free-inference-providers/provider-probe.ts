/**
 * Live probe of Admin (or any) OpenAI-compatible supply endpoints.
 * Prefers provider /models + rate-limit response headers over static catalogs.
 */

import {
  getFreeProvider,
  listActiveFreeProviders,
} from "./registry.js";
import {
  resolveCloudflareWorkersAiAccountId,
  resolveGodModeInferenceSupplyKey,
  supplyBaseUrlForProvider,
  type GodModeInferenceProvider,
} from "../godmode-inference-supply.js";

export type ProbedModel = {
  id: string;
  label: string;
  ownedBy?: string;
  contextLength?: number;
  /** Heuristic from id / metadata when the API does not declare tools. */
  capabilities: string[];
  /**
   * true when the /models payload marks zero price or a free route.
   * false when pricing is present and non-zero.
   * null when the API does not expose a free/paid signal.
   */
  free: boolean | null;
};

export type ProbeRateLimits = {
  limitRequests?: number;
  remainingRequests?: number;
  resetRequests?: string;
  limitTokens?: number;
  remainingTokens?: number;
  resetTokens?: string;
  retryAfterSec?: number;
  raw: Record<string, string>;
};

export type ProviderProbeResult = {
  providerId: string;
  label: string;
  ok: boolean;
  status?: number;
  error?: string;
  baseUrl: string;
  modelsUrl: string;
  latencyMs: number;
  models: ProbedModel[];
  rateLimits: ProbeRateLimits;
  docsUrl?: string;
  probedAt: string;
};

const RATE_HEADER_ALIASES: Array<[keyof Omit<ProbeRateLimits, "raw">, string[]]> = [
  ["limitRequests", ["x-ratelimit-limit-requests", "x-ratelimit-limit"]],
  ["remainingRequests", ["x-ratelimit-remaining-requests", "x-ratelimit-remaining"]],
  ["resetRequests", ["x-ratelimit-reset-requests", "x-ratelimit-reset"]],
  ["limitTokens", ["x-ratelimit-limit-tokens", "x-ratelimit-limit-tokens-minute"]],
  ["remainingTokens", ["x-ratelimit-remaining-tokens"]],
  ["resetTokens", ["x-ratelimit-reset-tokens"]],
];

function parseRateLimits(headers: Headers): ProbeRateLimits {
  const raw: Record<string, string> = {};
  headers.forEach((value, key) => {
    const k = key.toLowerCase();
    if (
      k.includes("ratelimit") ||
      k.includes("rate-limit") ||
      k === "retry-after" ||
      k.startsWith("x-")
    ) {
      raw[k] = value;
    }
  });
  const out: ProbeRateLimits = { raw };
  for (const [field, names] of RATE_HEADER_ALIASES) {
    for (const name of names) {
      const v = headers.get(name);
      if (v == null || v === "") continue;
      if (
        field === "limitRequests" ||
        field === "remainingRequests" ||
        field === "limitTokens" ||
        field === "remainingTokens"
      ) {
        const n = Number(v);
        if (Number.isFinite(n)) (out as Record<string, unknown>)[field] = n;
      } else {
        (out as Record<string, unknown>)[field] = v;
      }
      break;
    }
  }
  const retry = headers.get("retry-after");
  if (retry) {
    const n = Number(retry);
    if (Number.isFinite(n)) out.retryAfterSec = n;
  }
  return out;
}

function inferCapabilities(modelId: string, meta?: Record<string, unknown>): string[] {
  const caps = new Set<string>();
  const id = modelId.toLowerCase();
  const blob = `${id} ${JSON.stringify(meta ?? {}).toLowerCase()}`;
  if (/tool|function|agent|code|coder|devstral|qwen.*coder/.test(blob)) {
    caps.add("tools");
  }
  if (/vision|vl|omni|gemini|gpt-4o|claude-3|llama-4|gemma-3|gemma-4/.test(blob)) {
    caps.add("vision");
  }
  if (/long|128k|200k|1m|context|flash/.test(blob)) {
    caps.add("long_context");
  }
  // Default free chat models often support tools via OpenAI-compatible APIs.
  if (caps.size === 0 && !/embed|whisper|tts|image|moderation/.test(id)) {
    caps.add("chat");
  }
  return [...caps];
}

function modelsUrlForBase(baseUrl: string): string {
  const base = baseUrl.replace(/\/$/, "");
  if (base.endsWith("/v1")) return `${base}/models`;
  if (base.includes("/openai/v1")) return `${base.replace(/\/$/, "")}/models`;
  return `${base}/models`;
}

/** Detect free vs paid from OpenRouter-style pricing and free route ids. */
export function inferModelFree(
  modelId: string,
  meta?: Record<string, unknown>
): boolean | null {
  const id = modelId.toLowerCase();
  if (
    id.endsWith(":free") ||
    id.includes("/free") ||
    /(^|[/-])free([/-]|$)/.test(id)
  ) {
    return true;
  }
  if (!meta) return null;

  if (meta.free === true || meta.is_free === true) return true;
  if (meta.free === false || meta.is_free === false) return false;
  const tier = String(meta.tier ?? meta.pricing_tier ?? "").toLowerCase();
  if (tier === "free") return true;
  if (tier === "paid" || tier === "pro") return false;

  const pricing = meta.pricing;
  if (pricing && typeof pricing === "object") {
    const p = pricing as Record<string, unknown>;
    const prompt = Number(p.prompt ?? p.input ?? NaN);
    const completion = Number(p.completion ?? p.output ?? NaN);
    if (Number.isFinite(prompt) && Number.isFinite(completion)) {
      return prompt === 0 && completion === 0;
    }
  }

  // OpenCode / models.dev v2: cost.text.input.price + cost.text.output.price
  const cost = meta.cost;
  if (cost && typeof cost === "object") {
    const c = cost as Record<string, unknown>;
    const text = c.text;
    if (text && typeof text === "object") {
      const t = text as Record<string, unknown>;
      const inp = t.input;
      const out = t.output;
      const ip =
        inp && typeof inp === "object"
          ? Number((inp as Record<string, unknown>).price ?? NaN)
          : Number(inp ?? NaN);
      const op =
        out && typeof out === "object"
          ? Number((out as Record<string, unknown>).price ?? NaN)
          : Number(out ?? NaN);
      if (Number.isFinite(ip) && Number.isFinite(op)) {
        return ip === 0 && op === 0;
      }
    }
    const flatIn = Number(c.input ?? NaN);
    const flatOut = Number(c.output ?? NaN);
    if (Number.isFinite(flatIn) && Number.isFinite(flatOut)) {
      return flatIn === 0 && flatOut === 0;
    }
  }
  return null;
}

const OPENCODE_MODELS_URL = "https://opencode.ai/inference/v1/models";
const OPENCODE_GO_MODELS_URL = "https://opencode.ai/inference/go/v1/models";

/** Merge OpenCode Models + Go OpenAI-shaped /models lists (same Console key). */
export function mergeOpenCodeModelPayloads(
  ...payloads: unknown[]
): { object: string; data: unknown[] } {
  const byId = new Map<string, unknown>();
  for (const payload of payloads) {
    const rows: unknown[] = Array.isArray(payload)
      ? payload
      : payload &&
          typeof payload === "object" &&
          Array.isArray((payload as { data?: unknown }).data)
        ? ((payload as { data: unknown[] }).data)
        : [];
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const id = String((row as { id?: unknown }).id ?? "").trim();
      if (!id) continue;
      if (!byId.has(id)) byId.set(id, row);
    }
  }
  return {
    object: "list",
    data: [...byId.values()].sort((a, b) =>
      String((a as { id?: string }).id ?? "").localeCompare(
        String((b as { id?: string }).id ?? "")
      )
    ),
  };
}

/** Models the Admin Free column should show: API-confirmed free only. */
export function filterConfirmedFreeModels(models: ProbedModel[]): ProbedModel[] {
  return models.filter((m) => m.free === true);
}

/**
 * After a live /models probe:
 * - Keep API-explicit free / paid signals.
 * - Local attach: treat returned models as free.
 * - Free-tier providers with a static seed catalog: mark a probed model
 *   free only when it matches a catalog id (probe proves it exists).
 * OpenRouter and paid providers stay on explicit free signals only.
 */
export function applyFreeTierProbeDefaults(
  models: ProbedModel[],
  opts: {
    freeSlot?: boolean;
    paidSlot?: boolean;
    auth?: string;
    freeModelsKind?: string;
    catalogIds?: string[];
  }
): ProbedModel[] {
  if (opts.auth === "local" || opts.auth === "none") {
    return models.map((m) =>
      m.free === false ? m : { ...m, free: true as boolean | null }
    );
  }
  const catalog = (opts.catalogIds ?? []).map((id) => id.toLowerCase());
  if (
    opts.freeSlot &&
    !opts.paidSlot &&
    opts.freeModelsKind === "static" &&
    catalog.length > 0
  ) {
    return models.map((m) => {
      if (m.free === true) return m;
      const id = m.id.toLowerCase();
      const hit = catalog.some(
        (c) => id === c || id.endsWith(`/${c}`) || id.includes(c)
      );
      // Catalog match on free-tier supply wins over missing/paid pricing
      // signals (some APIs price free-tier models as non-zero).
      return hit ? { ...m, free: true as boolean | null } : m;
    });
  }
  return models;
}

function finalizeProbedModels(
  payload: unknown,
  def: ReturnType<typeof getFreeProvider>
): ProbedModel[] {
  const catalogIds =
    def?.freeModels.kind === "static"
      ? def.freeModels.models.map((m) => m.id)
      : [];
  return applyFreeTierProbeDefaults(normalizeModels(payload), {
    freeSlot: def?.freeSlot,
    paidSlot: def?.paidSlot,
    auth: def?.auth,
    freeModelsKind: def?.freeModels.kind,
    catalogIds,
  });
}

function normalizeModels(payload: unknown): ProbedModel[] {
  const rows: unknown[] = Array.isArray(payload)
    ? payload
    : payload &&
        typeof payload === "object" &&
        Array.isArray((payload as { data?: unknown }).data)
      ? ((payload as { data: unknown[] }).data)
      : payload &&
          typeof payload === "object" &&
          Array.isArray((payload as { models?: unknown }).models)
        ? ((payload as { models: unknown[] }).models)
        : payload &&
            typeof payload === "object" &&
            Array.isArray((payload as { result?: unknown }).result)
          ? ((payload as { result: unknown[] }).result)
          : [];
  const out: ProbedModel[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const o = row as Record<string, unknown>;
    const id = String(o.id ?? o.name ?? "").trim();
    if (!id) continue;
    if (
      /embed|whisper|tts|moderation|dall-e|image|rerank|\/bge[-/]|bge-/.test(
        id.toLowerCase()
      )
    ) {
      continue;
    }
    const label = String(o.name ?? o.display_name ?? o.id ?? id);
    const ctx =
      Number(o.context_length ?? o.context_window ?? o.max_context_length) ||
      undefined;
    out.push({
      id,
      label,
      ownedBy: typeof o.owned_by === "string" ? o.owned_by : undefined,
      contextLength: Number.isFinite(ctx) ? ctx : undefined,
      capabilities: inferCapabilities(id, o),
      free: inferModelFree(id, o),
    });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

export async function probeProvider(
  providerId: string,
  opts?: {
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
    /** Test seam: force the Cloudflare account id, including null for missing. */
    cloudflareAccountId?: string | null;
  }
): Promise<ProviderProbeResult> {
  const def = getFreeProvider(providerId);
  const label = def?.label ?? providerId;
  const docsUrl = def?.signupUrl || undefined;
  const probedAt = new Date().toISOString();
  const baseUrl =
    def?.baseUrl ||
    supplyBaseUrlForProvider(providerId as GodModeInferenceProvider);
  const modelsUrl = modelsUrlForBase(baseUrl || "https://invalid.local");
  const key = resolveGodModeInferenceSupplyKey(providerId);
  const started = Date.now();

  if (providerId === "local") {
    const localBase = supplyBaseUrlForProvider("local");
    const url = modelsUrlForBase(localBase);
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), opts?.timeoutMs ?? 12_000);
      const res = await (opts?.fetchImpl ?? fetch)(url, {
        method: "GET",
        headers: { Authorization: "Bearer local" },
        signal: ctrl.signal,
      });
      clearTimeout(t);
      const latencyMs = Date.now() - started;
      const rateLimits = parseRateLimits(res.headers);
      if (!res.ok) {
        return {
          providerId,
          label,
          ok: false,
          status: res.status,
          error: `HTTP ${res.status}`,
          baseUrl: localBase,
          modelsUrl: url,
          latencyMs,
          models: [],
          rateLimits,
          docsUrl,
          probedAt,
        };
      }
      const json = (await res.json()) as unknown;
      return {
        providerId,
        label,
        ok: true,
        status: res.status,
        baseUrl: localBase,
        modelsUrl: url,
        latencyMs,
        models: finalizeProbedModels(json, def),
        rateLimits,
        docsUrl,
        probedAt,
      };
    } catch (err) {
      return {
        providerId,
        label,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        baseUrl: localBase,
        modelsUrl: url,
        latencyMs: Date.now() - started,
        models: [],
        rateLimits: { raw: {} },
        docsUrl,
        probedAt,
      };
    }
  }

  if (!key && def?.auth === "api_key") {
    return {
      providerId,
      label,
      ok: false,
      error: "No Admin supply key connected",
      baseUrl,
      modelsUrl,
      latencyMs: Date.now() - started,
      models: [],
      rateLimits: { raw: {} },
      docsUrl,
      probedAt,
    };
  }

  // Cloudflare Workers AI needs Account ID in the path (accountId:apiToken).
  if (providerId === "cloudflare") {
    const accountId =
      opts?.cloudflareAccountId !== undefined
        ? opts.cloudflareAccountId
        : resolveCloudflareWorkersAiAccountId();
    const cfBase = supplyBaseUrlForProvider("cloudflare");
    const cfModelsUrl = modelsUrlForBase(cfBase);
    if (!key) {
      return {
        providerId,
        label,
        ok: false,
        error: "No Admin supply key connected",
        baseUrl: cfBase,
        modelsUrl: cfModelsUrl,
        latencyMs: Date.now() - started,
        models: [],
        rateLimits: { raw: {} },
        docsUrl,
        probedAt,
      };
    }
    if (!accountId) {
      return {
        providerId,
        label,
        ok: false,
        error:
          "Cloudflare needs accountId:apiToken. Copy Account ID + Workers AI token from dash → Workers AI → Use REST API.",
        baseUrl: cfBase,
        modelsUrl: cfModelsUrl,
        latencyMs: Date.now() - started,
        models: [],
        rateLimits: { raw: {} },
        docsUrl,
        probedAt,
      };
    }
    const fetchImpl = opts?.fetchImpl ?? fetch;
    const headers: Record<string, string> = {
      Accept: "application/json",
      Authorization: `Bearer ${key}`,
    };
    const searchUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/models/search?per_page=100`;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), opts?.timeoutMs ?? 15_000);
      // Prefer OpenAI-compatible /models; fall back to Workers AI models/search.
      let res = await fetchImpl(cfModelsUrl, {
        method: "GET",
        headers,
        signal: ctrl.signal,
      });
      let usedUrl = cfModelsUrl;
      if (!res.ok) {
        res = await fetchImpl(searchUrl, {
          method: "GET",
          headers,
          signal: ctrl.signal,
        });
        usedUrl = searchUrl;
      }
      clearTimeout(t);
      const latencyMs = Date.now() - started;
      const rateLimits = parseRateLimits(res.headers);
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        return {
          providerId,
          label,
          ok: false,
          status: res.status,
          error: text.slice(0, 240) || `HTTP ${res.status}`,
          baseUrl: cfBase,
          modelsUrl: usedUrl,
          latencyMs,
          models: [],
          rateLimits,
          docsUrl,
          probedAt,
        };
      }
      const json = (await res.json()) as unknown;
      return {
        providerId,
        label,
        ok: true,
        status: res.status,
        baseUrl: cfBase,
        modelsUrl: usedUrl,
        latencyMs,
        models: finalizeProbedModels(json, def),
        rateLimits,
        docsUrl,
        probedAt,
      };
    } catch (err) {
      return {
        providerId,
        label,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        baseUrl: cfBase,
        modelsUrl: cfModelsUrl,
        latencyMs: Date.now() - started,
        models: [],
        rateLimits: { raw: {} },
        docsUrl,
        probedAt,
      };
    }
  }

  // OpenCode: one Console key lists Models + Go catalogs.
  if (providerId === "opencode_console" && key) {
    const fetchImpl = opts?.fetchImpl ?? fetch;
    const headers: Record<string, string> = {
      Accept: "application/json",
      Authorization: `Bearer ${key}`,
    };
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), opts?.timeoutMs ?? 15_000);
      const [modelsRes, goRes] = await Promise.all([
        fetchImpl(OPENCODE_MODELS_URL, {
          method: "GET",
          headers,
          signal: ctrl.signal,
        }),
        fetchImpl(OPENCODE_GO_MODELS_URL, {
          method: "GET",
          headers,
          signal: ctrl.signal,
        }),
      ]);
      clearTimeout(t);
      const latencyMs = Date.now() - started;
      const rateLimits = parseRateLimits(modelsRes.headers);
      if (!modelsRes.ok && !goRes.ok) {
        const text = await modelsRes.text().catch(() => "");
        return {
          providerId,
          label,
          ok: false,
          status: modelsRes.status,
          error: text.slice(0, 240) || `HTTP ${modelsRes.status}`,
          baseUrl,
          modelsUrl: OPENCODE_MODELS_URL,
          latencyMs,
          models: [],
          rateLimits,
          docsUrl,
          probedAt,
        };
      }
      const modelsJson = modelsRes.ok
        ? ((await modelsRes.json()) as unknown)
        : { data: [] };
      const goJson = goRes.ok ? ((await goRes.json()) as unknown) : { data: [] };
      const merged = mergeOpenCodeModelPayloads(modelsJson, goJson);
      return {
        providerId,
        label,
        ok: true,
        status: modelsRes.ok ? modelsRes.status : goRes.status,
        baseUrl,
        modelsUrl: `${OPENCODE_MODELS_URL}+${OPENCODE_GO_MODELS_URL}`,
        latencyMs,
        models: finalizeProbedModels(merged, def),
        rateLimits,
        docsUrl,
        probedAt,
      };
    } catch (err) {
      return {
        providerId,
        label,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        baseUrl,
        modelsUrl: OPENCODE_MODELS_URL,
        latencyMs: Date.now() - started,
        models: [],
        rateLimits: { raw: {} },
        docsUrl,
        probedAt,
      };
    }
  }

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), opts?.timeoutMs ?? 15_000);
    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    if (key) headers.Authorization = `Bearer ${key}`;
    // OpenRouter asks for these; harmless elsewhere.
    if (providerId === "openrouter") {
      headers["HTTP-Referer"] = "https://godmode.local";
      headers["X-Title"] = "GodMode Inference Admin probe";
    }
    const res = await (opts?.fetchImpl ?? fetch)(modelsUrl, {
      method: "GET",
      headers,
      signal: ctrl.signal,
    });
    clearTimeout(t);
    const latencyMs = Date.now() - started;
    const rateLimits = parseRateLimits(res.headers);
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return {
        providerId,
        label,
        ok: false,
        status: res.status,
        error: text.slice(0, 240) || `HTTP ${res.status}`,
        baseUrl,
        modelsUrl,
        latencyMs,
        models: [],
        rateLimits,
        docsUrl,
        probedAt,
      };
    }
    const json = (await res.json()) as unknown;
    return {
      providerId,
      label,
      ok: true,
      status: res.status,
      baseUrl,
      modelsUrl,
      latencyMs,
      models: finalizeProbedModels(json, def),
      rateLimits,
      docsUrl,
      probedAt,
    };
  } catch (err) {
    return {
      providerId,
      label,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      baseUrl,
      modelsUrl,
      latencyMs: Date.now() - started,
      models: [],
      rateLimits: { raw: {} },
      docsUrl,
      probedAt,
    };
  }
}

/** Probe every connected Admin supply provider (Wave A + local when ready). */
export async function probeConnectedAdminProviders(opts?: {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<ProviderProbeResult[]> {
  const ids = listActiveFreeProviders()
    .filter((p) => p.auth === "api_key" || p.auth === "local")
    .map((p) => p.id)
    .filter((id) => {
      if (id === "local") return resolveGodModeInferenceSupplyKey("local") != null;
      return resolveGodModeInferenceSupplyKey(id) != null;
    });
  const results: ProviderProbeResult[] = [];
  for (const id of ids) {
    results.push(await probeProvider(id, opts));
  }
  return results;
}
