/**
 * Platform-wide GodMode Inference supply (Admin → GodMode Inference).
 *
 * Encrypted in Cloud.sqlite `platform_meta` (same pattern as Stripe billing).
 * These keys power managed GodMode Inference chat only (Intelligence + active
 * grant). They are not personal BYOK and must not appear as Platform Vault
 * secrets or resolve for other agents.
 *
 * Chat resolution: personal Vault BYOK first. Supply only via
 * resolveGodModeInferenceSupplyForManagedChat (see godmode-inference-grants).
 * Auto (`godmode/auto`) resolves per turn via inference-router.
 */

import { config } from "../config.js";
import { getCloudDb, getPlatformMeta, setPlatformMeta } from "../core-db.js";
import { encryptSecret, decryptSecret } from "./holdings/crypto-box.js";
import {
  getFreeProvider,
  listBagAdminProviders,
  listActiveFreeProviders,
} from "./free-inference-providers/index.js";

const META_DEEPSEEK = "godmode_inference.deepseek_api_key_enc";
const META_ZAI = "godmode_inference.zai_api_key_enc";
const META_ZAI_CODING = "godmode_inference.zai_coding_api_key_enc";
const META_DASHSCOPE = "godmode_inference.dashscope_api_key_enc";
const META_OPENROUTER = "godmode_inference.openrouter_api_key_enc";
const META_GROQ = "godmode_inference.groq_api_key_enc";
const META_GOOGLE_AI = "godmode_inference.google_ai_api_key_enc";
/** Encrypted JSON bag for registry providers without typed Admin meta keys. */
const META_FREE_BAG = "godmode_inference.free_provider_keys_enc";

/** Keep in sync with *-platform.ts secret ids (avoid circular imports). */
const DEEPSEEK_SECRET_ID = "deepseek-api-key";
const ZAI_SECRET_ID = "zai-api-key";
const ZAI_CODING_SECRET_ID = "zai-coding-api-key";
const DASHSCOPE_SECRET_ID = "dashscope-api-key";
const OPENROUTER_SECRET_ID = "openrouter-api-key";
const GROQ_SECRET_ID = "groq-api-key";
const GOOGLE_AI_SECRET_ID = "google-ai-api-key";
/** Synthetic secret for LLAMA_EXTERNAL / attached llama-server (no vault key). */
export const LOCAL_LLM_SECRET_ID = "local-llm";
/** Placeholder bearer accepted by openai-compatible local servers that ignore auth. */
const LOCAL_LLM_API_KEY = "local";

/** Catalog / agent selection for GodMode Inference Auto (#816). */
export const GODMODE_AUTO_SECRET_ID = "godmode-auto";
export const GODMODE_AUTO_MODEL_ID = "godmode/auto";
export const GODMODE_AUTO_TRANSPORT = "godmode_auto";

/** Typed legacy Admin providers (platform_meta per-key). */
export type GodModeInferenceTypedProvider =
  | "deepseek"
  | "zai"
  | "zai_coding"
  | "dashscope"
  | "openrouter"
  | "groq"
  | "google_ai";

/**
 * Auto / supply provider id. Includes registry Wave A bag providers.
 * User Vault and Admin never share plaintext keys across planes.
 */
export type GodModeInferenceProvider =
  | GodModeInferenceTypedProvider
  | "local"
  | "opencode_console"
  | "opencode_go"
  | "cerebras"
  | "sambanova"
  | "mistral"
  | "nvidia_nim"
  | "cloudflare"
  | "cohere"
  | "huggingface"
  | "ollama_cloud"
  | "together"
  | "fireworks";

const TYPED_CLOUD: GodModeInferenceTypedProvider[] = [
  "deepseek",
  "zai",
  "zai_coding",
  "dashscope",
  "openrouter",
  "groq",
  "google_ai",
];

const BAG_CLOUD: Exclude<GodModeInferenceProvider, "local" | GodModeInferenceTypedProvider>[] =
  [
    "opencode_console",
    "opencode_go",
    "cerebras",
    "sambanova",
    "mistral",
    "nvidia_nim",
    "cloudflare",
    "cohere",
    "huggingface",
    "ollama_cloud",
    "together",
    "fireworks",
  ];

