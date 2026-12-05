/**
 * Intelligence dogfood / mission benches: clean ChatSession × roster or Auto.
 */

import { createHash } from "node:crypto";
import type { AppDatabase } from "../../db.js";
import { getAiChatTurnHandlers } from "../ai-chat-turn.js";
import { appendBenchEvent } from "./bench-events.js";
import {
  AUTO_BENCH_ROSTER_ID,
  recordBenchSkillScore,
  type BenchSkillId,
  BENCH_SKILL_IDS,
} from "./bench-skills.js";
import { scoreMission, dogfoodBuiltinContract } from "./mission-score.js";
import {
  listMissionSuiteIds,
  resolveMissionSuite,
  type ResolvedMissionSuite,
} from "./mission-resolve.js";
import { listSelectedFreeBenchCandidates } from "./bench-candidates.js";
import {
  listAvailableRosterEntries,
  getInferenceRoster,
  type InferenceSupplyPlane,
} from "./roster.js";
import type { ToolSet } from "./types.js";
import type {
  BenchCandidateMode,
  BenchExperiment,
  WorkflowBenchContract,
} from "./workflow-bench-contract.js";

export type DogfoodSuiteId =
  | "dogfood-trivial-faq"
  | "dogfood-browser-light"
  | "dogfood-coding-read"
  | "dogfood-vault-secure"
  | "dogfood-visitor-guide";

export type DogfoodSuiteDef = {
  id: DogfoodSuiteId;
  skillId: BenchSkillId;
  label: string;
  userMessage: string;
  toolSet: ToolSet;
  autoAcceptTools: boolean;
  score: (dissect: SessionDissect) => {
    score: number;
    ok: boolean;
    gates: Record<string, boolean | string | number>;
    evidence?: string;
  };
};

export type SessionDissect = {
  chatId: string;
  assistantText: string;
  toolNames: string[];
  toolOk: string[];
  error?: string;
  latencyMs: number;
};

type MsgRow = {
  role: string;
  content_json: string | null;
};

export function loadSessionDissect(
  db: AppDatabase,
  chatId: string,
  latencyMs: number,
  turnError?: string
): SessionDissect {
  const rows = db
    .prepare(
      `SELECT role, content_json FROM ai_messages WHERE chat_id = ? ORDER BY created_at ASC`
    )
    .all(chatId) as MsgRow[];
  let assistantText = "";
  const toolNames: string[] = [];
  const toolOk: string[] = [];
  for (const row of rows) {
    if (row.role !== "assistant" || !row.content_json) continue;
    try {
      const parsed = JSON.parse(row.content_json) as {
        content?: string;
        answer?: string;
        parts?: Array<{
          /** Live chat parts use `kind`; older fixtures used `type`. */
          kind?: string;
          type?: string;
          text?: string;
          name?: string;
          toolName?: string;
          status?: string;
          ok?: boolean;
        }>;
      };
      if (typeof parsed.answer === "string") assistantText += parsed.answer;
      else if (typeof parsed.content === "string")
        assistantText += parsed.content;
      for (const p of parsed.parts ?? []) {
        const partKind = String(p.kind ?? p.type ?? "");
        if (partKind === "text" && p.text) {
          assistantText += p.text;
        }
        if (
          partKind === "tool" ||
          partKind === "tool_call" ||
          partKind === "tool-call"
        ) {
          const name = String(p.name ?? p.toolName ?? "");
          if (name) {
            toolNames.push(name);
            if (p.ok === true || p.status === "ok" || p.status === "done") {
              toolOk.push(name);
            }
          }
        }
      }
    } catch {
      // ignore bad json
    }
  }
  return {
    chatId,
    assistantText,
    toolNames,
    toolOk,
    error: turnError,
    latencyMs,
  };
}

function suiteFromBuiltin(id: DogfoodSuiteId): DogfoodSuiteDef {
  const contract = dogfoodBuiltinContract(id)!;
  return {
    id,
    skillId: contract.skillId as BenchSkillId,
    label: contract.label ?? id,
    userMessage: contract.userMessage,
    toolSet: contract.toolSet as ToolSet,
    autoAcceptTools: contract.autoAcceptTools !== false,
    score: (d) => {
      const r = scoreMission(contract, d);
      return {
        score: r.score,
        ok: r.ok,
        gates: r.gates,
        evidence: r.evidence,
      };
    },
  };
}

