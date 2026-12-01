/**
 * Suite-fit filters for free Benchmark candidates.
 * Agent chat/tool suites must not pull image, embed, audio, or specialty-only models.
 */

import type { RosterEntry, ToolSet } from "./types.js";

/**
 * Non-agent / non-chat modalities that should never enter chat or tool benches.
 * Aligns with probe skip heuristics in free-inference provider-probe.
 */
const NON_AGENT_MODALITY_RE =
  /embed(?:ding)?s?|whisper|\btts\b|\basr\b|speech|voice|flux|diffusion|imagen|dall-?e|stable-?diffusion|moderation|guard|translate|paligemma|active-speaker|rerank(?:er)?|\bclip\b|image-gen|text-to-image|speech-to-text|text-to-speech|vision|vlm|\bvl-|\bvl_|bevformer|sparsedrive|streampetr|cosmos-transfer|content-safety|muse-glimmer|diffusiongemma|perception|segformer|depth-anything|ocr-|whisper/i;

export function isNonAgentModalityModel(
  modelId: string,
  label?: string | null
): boolean {
  const blob = `${modelId} ${label ?? ""}`.trim().toLowerCase();
  if (!blob) return false;
  return NON_AGENT_MODALITY_RE.test(blob);
}

/** Suites that need tool calling (Browser, Coding, Vault, …). */
export function toolSetRequiresTools(toolSet?: ToolSet | null): boolean {
  return Boolean(toolSet && toolSet !== "none");
}

export function isToolCapableBenchEntry(entry: RosterEntry): boolean {
  if (entry.capabilities?.includes("tools")) return true;
  if (entry.band === "tools" || entry.band === "hard") return true;
  if (entry.tags?.includes("coding")) return true;
  return false;
}

/**
 * Keep models that can reasonably attempt the suite.
 * Always drops non-agent modalities. Tool suites also require tool capability.
 */
export function entryFitsBenchSuite(
  entry: RosterEntry,
  toolSet?: ToolSet | null
): boolean {
  const toolCapable = isToolCapableBenchEntry(entry);
  const nonAgent = isNonAgentModalityModel(entry.model, entry.blurb);
  // Catalog blurbs append "Vision" even for text/tool models that also expose
  // an image input. Keep those eligible when tools are declared; vision-only
  // rows without tools stay out of agent suites.
  const visionMentioned = /\bvision\b|\bvlm\b/i.test(
    `${entry.model} ${entry.blurb ?? ""}`
  );
  if (nonAgent && !(toolCapable && visionMentioned)) return false;
  if (toolSetRequiresTools(toolSet) && !toolCapable) {
    return false;
  }
  return true;
}

/**
 * Lower = earlier in free-baseline for tool suites. Catalog capabilityScore
 * alone promoted dead NIM / invalid OpenCode Admin keys over Groq.
 */
const TOOL_SUITE_PROVIDER_RANK: Record<string, number> = {
  groq: 10,
  openrouter: 20,
  fireworks: 25,
  together: 30,
  cerebras: 35,
  sambanova: 40,
  google_ai: 45,
  google: 45,
  deepseek: 50,
  mistral: 55,
  cohere: 60,
  local: 70,
  nvidia_nim: 200,
  opencode_console: 210,
  opencode: 210,
};

export function toolSuiteProviderRank(provider: string): number {
  return TOOL_SUITE_PROVIDER_RANK[String(provider ?? "").trim()] ?? 100;
}

export type FilterBenchSuiteOpts = {
  /** Prefer live Auto free roster seats before catalog sprawl. */
  prefer?: (entry: RosterEntry) => boolean;
};

export function filterEntriesForBenchSuite(
  entries: RosterEntry[],
  toolSet?: ToolSet | null,
  opts?: FilterBenchSuiteOpts
): RosterEntry[] {
  const fit = entries.filter((e) => entryFitsBenchSuite(e, toolSet));
  // Tool suites: Auto roster → healthy providers → capabilityScore.
  if (toolSetRequiresTools(toolSet)) {
    return fit.sort((a, b) => {
      const prefA = opts?.prefer?.(a) ? 0 : 1;
      const prefB = opts?.prefer?.(b) ? 0 : 1;
      if (prefA !== prefB) return prefA - prefB;
      const ra = toolSuiteProviderRank(a.provider);
      const rb = toolSuiteProviderRank(b.provider);
      if (ra !== rb) return ra - rb;
      const sa = a.capabilityScore ?? 0;
      const sb = b.capabilityScore ?? 0;
      if (sb !== sa) return sb - sa;
      return a.id.localeCompare(b.id);
    });
  }
  return fit.sort((a, b) => a.id.localeCompare(b.id));
}
