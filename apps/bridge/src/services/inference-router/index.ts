import { classifyComplexity } from "./classifier.js";
import {
  planLlmKnobs,
  scoreComplexity,
} from "./decision-knobs.js";
import { appendRouteDecision, listRouteDecisions } from "./decisions.js";
import {
  skillIdFromToolSet,
  skillScoreForRoster,
} from "./bench-skills.js";
import {
  getInferenceRoster,
  listAvailableFreeRosterEntries,
  listAvailableRosterEntries,
  resetInferenceRoster,
  setInferenceRoster,
} from "./roster.js";
import {
  getQuotaSnapshot,
  listQuotaSnapshots,
  markProviderExhausted,
  recordQuotaAttempt,
} from "./quota-ledger.js";
import { selectRosterCandidate } from "./select.js";
import { scoreSystemOneDecisions } from "./system-one.js";
import type {
  AutoRouteRequest,
  AutoRouteResult,
  InferenceBand,
  RosterEntry,
} from "./types.js";
import { GODMODE_INFERENCE_PROVIDERS } from "../godmode-inference-supply.js";

export type {
  AutoPreference,
  AutoRouteRequest,
  AutoRouteResult,
  ClassifyResult,
  DecisionSource,
  InferenceBand,
  RosterEntry,
  RouteDecisionLog,
  ToolPolicy,
  ToolSet,
} from "./types.js";
export { INFERENCE_BANDS } from "./types.js";
export {
  DEFAULT_INFERENCE_ROSTER,
  getInferenceRoster,
  getStoredInferenceRoster,
  listAvailableFreeRosterEntries,
  listAvailableRosterEntries,
  resetInferenceRoster,
  setInferenceRoster,
} from "./roster.js";
export {
  applyBenchScoresToRoster,
  blendCapabilityScore,
  listBenchScores,
  loadBenchScores,
  recordBenchScore,
} from "./bench-scores.js";
export {
  BENCH_SUITES,
  listBenchSuiteIds,
  runBenchSuite,
  runPinnedBenchInference,
  runPinnedChatCompletion,
} from "./bench-runner.js";
export {
  BENCH_SKILL_IDS,
  getBestRosterForSkill,
  listBenchSkillScores,
  loadBenchSkills,
  recordBenchSkillScore,
  skillIdFromToolSet,
  skillScoreForRoster,
  type BenchSkillId,
} from "./bench-skills.js";
export {
  DOGFOOD_SUITES,
  isDogfoodSuiteId,
  listDogfoodSuiteIds,
  runDogfoodSuite,
  type DogfoodSuiteId,
} from "./dogfood-runner.js";
export {
  applyForcedRosterToAgent,
  buildForcedAutoRoute,
  resolveForcedRosterEntry,
} from "./force-roster.js";
export {
  classifyComplexity,
  classifyHeuristic,
} from "./classifier.js";
export {
  bandFromScoreAndPreference,
  isToolishUserText,
  planLlmKnobs,
  raiseBand,
  scoreComplexity,
} from "./decision-knobs.js";
export {
  confidenceFromScores,
  cosine,
  embedBaseUrl,
  enrichWithEmbeddings,
  resetEmbedLabelCacheForTests,
} from "./embed-enrich.js";
export {
  getQuotaSnapshot,
  listQuotaSnapshots,
  markProviderExhausted,
  recordQuotaAttempt,
  isRosterEntryWithinQuota,
  resetQuotaLedgerForTests,
} from "./quota-ledger.js";
export { listRouteDecisions, appendRouteDecision } from "./decisions.js";
export {
  classifyProviderError,
  clearModelQuarantine,
  isModelQuarantined,
  listModelQuarantine,
  noteDurableProviderError,
} from "./bench-model-quarantine.js";
export {
  ACCEPT_PROBE_SUITE_ID,
  runModelAcceptProbe,
  type AcceptProbeResult,
  type AcceptProbeRow,
} from "./model-accept-probe.js";
export { selectRosterCandidate, rankScore } from "./select.js";
export {
  applyRosterFromCatalog,
  distillRosterBlurb,
  proposeRosterFromCatalog,
  rosterEntryFromCatalogRow,
} from "./roster-from-catalog.js";
export {
  scoreSystemOneDecisions,
  resetSystemOneCachesForTests,
  invalidateRosterBlurbCache,
} from "./system-one.js";
export {
  TOOL_SETS,
  TOOL_PACK_NAMES,
  REQUEST_TOOLS_NAME,
  MAX_TOOL_EXPAND_PER_TURN,
  filterSchemasByToolSet,
  initialAdvertisedToolNames,
  namesForToolSet,
  namesForPacks,
  expandToolNames,
  toolPolicyFromToolSet,
  defaultToolSetForBand,
  isToolSet,
} from "./tool-packs.js";

