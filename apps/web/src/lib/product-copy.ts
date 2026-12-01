/** Canonical public positioning. Keep in sync with docs/NAMING.md, README, and docs/features/godmode-overview.md. */

/** Noun before the manifesto. Prefer over legacy "Control Center". */
export const GODMODE_CATEGORY = "Command Center";

/**
 * Exact verb clause. Do not shorten.
 * Full formula: `GodMode is the ${GODMODE_CATEGORY} where you ${GODMODE_MANIFESTO}` is wrong;
 * manifesto already starts with "Where you…". Use GODMODE_POSITIONING instead.
 */
export const GODMODE_MANIFESTO =
  "Where you Create, Edit, Organize, Connect, Monitor, Execute, Validate and Govern yourself, your people and your agents.";

/** Hero line for README, Overview, and overview hub. */
export const GODMODE_POSITIONING = `GodMode is the ${GODMODE_CATEGORY} where you Create, Edit, Organize, Connect, Monitor, Execute, Validate and Govern yourself, your people and your agents.`;

/** Public display names (marketing column of docs/NAMING.md). */
export const GODMODE_PUBLIC_NAMES = {
  inferenceRouter: "Inference Router",
  systems1PromptRouter: "Systems‑1 Prompt Router",
  promptAssembly: "Prompt assembly",
  rsi: "Recursive Self Improvement",
  rsiShort: "RSI",
  metadataKernel: "Metadata Kernel",
  digitalYou: "Digital You",
  intelligence: "Intelligence",
  chatFirstShell: "Chat-first shell",
  directory: "Directory",
  canvas: "Canvas",
  pluginPlatform: "Plugin platform",
  agentSystem: "Agent system",
} as const;

/**
 * @deprecated Retire from sell surfaces (README / Overview). Kept for transitional
 * deep pages that have not been rewritten yet. Prefer GODMODE_POSITIONING.
 */
export const GODMODE_BODY_ANALOGY_PARAS = [
  "Digital You is your twin inside GodMode: it learns your voice and conventions, guides you when you are here, and stands in when you are not.",
  "Intelligence grows GodMode from chat. Specialized agents own a job and execute.",
] as const;

/** @deprecated See GODMODE_BODY_ANALOGY_PARAS. */
export const GODMODE_BODY_ANALOGY = GODMODE_BODY_ANALOGY_PARAS.join(" ");
