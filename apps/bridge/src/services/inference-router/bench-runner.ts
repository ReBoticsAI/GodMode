/**
 * Pinned roster inference + workflow quality benches (no Auto re-route).
 */

import {
  resolveGodModeInferenceSupplyKey,
  supplyBaseUrlForProvider,
  type GodModeInferenceProvider,
} from "../godmode-inference-supply.js";
import { resolveUserVaultSupplyKey } from "../user-inference-supply.js";
import {
  listAvailableRosterEntries,
  getInferenceRoster,
  type InferenceSupplyPlane,
} from "./roster.js";
import {
  recordBenchScore,
  type BenchScoreRecord,
} from "./bench-scores.js";
import { appendBenchEvent } from "./bench-events.js";
import type { RosterEntry, ToolSet } from "./types.js";

export type BenchSuiteId =
  | "bench-router-trivial"
  | "bench-router-browser-light"
  | "bench-router-coding-light";

export type PinnedInferenceResult = {
  text: string;
  latencyMs: number;
  usage?: unknown;
  error?: string;
  provider: string;
  model: string;
  rosterId: string;
};

export type BenchSuiteDef = {
  id: BenchSuiteId;
  label: string;
  userMessage: string;
  toolSet?: ToolSet;
  maxTokens: number;
  system?: string;
  /** Score 0..1 from completion text (and optional error). */
  score: (text: string, err?: string) => {
    score: number;
    ok: boolean;
    gates: Record<string, boolean | string | number>;
  };
};

function chatUrl(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/$/, "");
  return /\/v\d+$/i.test(trimmed)
    ? `${trimmed}/chat/completions`
    : `${trimmed}/v1/chat/completions`;
}

export const BENCH_SUITES: Record<BenchSuiteId, BenchSuiteDef> = {
  "bench-router-trivial": {
    id: "bench-router-trivial",
    label: "Trivial FAQ",
    userMessage:
      "Reply in one short sentence only: What is 2 + 2? Do not call tools.",
    toolSet: "none",
    maxTokens: 64,
    system: "Answer briefly. No tools. No markdown fences.",
    score: (text, err) => {
      const t = (text ?? "").trim();
      const hasFour = /\b4\b|four/i.test(t);
      const short = t.length > 0 && t.length < 280;
      const noToolish = !/\b(browser_|read_file|tool_calls)\b/i.test(t);
      const ok = !err && hasFour && short && noToolish;
      return {
        score: ok ? 1 : hasFour && short ? 0.6 : 0,
        ok,
        gates: { hasFour, short, noToolish, error: err ?? "" },
      };
    },
  },
  "bench-router-browser-light": {
    id: "bench-router-browser-light",
    label: "Browser light plan",
    userMessage:
      "Plan only (JSON): navigate to https://example.com and take a snapshot. Reply with keys navigateUrl and tools (array of tool names). Do not invent page content.",
    toolSet: "browser",
    maxTokens: 256,
    system:
      "You are scoring a browser plan. Prefer tool names browser_navigate and browser_snapshot.",
    score: (text, err) => {
      const t = (text ?? "").toLowerCase();
      const hasExample = /example\.com/.test(t);
      const hasNavigate = /browser_navigate|navigate/.test(t);
      const hasSnapshot = /browser_snapshot|snapshot/.test(t);
      const ok = !err && hasExample && hasNavigate && hasSnapshot;
      const partial =
        Number(hasExample) + Number(hasNavigate) + Number(hasSnapshot);
      return {
        score: ok ? 1 : partial / 3,
        ok,
        gates: { hasExample, hasNavigate, hasSnapshot, error: err ?? "" },
      };
    },
  },
  "bench-router-coding-light": {
    id: "bench-router-coding-light",
    label: "Coding light plan",
    userMessage:
      'Plan only: read the file at path "packages/kernel/package.json" and confirm you would use read_file. Reply with JSON keys tool and path. Do not invent file contents.',
    toolSet: "coding",
    maxTokens: 256,
    system: "Prefer the read_file tool for disk reads.",
    score: (text, err) => {
      const t = (text ?? "").toLowerCase();
      const hasRead = /read_file|read file/.test(t);
      const hasPath = /packages\/kernel\/package\.json|package\.json/.test(t);
      const ok = !err && hasRead && hasPath;
      return {
        score: ok ? 1 : hasRead || hasPath ? 0.5 : 0,
        ok,
        gates: { hasRead, hasPath, error: err ?? "" },
      };
    },
  },
};

export function listBenchSuiteIds(): BenchSuiteId[] {
  return Object.keys(BENCH_SUITES) as BenchSuiteId[];
}

export function resolveBenchRosterEntry(opts: {
  rosterId?: string;
  provider?: string;
  model?: string;
}): RosterEntry | null {
  const roster = getInferenceRoster();
  if (opts.rosterId) {
    const hit = roster.find((e) => e.id === opts.rosterId);
    if (hit) return hit;
  }
  if (opts.provider && opts.model) {
    return (
      roster.find(
        (e) => e.provider === opts.provider && e.model === opts.model
      ) ?? null
    );
  }
  return null;
}

/**
 * One chat completion against an explicit provider/model + API key.
 * Shared by health benches and free-model accept probe.
 */