/** Legacy map kept for tests and callers that import DOGFOOD_SUITES. */
export const DOGFOOD_SUITES: Record<DogfoodSuiteId, DogfoodSuiteDef> = {
  "dogfood-trivial-faq": suiteFromBuiltin("dogfood-trivial-faq"),
  "dogfood-browser-light": suiteFromBuiltin("dogfood-browser-light"),
  "dogfood-coding-read": suiteFromBuiltin("dogfood-coding-read"),
  "dogfood-vault-secure": suiteFromBuiltin("dogfood-vault-secure"),
  "dogfood-visitor-guide": suiteFromBuiltin("dogfood-visitor-guide"),
};

export function listDogfoodSuiteIds(): DogfoodSuiteId[] {
  return Object.keys(DOGFOOD_SUITES) as DogfoodSuiteId[];
}

export function isDogfoodSuiteId(id: string): id is DogfoodSuiteId {
  return id in DOGFOOD_SUITES;
}

export function isBenchSkillId(id: string): id is BenchSkillId {
  return (BENCH_SKILL_IDS as string[]).includes(id);
}

export type DogfoodAuth = {
  user: { id: string; isAdmin: boolean };
  tenantId: string;
  tenantRole: string;
  tenantDb: AppDatabase;
};

export type DogfoodRunResult = {
  suiteId: string;
  skillId: BenchSkillId;
  workflowId: string;
  ranAt: string;
  experiment: BenchExperiment;
  records: ReturnType<typeof recordBenchSkillScore>[];
  autoSummary?: AutoBenchSummary;
};

export type AutoBenchSummary = {
  chosenRosterId: string | null;
  executionScore: number | null;
  executionOk: boolean | null;
  pickRank: number | null;
  regretVsBest: number | null;
  routeDecision?: Record<string, unknown>;
};

export type DogfoodCandidate = "roster" | "auto" | "compare";

function scaffoldHash(hint?: string, ruleIds?: string[], skillIds?: string[]): string | undefined {
  const raw = JSON.stringify({
    hint: hint ?? "",
    ruleIds: ruleIds ?? [],
    skillIds: skillIds ?? [],
  });
  if (raw === '{"hint":"","ruleIds":[],"skillIds":[]}') return undefined;
  return createHash("sha256").update(raw).digest("hex").slice(0, 16);
}

function extractAutoRouteFromEvents(
  events: Array<{ event: string; data: unknown }>
): { chosenRosterId: string | null; routeDecision: Record<string, unknown> | null } {
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i]!;
    if (ev.event !== "status" || !ev.data || typeof ev.data !== "object") continue;
    const ar = (ev.data as { autoRoute?: Record<string, unknown> }).autoRoute;
    if (!ar) continue;
    const rosterId =
      typeof ar.rosterId === "string"
        ? ar.rosterId
        : typeof ar.model === "string"
          ? String(ar.model)
          : null;
    return { chosenRosterId: rosterId, routeDecision: ar };
  }
  return { chosenRosterId: null, routeDecision: null };
}

/**
 * Cheap routing replay: where would Auto pick for this mission prompt?
 */
