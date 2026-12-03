import type { GodModeInferenceProvider } from "../godmode-inference-supply.js";

export type InferenceBand = "trivial" | "chat" | "tools" | "hard";

export const INFERENCE_BANDS: InferenceBand[] = [
  "trivial",
  "chat",
  "tools",
  "hard",
];

export type InferenceCapability = "tools" | "vision" | "long_context";

export type RosterTag = "fast" | "smart" | "coding" | "chat" | "local";

export type ToolPolicy = "none" | "light" | "full";

/** Systems‑1 closed tool surface for Auto (packs → registry names). */
export type ToolSet =
  | "none"
  | "light"
  | "browser"
  | "filesystem"
  | "git"
  | "coding"
  | "vault"
  | "notebook"
  | "full";

export type DecisionSource = "heuristic" | "model" | "embeddings" | "merged";

export type AutoPreference =
  | "auto"
  | "auto:fast"
  | "auto:smart"
  | "auto:chat"
  | "auto:coding";

export type RosterCaps = {
  rpm?: number;
  rpd?: number;
  tpm?: number;
  tpd?: number;
};

export type RosterEntry = {
  id: string;
  /** Supply provider id (Admin plane or User Vault plane; keys never shared). */
  provider: GodModeInferenceProvider | string;
  model: string;
  band: InferenceBand;
  /** USD per 1k input tokens (0 for free routes). */
  costPer1kIn: number;
  /** USD per 1k output tokens (0 for free routes). */
  costPer1kOut: number;
  caps: RosterCaps;
  capabilities: InferenceCapability[];
  /** Prefer for optional System‑2 LLM band raise (GODMODE_ROUTER_LLM_CLASSIFIER=1). */
  classifier?: boolean;
  enabled?: boolean;
  /**
   * Continuous capability score 0..1.
   * Catalog/hand seed blended with fresh workflow benches when present
   * (0.4 catalog + 0.6 bench mean; see bench-scores.ts).
   */
  capabilityScore?: number;
  tags?: RosterTag[];
  /**
   * Short Systems‑1 blurb for EmbeddingGemma rosterFit scoring.
   * Distilled from catalog (not full provider docs).
   */
  blurb?: string;
};

export type ClassifyInput = {
  userMessage: string;
  chatMode?: string | null;
  hasTools?: boolean;
  hasImages?: boolean;
  historyChars?: number;
  preference?: AutoPreference | string | null;
  /** Required when plane is user (Vault keys for model classifier). */
  userId?: string | null;
  /** Do not spend platform onboarding keys on User Inference · Auto. */
  plane?: "platform" | "user";
};

export type ClassifyResult = {
  band: InferenceBand;
  reason: string;
  source: "model" | "heuristic";
  complexityScore?: number;
};

export type AutoRouteRequest = {
  userMessage: string;
  chatMode?: string | null;
  hasTools?: boolean;
  hasImages?: boolean;
  historyChars?: number;
  /** Exclude roster ids already tried this turn. */
  excludeIds?: string[];
  /** Force a starting band (skip classify). */
  band?: InferenceBand;
  /** Friend-style preference pin. Default auto. */
  preference?: AutoPreference | string | null;
  /** Required for `plane: "user"` (Vault keys). */
  userId?: string | null;
  /**
   * `platform`: Admin/env GodMode Inference · Auto (onboarding only).
   * `user`: User Inference · Auto from the caller's Vault (never Admin keys).
   */
  plane?: "platform" | "user";
  /**
   * Bench prior scope. Specialized agents read their own scores; default
   * intelligence keeps the shared Intelligence Auto prior.
   */
  agentId?: string | null;
  /** Restrict the roster to zero-cost entries (visitor welcome tours). */
  freeOnly?: boolean;
};

export type AutoRouteResult = {
  rosterId: string;
  /** Mirrors RosterEntry: typed supply ids plus catalog/string providers. */
  provider: GodModeInferenceProvider | string;
  modelId: string;
  transport: string;
  baseUrl: string;
  apiKeyRef: string;
  /** True for User Inference · Auto routes (no GodMode grant burn). */
  userVaultSupply?: boolean;
  /** Which supply plane produced this route. */
  plane?: "platform" | "user";
  band: InferenceBand;
  classify: ClassifyResult;
  costPer1kIn: number;
  costPer1kOut: number;
  complexityScore: number;
  enableThinking: boolean;
  maxTokens: number;
  toolPolicy: ToolPolicy;
  /** Systems‑1 tool pack (finer than toolPolicy). */
  toolSet: ToolSet;
  confidence: number;
  source: DecisionSource;
  reasons: string[];
  /** Ranked failover roster ids (up to 3). */
  failover: string[];
};

export type SystemOneAxisScore = {
  choice: string;
  confidence: number;
  scores?: Array<{ key: string; score: number }>;
};

export type RouteDecisionLog = {
  at: string;
  band: InferenceBand;
  classifySource: ClassifyResult["source"];
  classifyReason: string;
  chosenRosterId: string | null;
  chosenModel: string | null;
  chosenProvider: string | null;
  attempts: string[];
  error?: string;
  complexityScore?: number;
  enableThinking?: boolean;
  maxTokens?: number;
  toolPolicy?: ToolPolicy;
  toolSet?: ToolSet;
  confidence?: number;
  source?: DecisionSource;
  reasons?: string[];
  failover?: string[];
  /** Systems‑1 EmbeddingGemma axis snapshots (when scored). */
  systemOne?: {
    band?: SystemOneAxisScore;
    thinking?: SystemOneAxisScore;
    toolPolicy?: SystemOneAxisScore;
    toolSet?: SystemOneAxisScore;
    rosterFitTop?: Array<{ id: string; score: number }>;
  };
};