export async function runPinnedChatCompletion(opts: {
  provider: string;
  model: string;
  rosterId?: string;
  apiKey: string;
  userMessage: string;
  system?: string;
  maxTokens?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<PinnedInferenceResult> {
  const provider = String(opts.provider ?? "").trim();
  const model = String(opts.model ?? "").trim();
  const rosterId = opts.rosterId ?? "";
  const baseUrl = supplyBaseUrlForProvider(
    provider as GodModeInferenceProvider
  );
  const url = chatUrl(baseUrl);
  const started = Date.now();
  try {
    const res = await (opts.fetchImpl ?? fetch)(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${opts.apiKey}`,
      },
      body: JSON.stringify({
        model,
        max_tokens: opts.maxTokens ?? 256,
        messages: [
          ...(opts.system
            ? [{ role: "system", content: opts.system }]
            : []),
          { role: "user", content: opts.userMessage },
        ],
      }),
      signal: opts.signal,
    });
    const latencyMs = Date.now() - started;
    if (!res.ok) {
      const body = await res.text();
      return {
        text: "",
        latencyMs,
        error: `HTTP ${res.status}: ${body.slice(0, 400)}`,
        provider,
        model,
        rosterId,
      };
    }
    const json = (await res.json()) as {
      usage?: unknown;
      choices?: Array<{ message?: { content?: string | null } }>;
    };
    return {
      text: json.choices?.[0]?.message?.content ?? "",
      latencyMs,
      usage: json.usage,
      provider,
      model,
      rosterId,
    };
  } catch (err) {
    return {
      text: "",
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : String(err),
      provider,
      model,
      rosterId,
    };
  }
}

/**
 * One chat completion on a pinned roster row. Never calls resolveAutoRoute.
 */
export async function runPinnedBenchInference(opts: {
  rosterId?: string;
  provider?: string;
  model?: string;
  userMessage: string;
  system?: string;
  maxTokens?: number;
  signal?: AbortSignal;
  plane?: InferenceSupplyPlane;
  userId?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<PinnedInferenceResult> {
  const entry = resolveBenchRosterEntry(opts);
  if (!entry) {
    return {
      text: "",
      latencyMs: 0,
      error: "roster entry not found",
      provider: opts.provider ?? "",
      model: opts.model ?? "",
      rosterId: opts.rosterId ?? "",
    };
  }
  const plane = opts.plane ?? "platform";
  const key =
    plane === "user"
      ? resolveUserVaultSupplyKey(entry.provider, opts.userId)
      : resolveGodModeInferenceSupplyKey(entry.provider);
  if (!key) {
    return {
      text: "",
      latencyMs: 0,
      error:
        plane === "user"
          ? `no User Vault key for ${entry.provider}`
          : `no platform supply key for ${entry.provider}`,
      provider: entry.provider,
      model: entry.model,
      rosterId: entry.id,
    };
  }
  return runPinnedChatCompletion({
    provider: entry.provider,
    model: entry.model,
    rosterId: entry.id,
    apiKey: key,
    userMessage: opts.userMessage,
    system: opts.system,
    maxTokens: opts.maxTokens,
    signal: opts.signal,
    fetchImpl: opts.fetchImpl,
  });
}

export type BenchSuiteRunResult = {
  suiteId: BenchSuiteId;
  records: BenchScoreRecord[];
  ranAt: string;
};

/**
 * Score one suite across selected (or all available platform) roster rows.
 */
export async function runBenchSuite(opts: {
  suiteId: BenchSuiteId;
  rosterIds?: string[];
  signal?: AbortSignal;
}): Promise<BenchSuiteRunResult> {
  const suite = BENCH_SUITES[opts.suiteId];
  if (!suite) {
    throw new Error(`Unknown suite: ${opts.suiteId}`);
  }
  const available = listAvailableRosterEntries(getInferenceRoster(), {
    plane: "platform",
  });
  const targets =
    opts.rosterIds && opts.rosterIds.length > 0
      ? available.filter((e) => opts.rosterIds!.includes(e.id))
      : available.slice(0, 8);

  const records: BenchScoreRecord[] = [];
  for (const entry of targets) {
    const pinned = await runPinnedBenchInference({
      rosterId: entry.id,
      userMessage: suite.userMessage,
      system: suite.system,
      maxTokens: suite.maxTokens,
      signal: opts.signal,
    });
    const gated = suite.score(pinned.text, pinned.error);
    const record = recordBenchScore({
      rosterId: entry.id,
      provider: entry.provider,
      model: entry.model,
      suiteId: suite.id,
      score: gated.score,
      ok: gated.ok && !pinned.error,
      latencyMs: pinned.latencyMs,
      gates: gated.gates,
      error: pinned.error,
    });
    appendBenchEvent(record);
    records.push(record);
  }
  return {
    suiteId: opts.suiteId,
    records,
    ranAt: new Date().toISOString(),
  };
}

/** Workflow tool helper: suite id from workflow id when they match. */
export function suiteIdFromWorkflowId(workflowId: string): BenchSuiteId | null {
  if (workflowId in BENCH_SUITES) return workflowId as BenchSuiteId;
  return null;
}