/** Cloud Admin / env supply only (excludes attached local llama). */
export const GODMODE_INFERENCE_CLOUD_PROVIDERS: Exclude<
  GodModeInferenceProvider,
  "local"
>[] = [...TYPED_CLOUD, ...BAG_CLOUD];

export const GODMODE_INFERENCE_PROVIDERS: GodModeInferenceProvider[] = [
  ...GODMODE_INFERENCE_CLOUD_PROVIDERS,
  "local",
];

const BAG_SET = new Set<string>(BAG_CLOUD);

/**
 * True when Bridge attaches to an external llama-server (e.g. z440 Gemma)
 * and local Auto supply is not explicitly disabled.
 * Reads `LLAMA_EXTERNAL` from env (same source as `config.ai.external`) so
 * unit tests can flip readiness without reloading config.
 */
export function isLocalAutoSupplyReady(): boolean {
  if (
    process.env.GODMODE_INFERENCE_DISABLE_LOCAL === "1" ||
    process.env.GODMODE_INFERENCE_DISABLE_LOCAL === "true"
  ) {
    return false;
  }
  return (
    process.env.LLAMA_EXTERNAL === "true" || config.ai.external === true
  );
}

export interface GodModeInferenceProviderStatus {
  connected: boolean;
  source: "platform" | "env" | "none";
  masked?: string;
}

export interface GodModeInferenceSupplyStatus {
  configured: boolean;
  deepseek: GodModeInferenceProviderStatus;
  zai: GodModeInferenceProviderStatus;
  zaiCoding: GodModeInferenceProviderStatus;
  dashscope: GodModeInferenceProviderStatus;
  openrouter: GodModeInferenceProviderStatus;
  groq: GodModeInferenceProviderStatus;
  googleAi: GodModeInferenceProviderStatus;
  /** Registry bag providers (not typed legacy meta). */
  bag: Record<string, GodModeInferenceProviderStatus>;
  /** Attached local llama readiness (no API key). */
  local: GodModeInferenceProviderStatus & { ready: boolean };
}

function maskKey(value: string): string {
  return value.length > 8 ? `${value.slice(0, 4)}…${value.slice(-4)}` : "****";
}

/** Cloudflare Account IDs are 32-char hex (dash.cloudflare.com → Workers AI → Use REST API). */
const CLOUDFLARE_ACCOUNT_ID_RE = /^[a-f0-9]{32}$/i;

/**
 * Admin/Vault credential for Workers AI.
 * Prefer `accountId:apiToken` (or `accountId|apiToken`) in one field.
 * Token-only works when `CLOUDFLARE_ACCOUNT_ID` is set in env.
 */
export function parseCloudflareWorkersAiCredential(
  raw: string | null | undefined
): { accountId: string | null; apiToken: string | null } {
  const s = String(raw ?? "").trim();
  if (!s) return { accountId: null, apiToken: null };
  const sep = s.match(/^([a-f0-9]{32})\s*[:|]\s*(.+)$/i);
  if (sep) {
    return { accountId: sep[1].toLowerCase(), apiToken: sep[2].trim() || null };
  }
  return { accountId: null, apiToken: s };
}

/** Account id from credential bag/env or CLOUDFLARE_ACCOUNT_ID. */
export function resolveCloudflareWorkersAiAccountId(): string | null {
  const fromEnv = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (fromEnv && CLOUDFLARE_ACCOUNT_ID_RE.test(fromEnv)) {
    return fromEnv.toLowerCase();
  }
  const raw =
    getBagSupplyKey("cloudflare") || envFallbackForProvider("cloudflare");
  const parsed = parseCloudflareWorkersAiCredential(raw);
  return parsed.accountId;
}

function resolveCloudflareWorkersAiApiToken(): string | null {
  const raw =
    getBagSupplyKey("cloudflare") || envFallbackForProvider("cloudflare");
  const parsed = parseCloudflareWorkersAiCredential(raw);
  if (parsed.apiToken) return parsed.apiToken;
  return (
    process.env.CLOUDFLARE_API_TOKEN?.trim() ||
    process.env.CLOUDFLARE_API_KEY?.trim() ||
    null
  );
}

