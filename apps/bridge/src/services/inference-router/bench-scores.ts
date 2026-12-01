/**
 * Per-roster workflow bench scores → blended into capabilityScore for Auto.
 */

import { getCloudDb, getPlatformMeta, setPlatformMeta } from "../../core-db.js";
import type { RosterEntry } from "./types.js";

const META_BENCH = "godmode_inference.bench_scores_v1_json";

/** Prefer bench for 30 days before falling back to catalog-only. */
const BENCH_FRESH_MS = 30 * 24 * 60 * 60 * 1000;

export type BenchScoreRecord = {
  rosterId: string;
  provider: string;
  model: string;
  suiteId: string;
  score: number;
  ok: boolean;
  measuredAt: string;
  latencyMs?: number;
  trialId?: string;
  gates?: Record<string, boolean | string | number>;
  error?: string;
};

export type BenchScoresState = {
  updatedAt: string;
  records: BenchScoreRecord[];
};

function emptyState(): BenchScoresState {
  return { updatedAt: new Date(0).toISOString(), records: [] };
}

export function loadBenchScores(): BenchScoresState {
  try {
    const raw = getPlatformMeta(getCloudDb(), META_BENCH);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as BenchScoresState;
    if (!parsed || !Array.isArray(parsed.records)) return emptyState();
    return {
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : emptyState().updatedAt,
      records: parsed.records.filter(
        (r) =>
          r &&
          typeof r.rosterId === "string" &&
          typeof r.suiteId === "string" &&
          Number.isFinite(Number(r.score))
      ),
    };
  } catch {
    return emptyState();
  }
}

function saveBenchScores(state: BenchScoresState): void {
  setPlatformMeta(getCloudDb(), META_BENCH, JSON.stringify(state));
}

export function resetBenchScoresForTests(): void {
  try {
    getCloudDb()
      .prepare(`DELETE FROM platform_meta WHERE key=?`)
      .run(META_BENCH);
  } catch {
    // ignore
  }
}

export function recordBenchScore(
  entry: Omit<BenchScoreRecord, "measuredAt"> & { measuredAt?: string }
): BenchScoreRecord {
  const record: BenchScoreRecord = {
    ...entry,
    score: Math.min(1, Math.max(0, Number(entry.score) || 0)),
    measuredAt: entry.measuredAt ?? new Date().toISOString(),
  };
  const state = loadBenchScores();
  const next = state.records.filter(
    (r) => !(r.rosterId === record.rosterId && r.suiteId === record.suiteId)
  );
  next.push(record);
  saveBenchScores({
    updatedAt: new Date().toISOString(),
    records: next,
  });
  return record;
}

export function listBenchScores(opts?: {
  suiteId?: string;
  rosterId?: string;
}): BenchScoreRecord[] {
  let rows = loadBenchScores().records;
  if (opts?.suiteId) rows = rows.filter((r) => r.suiteId === opts.suiteId);
  if (opts?.rosterId) rows = rows.filter((r) => r.rosterId === opts.rosterId);
  return [...rows].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt));
}

/**
 * Mean of fresh suite scores for a roster id, or null.
 * Transport/provider errors (record.error set) are kept for Admin but do not
 * blend into Auto capabilityScore. Quality gate fails without an HTTP error do.
 */
export function benchScoreForRoster(
  rosterId: string,
  now = Date.now()
): number | null {
  const fresh = listBenchScores({ rosterId }).filter((r) => {
    const t = Date.parse(r.measuredAt);
    if (!Number.isFinite(t) || now - t > BENCH_FRESH_MS) return false;
    // Fail-open for supply/quota/outage: do not tank Auto on a bad day.
    if (r.error && String(r.error).trim()) return false;
    return true;
  });
  if (fresh.length === 0) return null;
  const sum = fresh.reduce((s, r) => s + r.score, 0);
  return sum / fresh.length;
}

/**
 * Blend catalog/default capabilityScore with fresh bench mean.
 * Missing bench → leave base unchanged.
 */
export function blendCapabilityScore(
  base: number | undefined,
  bench: number | null
): number {
  const catalog = Number.isFinite(base) ? Math.min(1, Math.max(0, base!)) : 0.5;
  if (bench == null || !Number.isFinite(bench)) return catalog;
  const b = Math.min(1, Math.max(0, bench));
  return Math.min(1, Math.max(0, catalog * 0.4 + b * 0.6));
}

/** Apply bench blend to a roster copy (does not persist). */
export function applyBenchScoresToRoster(
  roster: RosterEntry[],
  now = Date.now()
): RosterEntry[] {
  return roster.map((e) => {
    const bench = benchScoreForRoster(e.id, now);
    if (bench == null) return e;
    return {
      ...e,
      capabilityScore: blendCapabilityScore(e.capabilityScore, bench),
    };
  });
}
