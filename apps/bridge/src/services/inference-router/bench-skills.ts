/**
 * Per-skill dogfood scores → Auto rank prior + subagent hints.
 *
 * Platform (Admin GodMode Inference) scores for Intelligence live in a shared
 * meta key. User Inference scores are per-user. Specialized agents write
 * separate agent-scoped keys and never touch the Intelligence prior.
 */

import { getCloudDb, getPlatformMeta, setPlatformMeta } from "../../core-db.js";
import type { ToolSet } from "./types.js";
import {
  listAvailableRosterEntries,
  getInferenceRoster,
  type InferenceSupplyPlane,
} from "./roster.js";
import {
  INTELLIGENCE_AGENT_ID,
  normalizeBenchAgentId,
} from "./bench-agent.js";

const META_SKILLS = "godmode_inference.bench_skills_v1_json";
const META_USER_SKILLS_PREFIX = "godmode_inference.user_bench_skills_v1_json:";
const META_AGENT_SKILLS_PREFIX = "godmode_inference.agent_bench_skills_v1_json:";
const META_USER_AGENT_SKILLS_PREFIX =
  "godmode_inference.user_agent_bench_skills_v1_json:";
const SKILL_FRESH_MS = 30 * 24 * 60 * 60 * 1000;

export type BenchSkillId =
  | "trivial.faq"
  | "browser.light"
  | "coding.read"
  | "vault.secure"
  | "coding.edit"
  | "plugin.scaffold";

export const BENCH_SKILL_IDS: BenchSkillId[] = [
  "trivial.faq",
  "browser.light",
  "coding.read",
  "vault.secure",
  "coding.edit",
  "plugin.scaffold",
];

export type BenchSkillScore = {
  rosterId: string;
  provider: string;
  model: string;
  /** Core dogfood skills or agent-owned workflow skill ids. */
  skillId: BenchSkillId | string;
  score: number;
  ok: boolean;
  measuredAt: string;
  chatId?: string;
  latencyMs?: number;
  gates?: Record<string, boolean | string | number>;
  error?: string;
  evidence?: string;
  /** Mission workflow id when scored from a Workflow bench contract. */
  workflowId?: string;
  /** fresh (default prior) | harness | scaffold. */
  experiment?: "fresh" | "harness" | "scaffold";
  harnessProfile?: string;
  scaffoldHash?: string;
  /** Pinned roster force vs live Auto candidate. */
  mode?: "pinned" | "auto";
  /** Stable id for repeated trials of the same pinned candidate. */
  trialId?: string;
  /** Trial workspace path relative to the coding root, when artifact-backed. */
  workspacePath?: string;
  /** Artifact directory retained for transcript, diff, and build output. */
  evidencePath?: string;
  /** When mode=auto, the roster Auto actually chose. */
  chosenRosterId?: string;
  routeDecision?: Record<string, unknown>;
};

/** Synthetic roster id for live Auto dogfood rows on leaderboards. */
export const AUTO_BENCH_ROSTER_ID = "auto";

export type BenchStoreScope = {
  plane?: InferenceSupplyPlane;
  userId?: string | null;
  /** Default intelligence. Specialized agents use separate meta keys. */
  agentId?: string | null;
};

type SkillsState = {
  updatedAt: string;
  records: BenchSkillScore[];
};

function empty(): SkillsState {
  return { updatedAt: new Date(0).toISOString(), records: [] };
}

function metaKeyForScope(scope?: BenchStoreScope): string | null {
  const plane = scope?.plane ?? "platform";
  const agentId = normalizeBenchAgentId(scope?.agentId);
  const isIntelligence = agentId === INTELLIGENCE_AGENT_ID;

  if (plane === "platform") {
    if (isIntelligence) return META_SKILLS;
    return `${META_AGENT_SKILLS_PREFIX}${agentId}`;
  }
  const userId = scope?.userId?.trim();
  if (!userId) return null;
  if (isIntelligence) return `${META_USER_SKILLS_PREFIX}${userId}`;
  return `${META_USER_AGENT_SKILLS_PREFIX}${userId}:${agentId}`;
}

function parseState(raw: string | null): SkillsState {
  if (!raw) return empty();
  try {
    const parsed = JSON.parse(raw) as SkillsState;
    if (!parsed || !Array.isArray(parsed.records)) return empty();
    return {
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : empty().updatedAt,
      records: parsed.records.filter(
        (r) =>
          r &&
          typeof r.rosterId === "string" &&
          typeof r.skillId === "string" &&
          Number.isFinite(Number(r.score))
      ),
    };
  } catch {
    return empty();
  }
}

export function loadBenchSkills(scope?: BenchStoreScope): SkillsState {
  const key = metaKeyForScope(scope);
  if (!key) return empty();
  try {
    return parseState(getPlatformMeta(getCloudDb(), key));
  } catch {
    return empty();
  }
}

function save(state: SkillsState, scope?: BenchStoreScope): void {
  const key = metaKeyForScope(scope);
  if (!key) {
    throw new Error("user bench skills require userId");
  }
  setPlatformMeta(getCloudDb(), key, JSON.stringify(state));
}

export function resetBenchSkillsForTests(scope?: BenchStoreScope): void {
  try {
    const db = getCloudDb();
    const key = metaKeyForScope(scope);
    if (key) {
      db.prepare(`DELETE FROM platform_meta WHERE key=?`).run(key);
      return;
    }
    if (scope?.plane === "user") {
      db.prepare(`DELETE FROM platform_meta WHERE key LIKE ?`).run(
        `${META_USER_SKILLS_PREFIX}%`
      );
      db.prepare(`DELETE FROM platform_meta WHERE key LIKE ?`).run(
        `${META_USER_AGENT_SKILLS_PREFIX}%`
      );
      return;
    }
    db.prepare(`DELETE FROM platform_meta WHERE key=?`).run(META_SKILLS);
    db.prepare(`DELETE FROM platform_meta WHERE key LIKE ?`).run(
      `${META_AGENT_SKILLS_PREFIX}%`
    );
  } catch {
    // ignore
  }
}