function readEncryptedMeta(key: string): string | null {
  try {
    const enc = getPlatformMeta(getCloudDb(), key);
    if (!enc) return null;
    try {
      const plain = decryptSecret(enc).trim();
      return plain || null;
    } catch {
      return null;
    }
  } catch {
    // Cloud DB may be unavailable in unit tests or early boot.
    return null;
  }
}

function writeEncryptedMeta(key: string, value: string | undefined): void {
  if (value === undefined) return;
  const core = getCloudDb();
  const trimmed = value.trim();
  if (trimmed) {
    setPlatformMeta(core, key, encryptSecret(trimmed));
  } else {
    core.prepare(`DELETE FROM platform_meta WHERE key=?`).run(key);
  }
}

type FreeProviderKeyBag = Record<string, string>;

function readFreeProviderBag(): FreeProviderKeyBag {
  const enc = readEncryptedMeta(META_FREE_BAG);
  if (!enc) return {};
  try {
    const parsed = JSON.parse(enc) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const out: FreeProviderKeyBag = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "string" && v.trim()) out[k] = v.trim();
    }
    return out;
  } catch {
    return {};
  }
}

function writeFreeProviderBag(bag: FreeProviderKeyBag): void {
  const keys = Object.keys(bag);
  if (keys.length === 0) {
    writeEncryptedMeta(META_FREE_BAG, "");
    return;
  }
  writeEncryptedMeta(META_FREE_BAG, JSON.stringify(bag));
}

function getBagSupplyKey(providerId: string): string | null {
  const bag = readFreeProviderBag();
  const v = bag[providerId]?.trim();
  if (v) return v;
  // OpenCode Go retired into Console: dual-read either bag slot.
  if (providerId === "opencode_console") {
    return bag.opencode_go?.trim() || null;
  }
  if (providerId === "opencode_go") {
    return bag.opencode_console?.trim() || null;
  }
  return null;
}

function envFallbackForProvider(providerId: string): string | null {
  const def = getFreeProvider(providerId);
  if (!def?.envKeys?.length) return null;
  for (const envName of def.envKeys) {
    const v = process.env[envName]?.trim();
    if (v) return v;
  }
  return null;
}

function providerStatus(
  platformValue: string | null,
  envValue: string | null
): GodModeInferenceProviderStatus {
  if (platformValue) {
    return {
      connected: true,
      source: "platform",
      masked: maskKey(platformValue),
    };
  }
  if (envValue) {
    return { connected: true, source: "env", masked: maskKey(envValue) };
  }
  return { connected: false, source: "none" };
}

/** Decrypt platform_meta only (no env). Used after personal vault miss. */
export function getPlatformSupplyDeepSeekKey(): string | null {
  return readEncryptedMeta(META_DEEPSEEK);
}

export function getPlatformSupplyZaiKey(): string | null {
  return readEncryptedMeta(META_ZAI);
}

export function getPlatformSupplyZaiCodingKey(): string | null {
  return readEncryptedMeta(META_ZAI_CODING);
}

export function getPlatformSupplyDashScopeKey(): string | null {
  return readEncryptedMeta(META_DASHSCOPE);
}

export function getPlatformSupplyOpenRouterKey(): string | null {
  return readEncryptedMeta(META_OPENROUTER);
}

export function getPlatformSupplyGroqKey(): string | null {
  return readEncryptedMeta(META_GROQ);
}

export function getPlatformSupplyGoogleAiKey(): string | null {
  return readEncryptedMeta(META_GOOGLE_AI);
}

/**
 * Platform supply or ops env for GodMode Inference (not personal vault).
 * Prefer platform_meta, then process env dual-write.
 */