export async function replayAutoRouteForMission(opts: {
  suite: ResolvedMissionSuite;
  plane: InferenceSupplyPlane;
  userId: string;
  agentId?: string | null;
}): Promise<{
  chosenRosterId: string | null;
  pickRank: number | null;
  routeDecision: Record<string, unknown>;
}> {
  // Dynamic import avoids cycle: index.ts re-exports dogfood-runner.
  const { resolveAutoRoute } = await import("./index.js");
  const route = await resolveAutoRoute({
    userMessage: opts.suite.userMessage,
    hasTools: opts.suite.toolSet !== "none",
    plane: opts.plane,
    userId: opts.userId,
    agentId: opts.agentId ?? opts.suite.agentId,
  });
  if (!route) {
    return {
      chosenRosterId: null,
      pickRank: null,
      routeDecision: { error: "no_route" },
    };
  }
  const failover = Array.isArray(route.failover) ? route.failover : [];
  const ordered = [route.rosterId, ...failover.filter((id) => id !== route.rosterId)];
  const pickRank = 1;
  return {
    chosenRosterId: route.rosterId,
    pickRank,
    routeDecision: {
      band: route.band,
      toolSet: route.toolSet,
      provider: route.provider,
      modelId: route.modelId,
      rosterId: route.rosterId,
      confidence: route.confidence,
      reasons: route.reasons?.slice(0, 8),
      failover: ordered.slice(0, 5),
    },
  };
}

/**
 * Run one dogfood / mission suite.
 * candidate=roster: pinned free baseline; auto: one live Auto turn;
 * compare: roster then auto.
 */
