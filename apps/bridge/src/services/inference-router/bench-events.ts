/**
 * Rolling log of dogfood / health bench outcomes (esp. failures).
 * Platform Admin Intelligence log is shared. User Inference logs are per-user.
 * Specialized agents use separate agent-scoped keys.
 */

import { getCloudDb, getPlatformMeta, setPlatformMeta } from "../../core-db.js";
import {
  INTELLIGENCE_AGENT_ID,
  normalizeBenchAgentId,
} from "./bench-agent.js";
import {
  clearModelQuarantine,
  noteDurableProviderError,
} from "./bench-model-quarantine.js";
import type { BenchScoreRecord } from "./bench-scores.js";
import type { InferenceSupplyPlane } from "./roster.js";

const META_EVENTS = "godmode_inference.bench_events_v1_json";
const META_USER_EVENTS_PREFIX = "godmode_inference.user_bench_events_v1_json:";
const META_AGENT_EVENTS_PREFIX = "godmode_inference.agent_bench_events_v1_json:";
const META_USER_AGENT_EVENTS_PREFIX =
  "godmode_inference.user_agent_bench_events_v1_json:";
const MAX_EVENTS = 200;

export type BenchEventKind =
  | "ok"
  | "quality_fail"
  | "provider_error"
  | "dogfood_fail"
  | "tool_gate_fail";

export type BenchEvent = {
  at: string;
  kind: BenchEventKind;
  suiteId: string;
  rosterId: string;
  provider: string;
  model: string;
  score: number;
  ok: boolean;
  latencyMs?: number;
  /** Stable id for repeated trials of the same pinned candidate. */
  trialId?: string;
  /** Short operator-facing cause. */
  cause: string;
  error?: string;
  gates?: Record<string, boolean | string | number>;
};

export type BenchEventStoreScope = {
  plane?: InferenceSupplyPlane;
  userId?: string | null;
  agentId?: string | null;
};

function metaKeyForScope(scope?: BenchEventStoreScope): string | null {
  const plane = scope?.plane ?? "platform";
  const agentId = normalizeBenchAgentId(scope?.agentId);
  const isIntelligence = agentId === INTELLIGENCE_AGENT_ID;

  if (plane === "platform") {
    if (isIntelligence) return META_EVENTS;
    return `${META_AGENT_EVENTS_PREFIX}${agentId}`;
  }
  const userId = scope?.userId?.trim();
  if (!userId) return null;
  if (isIntelligence) return `${META_USER_EVENTS_PREFIX}${userId}`;
  return `${META_USER_AGENT_EVENTS_PREFIX}${userId}:${agentId}`;
}

function loadRaw(scope?: BenchEventStoreScope): BenchEvent[] {
  const key = metaKeyForScope(scope);
  if (!key) return [];
  try {
    const raw = getPlatformMeta(getCloudDb(), key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((e) => e && typeof e === "object") as BenchEvent[];
  } catch {
    return [];
  }
}

function save(events: BenchEvent[], scope?: BenchEventStoreScope): void {
  const key = metaKeyForScope(scope);
  if (!key) return;
  setPlatformMeta(getCloudDb(), key, JSON.stringify(events));
}

export function resetBenchEventsForTests(scope?: BenchEventStoreScope): void {
  try {
    const db = getCloudDb();
    const key = metaKeyForScope(scope);
    if (key) {
      db.prepare(`DELETE FROM platform_meta WHERE key=?`).run(key);
      return;
    }
    if (scope?.plane === "user") {
      db.prepare(`DELETE FROM platform_meta WHERE key LIKE ?`).run(
        `${META_USER_EVENTS_PREFIX}%`
      );
      db.prepare(`DELETE FROM platform_meta WHERE key LIKE ?`).run(
        `${META_USER_AGENT_EVENTS_PREFIX}%`
      );
      return;
    }
    db.prepare(`DELETE FROM platform_meta WHERE key=?`).run(META_EVENTS);
    db.prepare(`DELETE FROM platform_meta WHERE key LIKE ?`).run(
      `${META_AGENT_EVENTS_PREFIX}%`
    );
  } catch {
    // ignore
  }
}

function classify(record: BenchScoreRecord): BenchEventKind {
  if (record.ok) return "ok";
  if (record.error && String(record.error).trim()) return "provider_error";
  const isDogfood = record.suiteId.startsWith("dogfood-");
  if (isDogfood) {
    const gates = record.gates ?? {};
    const toolishFail = Object.entries(gates).some(
      ([k, v]) =>
        v === false &&
        /nav|snap|read|secure|tool|has/i.test(k)
    );
    return toolishFail ? "tool_gate_fail" : "dogfood_fail";
  }
  return "quality_fail";
}

function causeFrom(record: BenchScoreRecord): string {
  if (record.error?.trim()) return record.error.trim().slice(0, 400);
  if (record.gates) {
    const failed = Object.entries(record.gates)
      .filter(([k, v]) => k !== "error" && v === false)
      .map(([k]) => `gate:${k}`);
    if (failed.length) return failed.join(" · ");
  }
  return record.ok ? "ok" : "quality gate failed";
}

/** Append one bench outcome to the rolling log (+ stderr for ops). */
export function appendBenchEvent(
  record: BenchScoreRecord,
  scope?: BenchEventStoreScope
): BenchEvent {
  const plane = scope?.plane ?? "platform";
  if (plane === "user" && !scope?.userId?.trim()) {
    throw new Error("user bench events require userId");
  }
  const event: BenchEvent = {
    at: record.measuredAt || new Date().toISOString(),
    kind: classify(record),
    suiteId: record.suiteId,
    rosterId: record.rosterId,
    provider: record.provider,
    model: record.model,
    score: record.score,
    ok: record.ok,
    latencyMs: record.latencyMs,
    trialId: record.trialId,
    cause: causeFrom(record),
    error: record.error,
    gates: record.gates,
  };
  try {
    const next = [event, ...loadRaw(scope)].slice(0, MAX_EVENTS);
    save(next, scope);
  } catch {
    // Cloud DB unavailable: still log to stderr
  }
  const qScope = { plane, userId: scope?.userId };
  if (event.ok) {
    clearModelQuarantine(event.provider, event.model, qScope);
  } else if (event.kind === "provider_error" && event.error?.trim()) {
    noteDurableProviderError(
      {
        provider: event.provider,
        model: event.model,
        error: event.error,
        at: event.at,
      },
      qScope
    );
  }
  if (event.kind !== "ok") {
    console.warn(
      `[bench] ${event.kind} suite=${event.suiteId} roster=${event.rosterId} ${event.provider}/${event.model}: ${event.cause.slice(0, 200)}`
    );
  }
  return event;
}

export function listBenchEvents(opts?: {
  limit?: number;
  kind?: BenchEventKind;
  suiteId?: string;
  plane?: InferenceSupplyPlane;
  userId?: string | null;
  agentId?: string | null;
}): BenchEvent[] {
  let rows = loadRaw({
    plane: opts?.plane,
    userId: opts?.userId,
    agentId: opts?.agentId,
  });
  if (opts?.kind) rows = rows.filter((e) => e.kind === opts.kind);
  if (opts?.suiteId) rows = rows.filter((e) => e.suiteId === opts.suiteId);
  const limit = Math.max(1, Math.min(opts?.limit ?? 50, MAX_EVENTS));
  return rows.slice(0, limit);
}