export function resolveGodModeInferenceSupplyKey(
  provider: GodModeInferenceProvider | string
): string | null {
  switch (provider) {
    case "deepseek":
      return (
        getPlatformSupplyDeepSeekKey() ||
        process.env.DEEPSEEK_API_KEY?.trim() ||
        null
      );
    case "zai":
      return (
        getPlatformSupplyZaiKey() || process.env.ZAI_API_KEY?.trim() || null
      );
    case "zai_coding":
      return (
        getPlatformSupplyZaiCodingKey() ||
        process.env.ZAI_CODING_API_KEY?.trim() ||
        null
      );
    case "dashscope":
      return (
        getPlatformSupplyDashScopeKey() ||
        process.env.DASHSCOPE_API_KEY?.trim() ||
        process.env.QWEN_API_KEY?.trim() ||
        null
      );
    case "openrouter":
      return (
        getPlatformSupplyOpenRouterKey() ||
        process.env.OPENROUTER_API_KEY?.trim() ||
        process.env.TRIAL_PLATFORM_API_KEY?.trim() ||
        null
      );
    case "groq":
      return (
        getPlatformSupplyGroqKey() || process.env.GROQ_API_KEY?.trim() || null
      );
    case "google_ai":
      return (
        getPlatformSupplyGoogleAiKey() ||
        process.env.GOOGLE_AI_API_KEY?.trim() ||
        process.env.GEMINI_API_KEY?.trim() ||
        null
      );
    case "local":
      return isLocalAutoSupplyReady() ? LOCAL_LLM_API_KEY : null;
    case "opencode_console":
      return (
        getBagSupplyKey("opencode_console") ||
        envFallbackForProvider("opencode_console") ||
        null
      );
    case "opencode_go":
      // Retired slot: same Console key as OpenCode.
      return (
        getBagSupplyKey("opencode_go") ||
        getBagSupplyKey("opencode_console") ||
        envFallbackForProvider("opencode_console") ||
        envFallbackForProvider("opencode_go") ||
        null
      );
    case "cloudflare":
      // Bearer is the API token only; account id lives in the base URL.
      return resolveCloudflareWorkersAiApiToken();
    default: {
      const def = getFreeProvider(provider);
      if (def && def.auth === "api_key" && !def.typedAdmin && !def.retired) {
        return getBagSupplyKey(provider) || envFallbackForProvider(provider);
      }
      if (BAG_SET.has(provider)) {
        return getBagSupplyKey(provider) || envFallbackForProvider(provider);
      }
      return null;
    }
  }
}

export function isGodModeInferenceSupplyReady(): boolean {
  if (
    process.env.GODMODE_INFERENCE_DISABLE_SUPPLY === "1" ||
    process.env.GODMODE_INFERENCE_DISABLE_SUPPLY === "true"
  ) {
    return false;
  }
  if (isLocalAutoSupplyReady()) return true;
  return GODMODE_INFERENCE_CLOUD_PROVIDERS.some(
    (p) => resolveGodModeInferenceSupplyKey(p) != null
  );
}

/**
 * Admin-persisted supply only (platform_meta). Used for onboarding llmReady so
 * local GGUF wizard is not skipped by leftover process env keys.
 */
export function hasAdminGodModeInferenceSupply(): boolean {
  if (
    getPlatformSupplyDeepSeekKey() ||
    getPlatformSupplyZaiKey() ||
    getPlatformSupplyZaiCodingKey() ||
    getPlatformSupplyDashScopeKey() ||
    getPlatformSupplyOpenRouterKey() ||
    getPlatformSupplyGroqKey() ||
    getPlatformSupplyGoogleAiKey()
  ) {
    return true;
  }
  const bag = readFreeProviderBag();
  return Object.keys(bag).length > 0;
}

function bagProviderStatuses(): Record<string, GodModeInferenceProviderStatus> {
  const out: Record<string, GodModeInferenceProviderStatus> = {};
  for (const def of listBagAdminProviders()) {
    if (def.id === "cloudflare") {
      const raw =
        getBagSupplyKey("cloudflare") || envFallbackForProvider("cloudflare");
      const parsed = parseCloudflareWorkersAiCredential(raw);
      const token =
        parsed.apiToken ||
        process.env.CLOUDFLARE_API_TOKEN?.trim() ||
        process.env.CLOUDFLARE_API_KEY?.trim() ||
        null;
      const accountId = resolveCloudflareWorkersAiAccountId();
      if (token) {
        const masked = accountId
          ? `${accountId.slice(0, 4)}…:${maskKey(token)}`
          : maskKey(token);
        out[def.id] = {
          connected: true,
          source: getBagSupplyKey("cloudflare") ? "platform" : "env",
          masked,
        };
      } else {
        out[def.id] = { connected: false, source: "none" };
      }
      continue;
    }
    out[def.id] = providerStatus(
      getBagSupplyKey(def.id),
      envFallbackForProvider(def.id)
    );
  }
  return out;
}

