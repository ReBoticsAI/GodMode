/**
 * Systems‑1 Auto decisions via EmbeddingGemma (closed typed schema).
 * Scores band, thinking, toolPolicy, and rosterFit blurbs in parallel.
 * Fail-open per axis. Does not RAG full provider docs.
 */

import {
  confidenceFromScores,
  cosine,
  embedBaseUrl,
  embedOne,
  EMBED_CONFIDENCE_THRESHOLD,
  EMBED_TIMEOUT_MS_DEFAULT,
  pickBest,
} from "./embed-enrich.js";
import {
  defaultToolSetForBand,
  isToolSet,
  toolPolicyFromToolSet,
} from "./tool-packs.js";
import type {
  InferenceBand,
  InferenceCapability,
  RosterEntry,
  SystemOneAxisScore,
  ToolPolicy,
  ToolSet,
} from "./types.js";
import { INFERENCE_BANDS } from "./types.js";

type LabelProto = { key: string; text: string };

const BAND_LABELS: LabelProto[] = [
  {
    key: "trivial",
    text: "trivial short FAQ greeting yes-no or one-line lookup",
  },
  {
    key: "chat",
    text: "normal conversational chat dialogue explanation or advice",
  },
  {
    key: "tools",
    text: "needs agent tools browser shell files workflows or multi-step actions",
  },
  {
    key: "hard",
    text: "hard multi-step reasoning architecture refactor long context deep analysis",
  },
];

const THINKING_LABELS: LabelProto[] = [
  { key: "off", text: "direct short answer without deep reasoning" },
  { key: "on", text: "needs deep careful step by step reasoning" },
];

const TOOLS_LABELS: LabelProto[] = [
  { key: "none", text: "plain conversation no tools needed" },
  { key: "light", text: "may need a light tool like browser navigate or ask user" },
  { key: "full", text: "needs browser shell mcp skills or multi-tool agent use" },
];

const TOOL_SET_LABELS: LabelProto[] = [
  { key: "none", text: "no tools plain chat greeting or FAQ" },
  { key: "light", text: "light signup ask user or simple browser navigate" },
  { key: "browser", text: "browser automation fill forms click navigate snapshot" },
  {
    key: "filesystem",
    text: "read write list files edit code on disk filesystem",
  },
  { key: "git", text: "git status commit push pull request clone branch" },
  {
    key: "coding",
    text: "coding agent edit files terminal git codebase search refactor",
  },
  {
    key: "vault",
    text: "vault secrets api keys secure paste credentials connect provider",
  },
  {
    key: "full",
    text: "full agent toolkit multi-domain tools workflows plugins everything",
  },
];

const NEED_CAPS_LABELS: LabelProto[] = [
  { key: "tools", text: "requires function calling or tool use" },
  { key: "vision", text: "requires image or vision understanding" },
  { key: "long_context", text: "requires very long context large document" },
];

let protoCache: Map<string, number[]> = new Map();
let rosterBlurbCache: Map<string, number[]> = new Map();

const SYSTEM_ONE_TIMEOUT_MS = Math.max(
  EMBED_TIMEOUT_MS_DEFAULT,
  Number(process.env.GODMODE_ROUTER_SYSTEM_ONE_TIMEOUT_MS) || 400
);

export function resetSystemOneCachesForTests(): void {
  protoCache = new Map();
  rosterBlurbCache = new Map();
}

/** Invalidate roster blurb vectors after catalog sync. */
export function invalidateRosterBlurbCache(): void {
  rosterBlurbCache = new Map();
}

function defaultBlurb(entry: RosterEntry): string {
  if (entry.blurb?.trim()) return entry.blurb.trim();
  const caps = entry.capabilities.join(" ");
  const tags = (entry.tags ?? []).join(" ");
  return [
    `${entry.provider} model ${entry.model}.`,
    `Band ${entry.band}.`,
    caps ? `Capabilities ${caps}.` : "",
    tags ? `Tags ${tags}.` : "",
    entry.costPer1kIn === 0 && entry.costPer1kOut === 0 ? "Free." : "Paid.",
  ]
    .filter(Boolean)
    .join(" ");
}

function axisFromPick(
  pick: { key: string; top1: number; top2?: number } | null,
  scores: Array<[string, number]>
): SystemOneAxisScore | null {
  if (!pick) return null;
  return {
    choice: pick.key,
    confidence: confidenceFromScores(pick.top1, pick.top2),
    scores: scores.map(([key, score]) => ({ key, score })),
  };
}

