/**
 * Shared FreeLLMAPI-style provider catalog for GodMode Inference (Admin)
 * and User Inference (Vault). One catalog, two key stores. Never pool keys.
 */

export type FreeProviderWave = "A" | "B";

export type FreeProviderAuthMode = "api_key" | "none" | "local";

export type FreeModelsStrategy =
  | { kind: "static"; models: Array<{ id: string; label: string }> }
  | { kind: "openrouter_free" }
  | { kind: "catalog_endpoint"; path: string }
  | { kind: "none" };

export type FreeProviderDef = {
  id: string;
  label: string;
  /** Signup / keys console URL. */
  signupUrl: string;
  /** Official limits / pricing / models doc (distinct from signup). */
  docsUrl?: string;
  /** models.dev provider key override when auto-map is wrong. */
  modelsDevId?: string;
  /** OpenAI-compatible base URL (may be empty for local). */
  baseUrl: string;
  auth: FreeProviderAuthMode;
  /** Platform Vault secret base id (user plane). */
  vaultBaseId: string;
  /** Platform Vault secret name (user plane). */
  vaultSecretName: string;
  /** Env fallback for Admin plane (optional). */
  envKeys?: string[];
  /** Typed Admin meta key already exists (legacy seven cloud providers). */
  typedAdmin?: boolean;
  /** Include in Free Inference Vault slots (User Auto free pool). */
  freeSlot: boolean;
  /** Include in Paid / Supported User Auto slots. */
  paidSlot?: boolean;
  /** Wave for UI seeding. */
  wave: FreeProviderWave;
  freeModels: FreeModelsStrategy;
  /** Short note for Admin / Vault cards. */
  note?: string;
  /** Retired from new Admin/User Auto surfaces (e.g. OpenCode Zen). */
  retired?: boolean;
};