export function getGodModeInferenceSupplyStatus(): GodModeInferenceSupplyStatus {
  const deepseek = providerStatus(
    getPlatformSupplyDeepSeekKey(),
    process.env.DEEPSEEK_API_KEY?.trim() || null
  );
  const zai = providerStatus(
    getPlatformSupplyZaiKey(),
    process.env.ZAI_API_KEY?.trim() || null
  );
  const zaiCoding = providerStatus(
    getPlatformSupplyZaiCodingKey(),
    process.env.ZAI_CODING_API_KEY?.trim() || null
  );
  const dashscope = providerStatus(
    getPlatformSupplyDashScopeKey(),
    process.env.DASHSCOPE_API_KEY?.trim() ||
      process.env.QWEN_API_KEY?.trim() ||
      null
  );
  const openrouter = providerStatus(
    getPlatformSupplyOpenRouterKey(),
    process.env.OPENROUTER_API_KEY?.trim() ||
      process.env.TRIAL_PLATFORM_API_KEY?.trim() ||
      null
  );
  const groq = providerStatus(
    getPlatformSupplyGroqKey(),
    process.env.GROQ_API_KEY?.trim() || null
  );
  const googleAi = providerStatus(
    getPlatformSupplyGoogleAiKey(),
    process.env.GOOGLE_AI_API_KEY?.trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      null
  );
  const bag = bagProviderStatuses();
  const bagConnected = Object.values(bag).some((s) => s.connected);
  const localReady = isLocalAutoSupplyReady();
  const local: GodModeInferenceSupplyStatus["local"] = localReady
    ? { connected: true, source: "env", ready: true, masked: "local" }
    : { connected: false, source: "none", ready: false };
  return {
    configured:
      deepseek.connected ||
      zai.connected ||
      zaiCoding.connected ||
      dashscope.connected ||
      openrouter.connected ||
      groq.connected ||
      googleAi.connected ||
      bagConnected ||
      localReady,
    deepseek,
    zai,
    zaiCoding,
    dashscope,
    openrouter,
    groq,
    googleAi,
    bag,
    local,
  };
}

export function setGodModeInferenceSupplyKeys(opts: {
  deepseekApiKey?: string;
  zaiApiKey?: string;
  zaiCodingApiKey?: string;
  dashscopeApiKey?: string;
  openrouterApiKey?: string;
  groqApiKey?: string;
  googleAiApiKey?: string;
  /** Registry bag keys (opencode_console, cerebras, …). Empty string clears. */
  freeProviderKeys?: Record<string, string | undefined>;
}): GodModeInferenceSupplyStatus {
  writeEncryptedMeta(META_DEEPSEEK, opts.deepseekApiKey);
  writeEncryptedMeta(META_ZAI, opts.zaiApiKey);
  writeEncryptedMeta(META_ZAI_CODING, opts.zaiCodingApiKey);
  writeEncryptedMeta(META_DASHSCOPE, opts.dashscopeApiKey);
  writeEncryptedMeta(META_OPENROUTER, opts.openrouterApiKey);
  writeEncryptedMeta(META_GROQ, opts.groqApiKey);
  writeEncryptedMeta(META_GOOGLE_AI, opts.googleAiApiKey);
  if (opts.freeProviderKeys) {
    const bag = readFreeProviderBag();
    const allowed = new Set(listBagAdminProviders().map((p) => p.id));
    for (const [rawId, value] of Object.entries(opts.freeProviderKeys)) {
      if (value === undefined) continue;
      // Collapse retired OpenCode Go writes onto the single OpenCode slot.
      const id = rawId === "opencode_go" ? "opencode_console" : rawId;
      if (!allowed.has(id) && !BAG_SET.has(id) && id !== "opencode_console") {
        continue;
      }
      const trimmed = value.trim();
      if (trimmed) {
        bag[id] = trimmed;
        if (id === "opencode_console") delete bag.opencode_go;
      } else {
        delete bag[id];
        if (id === "opencode_console") delete bag.opencode_go;
      }
    }
    writeFreeProviderBag(bag);
  }
  return getGodModeInferenceSupplyStatus();
}