export function recordBenchSkillScore(
  entry: Omit<BenchSkillScore, "measuredAt"> & { measuredAt?: string },
  scope?: BenchStoreScope
): BenchSkillScore {
  const plane = scope?.plane ?? "platform";
  if (plane === "user" && !scope?.userId?.trim()) {
    throw new Error("user bench skill scores require userId");
  }
  const record: BenchSkillScore = {
    ...entry,
    score: Math.min(1, Math.max(0, Number(entry.score) || 0)),
    measuredAt: entry.measuredAt ?? new Date().toISOString(),
  };
  const experiment = record.experiment ?? "fresh";
  const mode = record.mode ?? "pinned";
  const state = loadBenchSkills(scope);
  const sameSeries = (r: BenchSkillScore): boolean =>
    r.rosterId === record.rosterId &&
    r.skillId === record.skillId &&
    (r.experiment ?? "fresh") === experiment &&
    (r.mode ?? "pinned") === mode;
  const next = state.records.filter(
    (r) =>
      !sameSeries(r) ||
      Boolean(r.trialId && record.trialId && r.trialId === record.trialId) ===
        false
  );
  const kept = next.filter(sameSeries).slice(-19);
  const retained = next.filter((r) => !sameSeries(r));
  retained.push(...kept, { ...record, experiment, mode });
  save({ updatedAt: new Date().toISOString(), records: retained }, scope);
  return { ...record, experiment, mode };
}

export function listBenchSkillScores(opts?: {
  skillId?: BenchSkillId | string;
  rosterId?: string;
  plane?: InferenceSupplyPlane;
  userId?: string | null;
  agentId?: string | null;
  /** Default: all experiments. Pass "fresh" for Auto-prior matrix. */
  experiment?: "fresh" | "harness" | "scaffold" | "any";
  mode?: "pinned" | "auto" | "any";
}): BenchSkillScore[] {
  let rows = loadBenchSkills({
    plane: opts?.plane,
    userId: opts?.userId,
    agentId: opts?.agentId,
  }).records;
  if (opts?.skillId) rows = rows.filter((r) => r.skillId === opts.skillId);
  if (opts?.rosterId) rows = rows.filter((r) => r.rosterId === opts.rosterId);
  const experiment = opts?.experiment ?? "any";
  if (experiment !== "any") {
    rows = rows.filter((r) => (r.experiment ?? "fresh") === experiment);
  }
  const mode = opts?.mode ?? "any";
  if (mode !== "any") {
    rows = rows.filter((r) => (r.mode ?? "pinned") === mode);
  }
  return [...rows].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt));
}

/** Fresh skill score for roster, excluding transport errors. */
export function skillScoreForRoster(
  rosterId: string,
  skillId: BenchSkillId | string,
  opts?: BenchStoreScope & { now?: number }
): number | null {
  if (rosterId === AUTO_BENCH_ROSTER_ID) return null;
  const now = opts?.now ?? Date.now();
  const hits = listBenchSkillScores({
    rosterId,
    skillId,
    plane: opts?.plane,
    userId: opts?.userId,
    agentId: opts?.agentId,
    experiment: "fresh",
    mode: "pinned",
  }).filter((r) => {
    const t = Date.parse(r.measuredAt);
    if (!Number.isFinite(t) || now - t > SKILL_FRESH_MS) return false;
    if (r.error && String(r.error).trim()) return false;
    return true;
  });
  if (hits.length === 0) return null;
  return hits.reduce((sum, r) => sum + r.score, 0) / hits.length;
}

/** Map Systems‑1 toolSet / band to a dogfood skill id. */
export function skillIdFromToolSet(
  toolSet?: ToolSet | string | null,
  band?: string | null
): BenchSkillId | null {
  const set = (toolSet ?? "").trim();
  if (set === "browser" || set === "light") return "browser.light";
  if (set === "coding" || set === "filesystem" || set === "git")
    return "coding.read";
  if (set === "vault") return "vault.secure";
  if (set === "none" || band === "trivial") return "trivial.faq";
  if (set === "full") return null;
  return null;
}

/**
 * Ranked roster ids for a skill (fresh scores first, then catalog capability).
 * For subagents / Auto consumers.
 */
export function getBestRosterForSkill(
  skillId: BenchSkillId | string,
  opts?: {
    plane?: InferenceSupplyPlane;
    userId?: string | null;
    agentId?: string | null;
    limit?: number;
  }
): Array<{ rosterId: string; score: number; source: "bench" | "catalog" }> {
  const plane = opts?.plane ?? "platform";
  const userId = opts?.userId ?? null;
  const agentId = opts?.agentId ?? INTELLIGENCE_AGENT_ID;
  const available = listAvailableRosterEntries(getInferenceRoster(), {
    plane,
    userId,
  });
  const scored = available.map((e) => {
    const bench = skillScoreForRoster(e.id, skillId, {
      plane,
      userId,
      agentId,
    });
    if (bench != null) {
      return { rosterId: e.id, score: bench, source: "bench" as const };
    }
    return {
      rosterId: e.id,
      score: e.capabilityScore ?? 0.5,
      source: "catalog" as const,
    };
  });
  scored.sort((a, b) => b.score - a.score);
  const limit = Math.max(1, Math.min(opts?.limit ?? 20, 100));
  return scored.slice(0, limit);
}