async function scoreProtos(
  base: string,
  promptVec: number[],
  labels: LabelProto[],
  signal: AbortSignal,
  embed: (
    base: string,
    text: string,
    signal: AbortSignal
  ) => Promise<number[]>
): Promise<Array<[string, number]>> {
  const out: Array<[string, number]> = [];
  for (const lab of labels) {
    let emb = protoCache.get(lab.key);
    if (!emb) {
      emb = await embed(base, lab.text, signal);
      protoCache.set(lab.key, emb);
    }
    out.push([lab.key, cosine(promptVec, emb)]);
  }
  return out;
}

export type SystemOneDecision = {
  band: InferenceBand;
  bandAxis: SystemOneAxisScore | null;
  enableThinking: boolean;
  thinkingAxis: SystemOneAxisScore | null;
  toolPolicy: ToolPolicy;
  toolPolicyAxis: SystemOneAxisScore | null;
  toolSet: ToolSet;
  toolSetAxis: SystemOneAxisScore | null;
  needCaps: InferenceCapability[];
  rosterFitScores: Record<string, number>;
  rosterFitTop: Array<{ id: string; score: number }>;
  confidence: number;
  source: "embeddings" | "heuristic";
  reasons: string[];
};

function knobsFromAxes(
  bandAxis: SystemOneAxisScore | null,
  thinkingAxis: SystemOneAxisScore | null,
  toolsAxis: SystemOneAxisScore | null,
  toolSetAxis: SystemOneAxisScore | null,
  heuristicBand: InferenceBand,
  hasTools?: boolean
): {
  band: InferenceBand;
  enableThinking: boolean;
  toolPolicy: ToolPolicy;
  toolSet: ToolSet;
  maxTokens: number;
  usedEmbed: boolean;
} {
  const thresh = EMBED_CONFIDENCE_THRESHOLD;
  let band = heuristicBand;
  let usedEmbed = false;
  if (
    bandAxis &&
    bandAxis.confidence >= thresh &&
    (INFERENCE_BANDS as string[]).includes(bandAxis.choice)
  ) {
    band = bandAxis.choice as InferenceBand;
    usedEmbed = true;
  }

  let enableThinking = band === "hard";
  if (thinkingAxis && thinkingAxis.confidence >= thresh) {
    enableThinking = thinkingAxis.choice === "on";
    usedEmbed = true;
  }

  let toolSet = defaultToolSetForBand(band, hasTools);
  if (toolSetAxis && toolSetAxis.confidence >= thresh && isToolSet(toolSetAxis.choice)) {
    toolSet = toolSetAxis.choice;
    usedEmbed = true;
  }
  // Hard fact: toolish turns cannot stay on none.
  if (hasTools && toolSet === "none") {
    toolSet = "browser";
  }

  let toolPolicy = toolPolicyFromToolSet(toolSet);
  if (toolsAxis && toolsAxis.confidence >= thresh) {
    if (
      toolsAxis.choice === "none" ||
      toolsAxis.choice === "light" ||
      toolsAxis.choice === "full"
    ) {
      // Coarse axis can raise floor but toolSet remains SoR for packs.
      const coarse = toolsAxis.choice as ToolPolicy;
      if (coarse === "full" && toolSet !== "full" && toolSet !== "coding") {
        toolSet = "coding";
        toolPolicy = "full";
      } else if (coarse === "none" && !hasTools && toolSet === "none") {
        toolPolicy = "none";
      } else if (coarse === "light" && toolPolicy === "none") {
        toolSet = "light";
        toolPolicy = "light";
      }
      usedEmbed = true;
    }
  }
  toolPolicy = toolPolicyFromToolSet(toolSet);

  const maxTokens =
    band === "hard" || enableThinking
      ? 4096
      : band === "trivial"
        ? 512
        : 2048;

  return { band, enableThinking, toolPolicy, toolSet, maxTokens, usedEmbed };
}

/**
 * Parallel Systems‑1 scores for Auto routing.
 * `fetchImpl` / `embedFn` override for tests.
 */
