/**
 * models.dev api.json client + free-provider id map.
 * Enrichment only: Probe GET /models remains availability truth.
 */

import { getCloudDb, getPlatformMeta, setPlatformMeta } from "../../core-db.js";
import { getFreeProvider } from "./registry.js";
import type { ProbedModel } from "./provider-probe.js";
import type { ProbeRateLimits } from "./provider-probe.js";

const META_CACHE = "models_dev_api_json_v1";
const META_FETCHED_AT = "models_dev_api_fetched_at_v1";
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const MODELS_DEV_URL = "https://models.dev/api.json";

/** Default GodMode provider id → models.dev provider key. */
export const MODELS_DEV_PROVIDER_MAP: Record<string, string> = {
  openrouter: "openrouter",
  groq: "groq",
  google_ai: "google",
  cerebras: "cerebras",
  sambanova: "sambanova",
  mistral: "mistral",
  nvidia_nim: "nvidia",
  cloudflare: "cloudflare-workers-ai",
  cohere: "cohere",
  huggingface: "huggingface",
  ollama_cloud: "ollama-cloud",
  together: "togetherai",
  fireworks: "fireworks-ai",
  deepseek: "deepseek",
  zai: "zai",
  dashscope: "alibaba-token-plan",
  opencode_console: "opencode",
  opencode_go: "opencode-go",
};

export type ModelsDevModel = {
  name?: string;
  tool_call?: boolean;
  reasoning?: boolean;
  structured_output?: boolean;
  open_weights?: boolean;
  release_date?: string;
  last_updated?: string;
  knowledge?: string;
  limit?: {
    context?: number;
    input?: number;
    output?: number;
  };
  cost?: {
    input?: number;
    output?: number;
    cache_read?: number;
    cache_write?: number;
    reasoning?: number;
  };
};

export type ModelsDevProvider = {
  name?: string;
  doc?: string;
  api?: string;
  models?: Record<string, ModelsDevModel>;
};

export type ModelsDevCatalog = Record<string, ModelsDevProvider>;

export type CatalogSource = "probe" | "models_dev" | "both";

export type EnrichedModelRow = {
  providerId: string;
  providerLabel: string;
  modelId: string;
  label: string;
  free: boolean | null;
  context: number | null;
  maxOutput: number | null;
  toolCall: boolean | null;
  reasoning: boolean | null;
  structuredOutput: boolean | null;
  openWeights: boolean | null;
  costInputPerMillion: number | null;
  costOutputPerMillion: number | null;
  releaseDate: string | null;
  docUrl: string | null;
  source: CatalogSource;
  capabilities: string[];
  rpmLimit: number | null;
  rpmRemaining: number | null;
  tpmLimit: number | null;
  tpmRemaining: number | null;
  probedAt: string;
  enrichedAt: string;
};

type CacheBlob = {
  fetchedAt: string;
  catalog: ModelsDevCatalog;
};

function readCache(): CacheBlob | null {
  try {
    const raw = getPlatformMeta(getCloudDb(), META_CACHE);
    const fetchedAt = getPlatformMeta(getCloudDb(), META_FETCHED_AT);
    if (!raw || !fetchedAt) return null;
    const catalog = JSON.parse(raw) as ModelsDevCatalog;
    if (!catalog || typeof catalog !== "object") return null;
    return { fetchedAt, catalog };
  } catch {
    return null;
  }
}

function writeCache(catalog: ModelsDevCatalog, fetchedAt: string): void {
  setPlatformMeta(getCloudDb(), META_CACHE, JSON.stringify(catalog));
  setPlatformMeta(getCloudDb(), META_FETCHED_AT, fetchedAt);
}

export function modelsDevIdForProvider(providerId: string): string | null {
  const def = getFreeProvider(providerId);
  if (def?.modelsDevId) return def.modelsDevId;
  return MODELS_DEV_PROVIDER_MAP[providerId] ?? null;
}

/** OpenCode spans Models + Go catalogs on models.dev. */
export function modelsDevIdsForProvider(providerId: string): string[] {
  if (providerId === "opencode_console" || providerId === "opencode") {
    return ["opencode", "opencode-go"];
  }
  const one = modelsDevIdForProvider(providerId);
  return one ? [one] : [];
}

export function isModelsDevCacheFresh(
  opts?: { ttlMs?: number; now?: number }
): boolean {
  const cache = readCache();
  if (!cache) return false;
  const ttl = opts?.ttlMs ?? DEFAULT_TTL_MS;
  const now = opts?.now ?? Date.now();
  const t = Date.parse(cache.fetchedAt);
  if (!Number.isFinite(t)) return false;
  return now - t < ttl;
}