/** Fixed secret ids that may fall back to platform supply at chat time. */
export function isGodModeInferenceSupplySecretId(id: string): boolean {
  const base = id.includes("__agent__") ? id.split("__agent__")[0]! : id;
  if (
    base === GODMODE_AUTO_SECRET_ID ||
    base === LOCAL_LLM_SECRET_ID ||
    base === DEEPSEEK_SECRET_ID ||
    base === ZAI_SECRET_ID ||
    base === ZAI_CODING_SECRET_ID ||
    base === DASHSCOPE_SECRET_ID ||
    base === OPENROUTER_SECRET_ID ||
    base === GROQ_SECRET_ID ||
    base === GOOGLE_AI_SECRET_ID
  ) {
    return true;
  }
  return listActiveFreeProviders().some(
    (p) => p.auth === "api_key" && p.vaultBaseId === base
  );
}

export function isGodModeAutoSecretId(id: string): boolean {
  const base = id.includes("__agent__") ? id.split("__agent__")[0]! : id;
  return base === GODMODE_AUTO_SECRET_ID;
}

export function isGodModeAutoModelId(model: string | null | undefined): boolean {
  const m = (model ?? "").trim().toLowerCase();
  return m === GODMODE_AUTO_MODEL_ID || m === "auto" || m === "godmode-auto";
}

export function resolveGodModeInferenceSupplyBySecretId(
  secretId: string
): string | null {
  const base = secretId.includes("__agent__")
    ? secretId.split("__agent__")[0]!
    : secretId;
  if (base === GODMODE_AUTO_SECRET_ID) {
    // Auto resolves a concrete upstream key per turn via inference-router.
    return null;
  }
  if (base === LOCAL_LLM_SECRET_ID) {
    return resolveGodModeInferenceSupplyKey("local");
  }
  if (base === DEEPSEEK_SECRET_ID) {
    return resolveGodModeInferenceSupplyKey("deepseek");
  }
  if (base === ZAI_SECRET_ID) {
    return resolveGodModeInferenceSupplyKey("zai");
  }
  if (base === ZAI_CODING_SECRET_ID) {
    return resolveGodModeInferenceSupplyKey("zai_coding");
  }
  if (base === DASHSCOPE_SECRET_ID) {
    return resolveGodModeInferenceSupplyKey("dashscope");
  }
  if (base === OPENROUTER_SECRET_ID) {
    return resolveGodModeInferenceSupplyKey("openrouter");
  }
  if (base === GROQ_SECRET_ID) {
    return resolveGodModeInferenceSupplyKey("groq");
  }
  if (base === GOOGLE_AI_SECRET_ID) {
    return resolveGodModeInferenceSupplyKey("google_ai");
  }
  const fromRegistry = listActiveFreeProviders().find(
    (p) => p.vaultBaseId === base
  );
  if (fromRegistry && fromRegistry.id !== "local") {
    return resolveGodModeInferenceSupplyKey(
      fromRegistry.id as GodModeInferenceProvider
    );
  }
  return null;
}

export function supplySecretIdForProvider(
  provider: GodModeInferenceProvider | string
): string {
  switch (provider) {
    case "deepseek":
      return DEEPSEEK_SECRET_ID;
    case "zai":
      return ZAI_SECRET_ID;
    case "zai_coding":
      return ZAI_CODING_SECRET_ID;
    case "dashscope":
      return DASHSCOPE_SECRET_ID;
    case "openrouter":
      return OPENROUTER_SECRET_ID;
    case "groq":
      return GROQ_SECRET_ID;
    case "google_ai":
      return GOOGLE_AI_SECRET_ID;
    case "local":
      return LOCAL_LLM_SECRET_ID;
    default: {
      const def = getFreeProvider(provider);
      return def?.vaultBaseId ?? provider;
    }
  }
}