export async function scoreSystemOneDecisions(opts: {
  userText: string;
  heuristicBand: InferenceBand;
  roster: RosterEntry[];
  hasTools?: boolean;
  hasImages?: boolean;
  historyChars?: number;
  embedFn?: (
    base: string,
    text: string,
    signal: AbortSignal
  ) => Promise<number[]>;
}): Promise<SystemOneDecision> {
  const reasons: string[] = [];
  const heuristicToolSet = defaultToolSetForBand(
    opts.heuristicBand,
    opts.hasTools
  );
  const heuristic: SystemOneDecision = {
    band: opts.heuristicBand,
    bandAxis: null,
    enableThinking: opts.heuristicBand === "hard",
    thinkingAxis: null,
    toolPolicy: toolPolicyFromToolSet(heuristicToolSet),
    toolPolicyAxis: null,
    toolSet: heuristicToolSet,
    toolSetAxis: null,
    needCaps: [],
    rosterFitScores: {},
    rosterFitTop: [],
    confidence: 0,
    source: "heuristic",
    reasons: ["system1=heuristic floor"],
  };

  const text = (opts.userText ?? "").trim();
  if (!text) return heuristic;

  const base = embedBaseUrl();
  const embed = opts.embedFn ?? embedOne;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SYSTEM_ONE_TIMEOUT_MS);

  try {
    const promptVec = await embed(base, text, controller.signal);
    if (promptVec.length === 0) {
      return {
        ...heuristic,
        reasons: ["system1=embed empty; heuristics kept"],
      };
    }

    const bandScores = await scoreProtos(
      base,
      promptVec,
      BAND_LABELS,
      controller.signal,
      embed
    );
    const thinkScores = await scoreProtos(
      base,
      promptVec,
      THINKING_LABELS,
      controller.signal,
      embed
    );
    const toolScores = await scoreProtos(
      base,
      promptVec,
      TOOLS_LABELS,
      controller.signal,
      embed
    );
    const toolSetScores = await scoreProtos(
      base,
      promptVec,
      TOOL_SET_LABELS,
      controller.signal,
      embed
    );
    const needScores = await scoreProtos(
      base,
      promptVec,
      NEED_CAPS_LABELS,
      controller.signal,
      embed
    );

    const bandPick = pickBest(bandScores);
    const thinkPick = pickBest(thinkScores);
    const toolsPick = pickBest(toolScores);
    const toolSetPick = pickBest(toolSetScores);
    const bandAxis = axisFromPick(bandPick, bandScores);
    const thinkingAxis = axisFromPick(thinkPick, thinkScores);
    const toolPolicyAxis = axisFromPick(toolsPick, toolScores);
    const toolSetAxis = axisFromPick(toolSetPick, toolSetScores);

    const knobs = knobsFromAxes(
      bandAxis,
      thinkingAxis,
      toolPolicyAxis,
      toolSetAxis,
      opts.heuristicBand,
      opts.hasTools
    );

    const needCaps: InferenceCapability[] = [];
    if (opts.hasTools) needCaps.push("tools");
    if (opts.hasImages) needCaps.push("vision");
    if ((opts.historyChars ?? 0) > 20_000) needCaps.push("long_context");
    for (const [key, score] of needScores) {
      if (
        score >= 0.55 &&
        (key === "tools" || key === "vision" || key === "long_context") &&
        !needCaps.includes(key)
      ) {
        needCaps.push(key);
      }
    }

    const rosterFitScores: Record<string, number> = {};
    for (const entry of opts.roster) {
      const blurb = defaultBlurb(entry);
      const cacheKey = `${entry.id}::${blurb}`;
      let emb = rosterBlurbCache.get(cacheKey);
      if (!emb) {
        emb = await embed(base, blurb, controller.signal);
        rosterBlurbCache.set(cacheKey, emb);
      }
      rosterFitScores[entry.id] = cosine(promptVec, emb);
    }
    const rosterFitTop = Object.entries(rosterFitScores)
      .map(([id, score]) => ({ id, score }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    const conf = Math.max(
      bandAxis?.confidence ?? 0,
      thinkingAxis?.confidence ?? 0,
      toolPolicyAxis?.confidence ?? 0,
      toolSetAxis?.confidence ?? 0,
      rosterFitTop[0]?.score ?? 0
    );

    reasons.push(
      `system1=band:${knobs.band} thinking:${knobs.enableThinking ? "on" : "off"} toolSet:${knobs.toolSet} tools:${knobs.toolPolicy} conf=${conf.toFixed(2)}`
    );
    if (rosterFitTop[0]) {
      reasons.push(
        `system1=rosterFit top ${rosterFitTop[0].id}(${rosterFitTop[0].score.toFixed(2)})`
      );
    }

    return {
      band: knobs.band,
      bandAxis,
      enableThinking: knobs.enableThinking,
      thinkingAxis,
      toolPolicy: knobs.toolPolicy,
      toolPolicyAxis,
      toolSet: knobs.toolSet,
      toolSetAxis,
      needCaps,
      rosterFitScores,
      rosterFitTop,
      confidence: conf,
      source: knobs.usedEmbed ? "embeddings" : "heuristic",
      reasons,
    };
  } catch {
    return {
      ...heuristic,
      reasons: ["system1=unavailable; heuristics kept"],
    };
  } finally {
    clearTimeout(timer);
  }
}
