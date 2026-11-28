/**
 * Pin a roster row onto an agent clone for one Intelligence turn (dogfood).
 * Does not mutate the workspace model picker.
 */

import {
  resolveGodModeInferenceSupplyKey,
  supplyBaseUrlForProvider,
  supplySecretIdForProvider,
  type GodModeInferenceProvider,
} from "../godmode-inference-supply.js";
import { resolveUserVaultSupplyKey } from "../user-inference-supply.js";
import type { AiAgent } from "../agents/types.js";
import {
  initialAdvertisedToolNames,
  REQUEST_TOOLS_NAME,
  toolPolicyFromToolSet,
  isToolSet,
} from "./tool-packs.js";
import {
  getInferenceRoster,
  type InferenceSupplyPlane,
} from "./roster.js";
import { resolveBenchCandidateEntry } from "./bench-candidates.js";
import type {
  AutoRouteResult,
  RosterEntry,
  ToolSet,
} from "./types.js";

export function resolveForcedRosterEntry(
  rosterId: string,
  opts?: { plane?: InferenceSupplyPlane; userId?: string | null }
): RosterEntry | null {
  const id = rosterId.trim();
  if (!id) return null;
  const live = getInferenceRoster().find((e) => e.id === id);
  if (live) return live;
  return resolveBenchCandidateEntry(id, opts);
}

export function buildForcedAutoRoute(
  entry: RosterEntry,
  toolSet: ToolSet,
  plane: InferenceSupplyPlane = "platform"
): AutoRouteResult {
  const toolPolicy = toolPolicyFromToolSet(toolSet);
  const userPlane = plane === "user";
  const needsTools = toolSet !== "none";
  // Tool dogfood must not inherit trivial 512 maxTokens (local-gemma-trivial).
  const maxTokens = needsTools
    ? entry.band === "hard"
      ? 4096
      : 2048
    : entry.band === "hard"
      ? 4096
      : entry.band === "trivial"
        ? 512
        : 2048;
  return {
    rosterId: entry.id,
    provider: entry.provider,
    modelId: entry.model,
    transport: entry.provider,
    baseUrl: supplyBaseUrlForProvider(
      entry.provider as GodModeInferenceProvider
    ),
    apiKeyRef: supplySecretIdForProvider(entry.provider),
    userVaultSupply: userPlane,
    plane: userPlane ? "user" : "platform",
    band: entry.band,
    classify: {
      band: entry.band,
      reason: "forceRosterId dogfood",
      source: "heuristic",
      complexityScore: 0,
    },
    costPer1kIn: entry.costPer1kIn,
    costPer1kOut: entry.costPer1kOut,
    complexityScore: 0,
    enableThinking: entry.band === "hard",
    maxTokens,
    toolPolicy,
    toolSet,
    confidence: 1,
    source: "heuristic",
    reasons: [
      `forceRosterId=${entry.id}`,
      `toolSet=${toolSet}`,
      `plane=${plane}`,
    ],
    failover: [],
  };
}

export type ApplyForcedRosterOpts = {
  plane?: InferenceSupplyPlane;
  userId?: string | null;
};

/** Clone agent for a forced roster pin (provider backend, pack toolAllow). */
export function applyForcedRosterToAgent(
  agent: AiAgent,
  entry: RosterEntry,
  toolSetRaw?: string,
  opts?: ApplyForcedRosterOpts
): { runAgent: AiAgent; autoRoute: AutoRouteResult } {
  const plane = opts?.plane ?? "platform";
  const userId = opts?.userId ?? null;
  if (plane === "user") {
    const vaultKey = resolveUserVaultSupplyKey(entry.provider, userId);
    if (!vaultKey) {
      throw new Error(
        `No User Vault key for provider ${entry.provider} (roster ${entry.id})`
      );
    }
  } else {
    const key = resolveGodModeInferenceSupplyKey(entry.provider);
    if (!key) {
      throw new Error(
        `No platform supply key for provider ${entry.provider} (roster ${entry.id})`
      );
    }
  }
  const toolSet: ToolSet =
    toolSetRaw && isToolSet(toolSetRaw) ? toolSetRaw : "full";
  const route = buildForcedAutoRoute(entry, toolSet, plane);
  const packNames = initialAdvertisedToolNames(toolSet);
  // Dogfood packs are authoritative: do not shrink browser/coding tools away
  // when the agent allow-list is stale or incomplete.
  const toolAllow =
    packNames == null
      ? agent.toolAllow
      : packNames.length === 0
        ? []
        : packNames;
  const userPlane = plane === "user";
  const isLocal = entry.provider === "local";
  const runAgent: AiAgent = {
    ...agent,
    backend: "provider",
    thinking: {
      ...agent.thinking,
      enableThinking: route.enableThinking,
    },
    sampling: {
      ...agent.sampling,
      maxTokens:
        route.maxTokens > 0 ? route.maxTokens : agent.sampling.maxTokens,
    },
    toolAllow,
    config: {
      ...(agent.config ?? {}),
      provider: "openai_compatible",
      model: route.modelId,
      transport: route.transport,
      baseUrl: route.baseUrl,
      apiKeyRef: route.apiKeyRef,
      godmodeAuto: false,
      userAuto: userPlane,
      userVaultSupply: userPlane,
      godmodeAutoBand: route.band,
      godmodeAutoRosterId: route.rosterId,
      forceRosterId: entry.id,
      openrouter: route.transport === "openrouter" ? true : undefined,
      groq: route.transport === "groq" ? true : undefined,
      // Keep local Auto path on gemma-4 profile resolve (Fresh + Harness).
      ...(isLocal ? { transport: "local" as const } : {}),
    },
  };
  return { runAgent, autoRoute: route };
}