export function supplyBaseUrlForProvider(
  provider: GodModeInferenceProvider | string
): string {
  switch (provider) {
    case "deepseek":
      return "https://api.deepseek.com/v1";
    case "zai":
      return "https://api.z.ai/api/paas/v4";
    case "zai_coding":
      return "https://api.z.ai/api/coding/paas/v4";
    case "dashscope":
      return (
        process.env.DASHSCOPE_API_BASE_URL?.trim() ||
        "https://dashscope-intl.aliyuncs.com/compatible-mode/v1"
      );
    case "openrouter":
      return "https://openrouter.ai/api/v1";
    case "groq":
      return "https://api.groq.com/openai/v1";
    case "google_ai":
      return "https://generativelanguage.googleapis.com/v1beta/openai";
    case "local":
      return `http://${config.ai.serverHost}:${config.ai.serverPort}/v1`;
    case "cloudflare": {
      const accountId = resolveCloudflareWorkersAiAccountId();
      if (!accountId) {
        return "https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1";
      }
      return `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1`;
    }
    default: {
      const def = getFreeProvider(provider);
      if (def?.baseUrl) return def.baseUrl;
      return "https://openrouter.ai/api/v1";
    }
  }
}

export type GodModeInferenceApplyTarget = {
  provider: GodModeInferenceProvider | "auto";
  modelId: string;
  transport: string;
  baseUrl: string;
  apiKeyRef: string;
};

/**
 * Default managed selection for signup / ensure: GodMode Inference Auto when
 * any supply key is present. Concrete upstream is chosen per turn.
 */
export function pickGodModeInferenceSupplyTarget(): GodModeInferenceApplyTarget | null {
  if (!isGodModeInferenceSupplyReady()) return null;
  return {
    provider: "auto",
    modelId: GODMODE_AUTO_MODEL_ID,
    transport: GODMODE_AUTO_TRANSPORT,
    baseUrl: supplyBaseUrlForProvider("openrouter"),
    apiKeyRef: GODMODE_AUTO_SECRET_ID,
  };
}

/** Legacy static pin (tests / ops). Prefer Auto via pickGodModeInferenceSupplyTarget. */
export function pickStaticGodModeInferenceSupplyTarget(): GodModeInferenceApplyTarget | null {
  if (resolveGodModeInferenceSupplyKey("zai")) {
    return {
      provider: "zai",
      modelId: "glm-5.3-flash",
      transport: "zai",
      baseUrl: supplyBaseUrlForProvider("zai"),
      apiKeyRef: ZAI_SECRET_ID,
    };
  }
  if (resolveGodModeInferenceSupplyKey("deepseek")) {
    return {
      provider: "deepseek",
      modelId: "deepseek-v4-flash",
      transport: "deepseek",
      baseUrl: supplyBaseUrlForProvider("deepseek"),
      apiKeyRef: DEEPSEEK_SECRET_ID,
    };
  }
  if (resolveGodModeInferenceSupplyKey("openrouter")) {
    return {
      provider: "openrouter",
      modelId: "openrouter/free",
      transport: "openrouter",
      baseUrl: supplyBaseUrlForProvider("openrouter"),
      apiKeyRef: OPENROUTER_SECRET_ID,
    };
  }
  if (resolveGodModeInferenceSupplyKey("groq")) {
    return {
      provider: "groq",
      modelId: "openai/gpt-oss-20b",
      transport: "groq",
      baseUrl: supplyBaseUrlForProvider("groq"),
      apiKeyRef: GROQ_SECRET_ID,
    };
  }
  if (resolveGodModeInferenceSupplyKey("google_ai")) {
    return {
      provider: "google_ai",
      modelId: "gemma-4-26b-a4b-it",
      transport: "google_ai",
      baseUrl: supplyBaseUrlForProvider("google_ai"),
      apiKeyRef: GOOGLE_AI_SECRET_ID,
    };
  }
  if (resolveGodModeInferenceSupplyKey("zai_coding")) {
    return {
      provider: "zai_coding",
      modelId: "glm-5.1",
      transport: "zai_coding",
      baseUrl: supplyBaseUrlForProvider("zai_coding"),
      apiKeyRef: ZAI_CODING_SECRET_ID,
    };
  }
  if (resolveGodModeInferenceSupplyKey("dashscope")) {
    return {
      provider: "dashscope",
      modelId: "qwen-plus",
      transport: "dashscope",
      baseUrl: supplyBaseUrlForProvider("dashscope"),
      apiKeyRef: DASHSCOPE_SECRET_ID,
    };
  }
  return null;
}
