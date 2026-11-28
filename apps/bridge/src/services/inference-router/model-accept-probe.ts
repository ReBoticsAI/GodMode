/**
 * Tiny chat-completion accept probe for free catalog models.
 * Quarantines durable failures before dogfood; clears quarantine on ok.
 */

import { resolveGodModeInferenceSupplyKey } from "../godmode-inference-supply.js";
import { resolveUserVaultSupplyKey } from "../user-inference-supply.js";
import { listFreeCatalogBenchCandidates } from "./bench-candidates.js";
import { appendBenchEvent } from "./bench-events.js";
import { runPinnedChatCompletion } from "./bench-runner.js";
import type { InferenceSupplyPlane } from "./roster.js";
import type { RosterEntry } from "./types.js";

export const ACCEPT_PROBE_SUITE_ID = "accept-probe";

export const ACCEPT_PROBE_USER_MESSAGE = "Reply with exactly: ok";
export const ACCEPT_PROBE_MAX_TOKENS = 8;
export const ACCEPT_PROBE_TIMEOUT_MS = 10_000;
export const ACCEPT_PROBE_DEFAULT_CONCURRENCY = 6;

export type AcceptProbeRow = {
  provider: string;
  model: string;
  rosterId: string;
  ok: boolean;
  latencyMs: number;
  error?: string;
  textPreview?: string;
};

export type AcceptProbeResult = {
  ranAt: string;
  plane: InferenceSupplyPlane;
  okCount: number;
  failCount: number;
  results: AcceptProbeRow[];
};

export type RunAcceptProbeOpts = {
  plane: InferenceSupplyPlane;
  userId?: string | null;
  /** Limit to one provider id. */
  providerId?: string;
  rosterIds?: string[];
  concurrency?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  /** Skip writing bench events (tests). */
  dryRun?: boolean;
};

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const limit = Math.max(1, Math.min(concurrency, items.length || 1));
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: limit }, async () => {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i]!);
    }
  });
  await Promise.all(workers);
  return out;
}

function resolveCandidates(opts: RunAcceptProbeOpts): RosterEntry[] {
  let list = listFreeCatalogBenchCandidates({
    plane: opts.plane,
    userId: opts.userId,
    includeQuarantined: true,
  });
  const providerId = opts.providerId?.trim();
  if (providerId) {
    list = list.filter((e) => e.provider === providerId);
  }
  if (opts.rosterIds?.length) {
    const want = new Set(opts.rosterIds.map(String));
    list = list.filter((e) => want.has(e.id));
  }
  return list;
}

/**
 * Ping each free model with a tiny completion. Durable failures quarantine;
 * ok clears quarantine via appendBenchEvent.
 */
export async function runModelAcceptProbe(
  opts: RunAcceptProbeOpts
): Promise<AcceptProbeResult> {
  if (opts.plane === "user" && !opts.userId?.trim()) {
    throw new Error("user accept probe requires userId");
  }
  const candidates = resolveCandidates(opts);
  const concurrency =
    opts.concurrency != null && Number.isFinite(opts.concurrency)
      ? Math.max(1, Math.min(24, Math.floor(opts.concurrency)))
      : ACCEPT_PROBE_DEFAULT_CONCURRENCY;
  const timeoutMs = opts.timeoutMs ?? ACCEPT_PROBE_TIMEOUT_MS;
  const ranAt = new Date().toISOString();

  const results = await mapPool(candidates, concurrency, async (entry) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const apiKey =
        opts.plane === "user"
          ? resolveUserVaultSupplyKey(entry.provider, opts.userId)
          : resolveGodModeInferenceSupplyKey(entry.provider);
      if (!apiKey) {
        const row: AcceptProbeRow = {
          provider: entry.provider,
          model: entry.model,
          rosterId: entry.id,
          ok: false,
          latencyMs: 0,
          error:
            opts.plane === "user"
              ? `no User Vault key for ${entry.provider}`
              : `no platform supply key for ${entry.provider}`,
        };
        if (!opts.dryRun) {
          appendBenchEvent(
            {
              rosterId: entry.id,
              provider: entry.provider,
              model: entry.model,
              suiteId: ACCEPT_PROBE_SUITE_ID,
              score: 0,
              ok: false,
              measuredAt: new Date().toISOString(),
              latencyMs: 0,
              error: row.error,
              gates: { hasText: false, accept: false },
            },
            { plane: opts.plane, userId: opts.userId }
          );
        }
        return row;
      }
      const pinned = await runPinnedChatCompletion({
        provider: entry.provider,
        model: entry.model,
        rosterId: entry.id,
        apiKey,
        userMessage: ACCEPT_PROBE_USER_MESSAGE,
        maxTokens: ACCEPT_PROBE_MAX_TOKENS,
        signal: ctrl.signal,
        fetchImpl: opts.fetchImpl,
      });
      const text = String(pinned.text ?? "").trim();
      const ok = !pinned.error && text.length > 0;
      const row: AcceptProbeRow = {
        provider: entry.provider,
        model: entry.model,
        rosterId: entry.id,
        ok,
        latencyMs: pinned.latencyMs,
        error: pinned.error || (ok ? undefined : "empty completion"),
        textPreview: text ? text.slice(0, 80) : undefined,
      };
      if (!opts.dryRun) {
        appendBenchEvent(
          {
            rosterId: entry.id,
            provider: entry.provider,
            model: entry.model,
            suiteId: ACCEPT_PROBE_SUITE_ID,
            score: ok ? 1 : 0,
            ok,
            measuredAt: new Date().toISOString(),
            latencyMs: pinned.latencyMs,
            error: row.error,
            gates: {
              hasText: text.length > 0,
              accept: ok,
            },
          },
          { plane: opts.plane, userId: opts.userId }
        );
      }
      return row;
    } finally {
      clearTimeout(timer);
    }
  });

  const okCount = results.filter((r) => r.ok).length;
  return {
    ranAt,
    plane: opts.plane,
    okCount,
    failCount: results.length - okCount,
    results,
  };
}