export async function fetchModelsDevCatalog(opts?: {
  fetchImpl?: typeof fetch;
  force?: boolean;
  ttlMs?: number;
}): Promise<{ catalog: ModelsDevCatalog; fetchedAt: string; fromCache: boolean }> {
  if (!opts?.force && isModelsDevCacheFresh({ ttlMs: opts?.ttlMs })) {
    const cache = readCache()!;
    return { catalog: cache.catalog, fetchedAt: cache.fetchedAt, fromCache: true };
  }
  const fetchImpl = opts?.fetchImpl ?? fetch;
  const res = await fetchImpl(MODELS_DEV_URL, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    const cache = readCache();
    if (cache) {
      return {
        catalog: cache.catalog,
        fetchedAt: cache.fetchedAt,
        fromCache: true,
      };
    }
    throw new Error(`models.dev HTTP ${res.status}`);
  }
  const catalog = (await res.json()) as ModelsDevCatalog;
  const fetchedAt = new Date().toISOString();
  writeCache(catalog, fetchedAt);
  return { catalog, fetchedAt, fromCache: false };
}

export function getCachedModelsDevCatalog(): CacheBlob | null {
  return readCache();
}

/** Match probe model id against models.dev keys for a provider. */
export function findModelsDevModel(
  catalog: ModelsDevCatalog,
  providerId: string,
  modelId: string
): { key: string; model: ModelsDevModel; providerDoc: string | null } | null {
  const mdIds = modelsDevIdsForProvider(providerId);
  if (mdIds.length === 0) return null;
  const id = modelId.trim();
  const lower = id.toLowerCase();
  const bare = lower.includes("/") ? lower.slice(lower.lastIndexOf("/") + 1) : lower;

  for (const mdId of mdIds) {
    const provider = catalog[mdId];
    if (!provider?.models) continue;
    const models = provider.models;
    if (models[id]) {
      return {
        key: id,
        model: models[id]!,
        providerDoc: provider.doc ?? null,
      };
    }
    const exactCi = Object.keys(models).find((k) => k.toLowerCase() === lower);
    if (exactCi && models[exactCi]) {
      return {
        key: exactCi,
        model: models[exactCi]!,
        providerDoc: provider.doc ?? null,
      };
    }
    // Suffix / bare-name heuristics (openai/gpt-oss-20b ↔ gpt-oss-20b).
    for (const [key, model] of Object.entries(models)) {
      const k = key.toLowerCase();
      const kBare = k.includes("/") ? k.slice(k.lastIndexOf("/") + 1) : k;
      if (
        k === lower ||
        k.endsWith(`/${bare}`) ||
        kBare === bare ||
        lower.endsWith(`/${kBare}`)
      ) {
        return { key, model, providerDoc: provider.doc ?? null };
      }
    }
  }
  return null;
}

/**
 * Derive free/paid from models.dev list prices when Probe left free unknown.
 * $0 in + $0 out → free. Any positive price → paid.
 */
export function freeFromModelsDevCost(
  cost: ModelsDevModel["cost"] | null | undefined
): boolean | null {
  if (!cost || typeof cost !== "object") return null;
  const input = Number(cost.input);
  const output = Number(cost.output);
  if (!Number.isFinite(input) || !Number.isFinite(output)) return null;
  if (input === 0 && output === 0) return true;
  if (input > 0 || output > 0) return false;
  return null;
}

/**
 * Probe free signal wins when set. Otherwise models.dev $0 pricing fills in.
 * Free-tier seed catalogs (Groq-style) still apply earlier on the probe row.
 */
export function resolveCatalogFree(
  probeFree: boolean | null,
  cost: ModelsDevModel["cost"] | null | undefined
): boolean | null {
  if (probeFree === true || probeFree === false) return probeFree;
  return freeFromModelsDevCost(cost);
}

/**
 * Some providers (notably Z.AI) omit free Flash models from GET /models
 * even though docs / models.dev price them at $0 and chat accepts the id.
 * After a successful Probe, union in those $0 catalog rows so Free is visible.
 */