/**
 * Systems‑1 Auto route: EmbeddingGemma typed decisions + hard filters.
 * Optional LLM band raise only when GODMODE_ROUTER_LLM_CLASSIFIER=1.
 */
export async function resolveAutoRoute(
  req: AutoRouteRequest
): Promise<AutoRouteResult | null> {
  const preference = req.preference ?? "auto";
  const score = scoreComplexity(req.userMessage ?? "");
  const plane = req.plane === "user" ? "user" : "platform";

  const classify =
    req.band != null
      ? {
          band: req.band,
          reason: "forced band",
          source: "heuristic" as const,
          complexityScore: score,
        }
      : await classifyComplexity({
          userMessage: req.userMessage,
          chatMode: req.chatMode,
          hasTools: req.hasTools,
          hasImages: req.hasImages,
          historyChars: req.historyChars,
          preference,
          userId: req.userId,
          plane,
        });

  const available = req.freeOnly
    ? listAvailableFreeRosterEntries(undefined, {
        userId: req.userId,
        plane,
      })
    : listAvailableRosterEntries(undefined, {
        userId: req.userId,
        plane,
      });

  const systemOne = await scoreSystemOneDecisions({
    userText: req.userMessage ?? "",
    heuristicBand: classify.band,
    roster: available,
    hasTools: req.hasTools,
    hasImages: req.hasImages,
    historyChars: req.historyChars,
  });

  const band = req.band ?? systemOne.band;
  const heuristicKnobs = planLlmKnobs({
    userText: req.userMessage ?? "",
    preference,
    score: classify.complexityScore ?? score,
    band,
  });
  const knobs = {
    enableThinking: systemOne.enableThinking,
    maxTokens: heuristicKnobs.maxTokens,
    toolPolicy: systemOne.toolPolicy,
    toolSet: systemOne.toolSet,
    reasons: [
      ...heuristicKnobs.reasons,
      ...systemOne.reasons,
      classify.reason,
    ],
  };
  if (systemOne.enableThinking) {
    knobs.maxTokens = Math.max(knobs.maxTokens, 4096);
  } else if (band === "trivial") {
    knobs.maxTokens = Math.min(knobs.maxTokens, 512);
  }

  const skillId = skillIdFromToolSet(systemOne.toolSet, band);
  const skillScores: Record<string, number> = {};
  if (skillId) {
    for (const e of available) {
      const s = skillScoreForRoster(e.id, skillId, {
        plane,
        userId: req.userId ?? null,
        agentId: req.agentId ?? null,
      });
      if (s != null) skillScores[e.id] = s;
    }
  }

  const result = selectRosterCandidate({
    band,
    classify: {
      ...classify,
      band,
      reason:
        systemOne.source === "embeddings"
          ? `system1:${classify.reason}`
          : classify.reason,
      source: classify.source,
    },
    hasTools: req.hasTools,
    hasImages: req.hasImages,
    historyChars: req.historyChars,
    excludeIds: req.excludeIds,
    knobs,
    roster: available,
    userId: req.userId,
    plane,
    extraRequired: systemOne.needCaps.filter((c) => {
      if (c === "tools") return Boolean(req.hasTools);
      if (c === "vision") return Boolean(req.hasImages);
      if (c === "long_context") return (req.historyChars ?? 0) > 20_000;
      return false;
    }),
    rosterFitScores: systemOne.rosterFitScores,
    skillScores:
      Object.keys(skillScores).length > 0 ? skillScores : undefined,
    decisionSource:
      systemOne.source === "embeddings"
        ? "embeddings"
        : classify.source === "model"
          ? "model"
          : "heuristic",
    confidence: Math.max(systemOne.confidence, 0),
    extraReasons: [
      ...systemOne.reasons,
      ...(skillId ? [`dogfoodSkill=${skillId}`] : []),
    ],
  });

  appendRouteDecision({
    at: new Date().toISOString(),
    band,
    classifySource: classify.source,
    classifyReason: classify.reason,
    chosenRosterId: result?.rosterId ?? null,
    chosenModel: result?.modelId ?? null,
    chosenProvider: result?.provider ?? null,
    attempts: req.excludeIds ?? [],
    error: result ? undefined : "no healthy supply in roster",
    complexityScore: result?.complexityScore ?? classify.complexityScore,
    enableThinking: result?.enableThinking,
    maxTokens: result?.maxTokens,
    toolPolicy: result?.toolPolicy,
    toolSet: result?.toolSet ?? systemOne.toolSet,
    confidence: result?.confidence,
    source: result?.source,
    reasons: result?.reasons,
    failover: result?.failover,
    systemOne: {
      band: systemOne.bandAxis ?? undefined,
      thinking: systemOne.thinkingAxis ?? undefined,
      toolPolicy: systemOne.toolPolicyAxis ?? undefined,
      toolSet: systemOne.toolSetAxis ?? undefined,
      rosterFitTop: systemOne.rosterFitTop,
    },
  });

  if (result && !result.toolSet) {
    result.toolSet = systemOne.toolSet;
  }
  return result;
}