export async function runDogfoodSuite(opts: {
  suiteId: string;
  auth: DogfoodAuth;
  rosterIds?: string[];
  maxCandidates?: number;
  plane?: InferenceSupplyPlane;
  freeOnly?: boolean;
  experiment?: BenchExperiment;
  harnessProfile?: string;
  scaffoldHint?: string;
  scaffoldRuleIds?: string[];
  scaffoldSkillIds?: string[];
  candidate?: DogfoodCandidate;
  /** Active agent; scopes missions + score priors. Default intelligence. */
  agentId?: string | null;
}): Promise<DogfoodRunResult> {
  const { normalizeBenchAgentId } = await import("./bench-agent.js");
  const agentId = normalizeBenchAgentId(opts.agentId);
  const suite = resolveMissionSuite(opts.auth.tenantDb, opts.suiteId, {
    agentId,
  });
  if (!suite) {
    throw new Error(
      `Unknown mission suite for agent ${agentId}: ${opts.suiteId}`
    );
  }

  const plane: InferenceSupplyPlane = opts.plane === "user" ? "user" : "platform";
  if (plane === "platform" && !opts.auth.user.isAdmin) {
    throw new Error("GodMode Inference dogfood benches require Admin");
  }
  if (plane === "user" && !opts.auth.user.id?.trim()) {
    throw new Error("User Inference dogfood benches require a signed-in user");
  }

  const experiment: BenchExperiment = opts.experiment ?? "fresh";
  const candidate: DogfoodCandidate = opts.candidate ?? "roster";
  const hash = scaffoldHash(
    opts.scaffoldHint,
    opts.scaffoldRuleIds,
    opts.scaffoldSkillIds
  );

  const storeScope = {
    plane,
    userId: plane === "user" ? opts.auth.user.id : null,
    agentId,
  };
  const handlers = getAiChatTurnHandlers();
  const records: ReturnType<typeof recordBenchSkillScore>[] = [];
  const benchRunId = `dogfood-${plane}-${agentId}-${suite.id}-${Date.now()}`;

  const runOnePinned = async (entry: {
    id: string;
    provider: string;
    model: string;
  }) => {
    const started = Date.now();
    let turnError: string | undefined;
    let chatId = "";
    const events: Array<{ event: string; data: unknown }> = [];
    try {
      const prepared = await handlers.prepare(opts.auth, {
        message: suite.userMessage,
        agentId,
        autoAcceptTools: suite.autoAcceptTools,
        chatMode: "agent",
        toolAutonomy: "full",
        forceRosterId: entry.id,
        forceToolSet: suite.toolSet,
        forceInferencePlane: plane,
        forceHarnessProfileId:
          experiment === "harness"
            ? opts.harnessProfile ||
              (entry.provider === "local" || /gemma/i.test(entry.model)
                ? "gemma-4"
                : undefined)
            : undefined,
        forceSystemDelta:
          experiment === "scaffold"
            ? opts.scaffoldHint
            : suite.toolSet && suite.toolSet !== "none"
              ? "Mission rule: call the required tools via real function calls. Never claim you navigated, snapped, or read a file unless a tool result is in this turn."
              : undefined,
        benchRunId,
      });
      if (!prepared.ok) {
        turnError =
          typeof prepared.body.error === "string"
            ? prepared.body.error
            : `prepare failed (${prepared.status})`;
      } else {
        chatId = prepared.prepared.activeChatId;
        await handlers.run(prepared.prepared, {
          send: (event, data) => {
            events.push({ event, data });
            if (event === "error") {
              const err =
                data && typeof data === "object" && "error" in data
                  ? String((data as { error?: unknown }).error ?? "")
                  : "";
              if (err) turnError = err;
            }
          },
          sendPing: () => {},
          abortSignal: AbortSignal.timeout(180_000),
          isClosed: () => false,
        });
      }
    } catch (err) {
      turnError = err instanceof Error ? err.message : String(err);
    }

    const latencyMs = Date.now() - started;
    const dissect = chatId
      ? loadSessionDissect(opts.auth.tenantDb, chatId, latencyMs, turnError)
      : {
          chatId: "",
          assistantText: "",
          toolNames: [] as string[],
          toolOk: [] as string[],
          error: turnError ?? "no chat",
          latencyMs,
        };

    const gated = scoreMission(suite.contract, dissect);
    const record = recordBenchSkillScore(
      {
        rosterId: entry.id,
        provider: entry.provider,
        model: entry.model,
        skillId: suite.skillId,
        score: gated.score,
        ok: gated.ok && !turnError,
        chatId: chatId || undefined,
        latencyMs,
        gates: {
          ...gated.gates,
          toolRounds: gated.efficiency?.toolRounds ?? dissect.toolNames.length,
        },
        error: turnError,
        evidence: gated.evidence,
        workflowId: suite.workflowId,
        experiment,
        harnessProfile: opts.harnessProfile,
        scaffoldHash: hash,
        mode: "pinned",
      },
      storeScope
    );
    appendBenchEvent(
      {
        rosterId: record.rosterId,
        provider: record.provider,
        model: record.model,
        suiteId: suite.id,
        score: record.score,
        ok: record.ok,
        measuredAt: record.measuredAt,
        latencyMs: record.latencyMs,
        gates: {
          ...record.gates,
          skillId: suite.skillId,
          chatId: chatId || "",
          experiment,
          mode: "pinned",
        },
        error: record.error,
      },
      storeScope
    );
    records.push(record);
  };

  const runAutoLive = async (): Promise<AutoBenchSummary> => {
    const replay = await replayAutoRouteForMission({
      suite,
      plane,
      userId: opts.auth.user.id,
      agentId,
    });
    const started = Date.now();
    let turnError: string | undefined;
    let chatId = "";
    const events: Array<{ event: string; data: unknown }> = [];
    try {
      const prepared = await handlers.prepare(opts.auth, {
        message: suite.userMessage,
        agentId,
        autoAcceptTools: suite.autoAcceptTools,
        chatMode: "agent",
        toolAutonomy: "full",
        forceAutoRoute: true,
        forceToolSet: suite.toolSet,
        forceInferencePlane: plane,
        forceHarnessProfileId:
          experiment === "harness" ? opts.harnessProfile : undefined,
        forceSystemDelta:
          experiment === "scaffold"
            ? opts.scaffoldHint
            : suite.toolSet && suite.toolSet !== "none"
              ? "Mission rule: call the required tools via real function calls. Never claim you navigated, snapped, or read a file unless a tool result is in this turn."
              : undefined,
        benchRunId: `${benchRunId}-auto`,
      });
      if (!prepared.ok) {
        turnError =
          typeof prepared.body.error === "string"
            ? prepared.body.error
            : `prepare failed (${prepared.status})`;
      } else {
        chatId = prepared.prepared.activeChatId;
        await handlers.run(prepared.prepared, {
          send: (event, data) => {
            events.push({ event, data });
            if (event === "error") {
              const err =
                data && typeof data === "object" && "error" in data
                  ? String((data as { error?: unknown }).error ?? "")
                  : "";
              if (err) turnError = err;
            }
          },
          sendPing: () => {},
          abortSignal: AbortSignal.timeout(180_000),
          isClosed: () => false,
        });
      }
    } catch (err) {
      turnError = err instanceof Error ? err.message : String(err);
    }

    const fromEvents = extractAutoRouteFromEvents(events);
    const chosenRosterId =
      fromEvents.chosenRosterId ?? replay.chosenRosterId;
    const latencyMs = Date.now() - started;
    const dissect = chatId
      ? loadSessionDissect(opts.auth.tenantDb, chatId, latencyMs, turnError)
      : {
          chatId: "",
          assistantText: "",
          toolNames: [] as string[],
          toolOk: [] as string[],
          error: turnError ?? "no chat",
          latencyMs,
        };
    const gated = scoreMission(suite.contract, dissect);
    const record = recordBenchSkillScore(
      {
        rosterId: AUTO_BENCH_ROSTER_ID,
        provider: "godmode",
        model: "auto",
        skillId: suite.skillId,
        score: gated.score,
        ok: gated.ok && !turnError,
        chatId: chatId || undefined,
        latencyMs,
        gates: gated.gates,
        error: turnError,
        evidence: gated.evidence,
        workflowId: suite.workflowId,
        experiment,
        harnessProfile: opts.harnessProfile,
        scaffoldHash: hash,
        mode: "auto",
        chosenRosterId: chosenRosterId ?? undefined,
        routeDecision: fromEvents.routeDecision ?? replay.routeDecision,
      },
      storeScope
    );
    appendBenchEvent(
      {
        rosterId: AUTO_BENCH_ROSTER_ID,
        provider: "godmode",
        model: "auto",
        suiteId: suite.id,
        score: record.score,
        ok: record.ok,
        measuredAt: record.measuredAt,
        latencyMs: record.latencyMs,
        gates: {
          ...record.gates,
          skillId: suite.skillId,
          chatId: chatId || "",
          experiment,
          mode: "auto",
          chosenRosterId: chosenRosterId ?? "",
        },
        error: record.error,
      },
      storeScope
    );
    records.push(record);

    const pinnedScores = records
      .filter((r) => (r.mode ?? "pinned") === "pinned")
      .map((r) => r.score);
    const bestPinned =
      pinnedScores.length > 0 ? Math.max(...pinnedScores) : null;
    return {
      chosenRosterId,
      executionScore: record.score,
      executionOk: record.ok,
      pickRank: replay.pickRank,
      regretVsBest:
        bestPinned != null ? bestPinned - record.score : null,
      routeDecision: fromEvents.routeDecision ?? replay.routeDecision,
    };
  };

  let autoSummary: AutoBenchSummary | undefined;

  if (candidate === "roster" || candidate === "compare") {
    const listOpts = { plane, userId: opts.auth.user.id };
    const freeOnly = opts.freeOnly !== false;
    const available = freeOnly
      ? listSelectedFreeBenchCandidates({
          ...listOpts,
          rosterIds: opts.rosterIds,
          toolSet: suite.toolSet,
        })
      : listAvailableRosterEntries(getInferenceRoster(), listOpts);
    // Catalog free pools can be large; allow up to 100 per suite pass.
    const cap = Math.max(
      1,
      Math.min(
        opts.maxCandidates ??
          suite.contract.defaults?.maxCandidates ??
          100,
        100
      )
    );
    const targets =
      opts.rosterIds && opts.rosterIds.length > 0 && !freeOnly
        ? available.filter((e) => opts.rosterIds!.includes(e.id)).slice(0, cap)
        : available.slice(0, cap);
    for (const entry of targets) {
      await runOnePinned(entry);
    }
  }

  if (candidate === "auto" || candidate === "compare") {
    autoSummary = await runAutoLive();
  }

  return {
    suiteId: suite.id,
    skillId: suite.skillId,
    workflowId: suite.workflowId,
    ranAt: new Date().toISOString(),
    experiment,
    records,
    autoSummary,
  };
}

export {
  listMissionSuiteIds,
  resolveMissionSuite,
  type ResolvedMissionSuite,
  type WorkflowBenchContract,
  type BenchExperiment,
  type BenchCandidateMode,
};