export function appendModelsDevFreeOnlyRows(opts: {
  providerId: string;
  providerLabel: string;
  existing: EnrichedModelRow[];
  catalog: ModelsDevCatalog | null;
  rateLimits: ProbeRateLimits;
  probedAt: string;
  docsUrl?: string | null;
}): EnrichedModelRow[] {
  if (!opts.catalog) return opts.existing;
  const mdIds = modelsDevIdsForProvider(opts.providerId);
  if (mdIds.length === 0) return opts.existing;

  const seen = new Set(
    opts.existing.map((r) => r.modelId.toLowerCase())
  );
  const enrichedAt = new Date().toISOString();
  const defDocs =
    opts.docsUrl ?? getFreeProvider(opts.providerId)?.docsUrl ?? null;
  const extras: EnrichedModelRow[] = [];

  for (const mdId of mdIds) {
    const provider = opts.catalog[mdId];
    if (!provider?.models) continue;
    for (const [modelId, md] of Object.entries(provider.models)) {
      if (seen.has(modelId.toLowerCase())) continue;
      if (freeFromModelsDevCost(md.cost) !== true) continue;
      if (/embed|whisper|tts|moderation|image|rerank|ocr/i.test(modelId)) {
        continue;
      }
      seen.add(modelId.toLowerCase());
      extras.push({
        providerId: opts.providerId,
        providerLabel: opts.providerLabel,
        modelId,
        label: md.name || modelId,
        free: true,
        context:
          typeof md.limit?.context === "number" ? md.limit.context : null,
        maxOutput:
          typeof md.limit?.output === "number" ? md.limit.output : null,
        toolCall:
          md.tool_call === true
            ? true
            : md.tool_call === false
              ? false
              : null,
        reasoning:
          md.reasoning === true
            ? true
            : md.reasoning === false
              ? false
              : null,
        structuredOutput:
          md.structured_output === true
            ? true
            : md.structured_output === false
              ? false
              : null,
        openWeights:
          md.open_weights === true
            ? true
            : md.open_weights === false
              ? false
              : null,
        costInputPerMillion:
          typeof md.cost?.input === "number" ? md.cost.input : 0,
        costOutputPerMillion:
          typeof md.cost?.output === "number" ? md.cost.output : 0,
        releaseDate: md.release_date ?? null,
        docUrl: provider.doc ?? defDocs,
        source: "models_dev",
        capabilities: [
          ...(md.tool_call ? ["tools"] : []),
          ...(md.reasoning ? ["reasoning"] : []),
          "chat",
        ],
        rpmLimit: opts.rateLimits.limitRequests ?? null,
        rpmRemaining: opts.rateLimits.remainingRequests ?? null,
        tpmLimit: opts.rateLimits.limitTokens ?? null,
        tpmRemaining: opts.rateLimits.remainingTokens ?? null,
        probedAt: opts.probedAt,
        enrichedAt,
      });
    }
  }

  if (extras.length === 0) return opts.existing;
  return [...opts.existing, ...extras].sort((a, b) =>
    a.modelId.localeCompare(b.modelId)
  );
}

export function enrichProbedModels(opts: {
  providerId: string;
  providerLabel: string;
  models: ProbedModel[];
  rateLimits: ProbeRateLimits;
  probedAt: string;
  catalog: ModelsDevCatalog | null;
  docsUrl?: string | null;
}): EnrichedModelRow[] {
  const enrichedAt = new Date().toISOString();
  const defDocs = opts.docsUrl ?? getFreeProvider(opts.providerId)?.docsUrl ?? null;
  return opts.models.map((m) => {
    const hit =
      opts.catalog != null
        ? findModelsDevModel(opts.catalog, opts.providerId, m.id)
        : null;
    const md = hit?.model;
    const hasMd = Boolean(md);
    const source: CatalogSource = hasMd ? "both" : "probe";
    const contextFromProbe =
      typeof m.contextLength === "number" && Number.isFinite(m.contextLength)
        ? m.contextLength
        : null;
    const contextFromMd =
      typeof md?.limit?.context === "number" ? md.limit.context : null;
    const caps = new Set(m.capabilities);
    if (md?.tool_call) caps.add("tools");
    if (md?.reasoning) caps.add("reasoning");
    const costInput =
      typeof md?.cost?.input === "number" ? md.cost.input : null;
    const costOutput =
      typeof md?.cost?.output === "number" ? md.cost.output : null;
    return {
      providerId: opts.providerId,
      providerLabel: opts.providerLabel,
      modelId: m.id,
      label: m.label || md?.name || m.id,
      free: resolveCatalogFree(m.free, md?.cost),
      context: contextFromProbe ?? contextFromMd,
      maxOutput:
        typeof md?.limit?.output === "number" ? md.limit.output : null,
      toolCall:
        md?.tool_call === true
          ? true
          : md?.tool_call === false
            ? false
            : caps.has("tools")
              ? true
              : null,
      reasoning:
        md?.reasoning === true
          ? true
          : md?.reasoning === false
            ? false
            : null,
      structuredOutput:
        md?.structured_output === true
          ? true
          : md?.structured_output === false
            ? false
            : null,
      openWeights:
        md?.open_weights === true
          ? true
          : md?.open_weights === false
            ? false
            : null,
      costInputPerMillion: costInput,
      costOutputPerMillion: costOutput,
      releaseDate: md?.release_date ?? null,
      docUrl: hit?.providerDoc ?? defDocs,
      source,
      capabilities: [...caps],
      rpmLimit: opts.rateLimits.limitRequests ?? null,
      rpmRemaining: opts.rateLimits.remainingRequests ?? null,
      tpmLimit: opts.rateLimits.limitTokens ?? null,
      tpmRemaining: opts.rateLimits.remainingTokens ?? null,
      probedAt: opts.probedAt,
      enrichedAt,
    };
  });
}