/** After a failed upstream attempt, exclude that roster entry and try next. */
export async function resolveAutoRouteFailover(
  req: AutoRouteRequest,
  failed: { rosterId: string; provider: string; status?: number }
): Promise<AutoRouteResult | null> {
  // Rate limits and dead/invalid keys should not keep winning the next pick.
  if (
    failed.status === 429 ||
    failed.status === 503 ||
    failed.status === 401 ||
    failed.status === 403 ||
    failed.status === 402
  ) {
    markProviderExhausted(failed.provider, 120_000);
  } else {
    recordQuotaAttempt(failed.provider);
  }
  const excludeIds = [...(req.excludeIds ?? []), failed.rosterId];
  return resolveAutoRoute({ ...req, excludeIds, band: req.band });
}

export function getAutoRouterAdminSnapshot(): {
  roster: RosterEntry[];
  available: RosterEntry[];
  quotas: ReturnType<typeof listQuotaSnapshots>;
  decisions: ReturnType<typeof listRouteDecisions>;
} {
  const roster = getInferenceRoster();
  return {
    roster,
    available: listAvailableRosterEntries(roster),
    quotas: listQuotaSnapshots([...GODMODE_INFERENCE_PROVIDERS]),
    decisions: listRouteDecisions(25),
  };
}

export function bandOrder(): InferenceBand[] {
  return ["trivial", "chat", "tools", "hard"];
}

/**
 * Light tool name allowlist for toolPolicy=light.
 * Kept deliberately small so free Groq TPM (~8k) can run browser/signup
 * turns without the full agent tool catalog (or heavy skill/workflow schemas).
 */
export const LIGHT_TOOL_NAME_RE =
  /^(ask_user_choice|ask_user_secure|request_tools|browser_[a-z0-9_]+)$/i;

/** Canonical light names when the agent has toolAllow=null (all tools). */
export const LIGHT_TOOL_ALLOW = [
  "ask_user_choice",
  "ask_user_secure",
  "request_tools",
  "browser_session_create",
  "browser_session_list",
  "browser_session_close",
  "browser_navigate",
  "browser_click",
  "browser_type",
  "browser_select",
  "browser_screenshot",
  "browser_snapshot",
  "browser_session_pause",
  "browser_session_takeover",
  "browser_session_resume",
] as const;

export function filterToolsByPolicy(
  toolNames: string[] | null | undefined,
  policy: AutoRouteResult["toolPolicy"]
): string[] | null {
  if (policy === "full") return null; // no filter
  if (policy === "none") return [];
  if (toolNames == null) return [...LIGHT_TOOL_ALLOW];
  return toolNames.filter((n) => LIGHT_TOOL_NAME_RE.test(n));
}
