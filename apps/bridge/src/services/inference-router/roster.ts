import { getCloudDb, getPlatformMeta, setPlatformMeta } from "../../core-db.js";
import { resolveGodModeInferenceSupplyKey } from "../godmode-inference-supply.js";
import { resolveUserVaultSupplyKey } from "../user-inference-supply.js";
import { applyBenchScoresToRoster } from "./bench-scores.js";
import type { InferenceBand, RosterEntry, RosterTag } from "./types.js";
import { INFERENCE_BANDS } from "./types.js";

/** Platform onboarding supply vs user Vault pool (never mixed). */
export type InferenceSupplyPlane = "platform" | "user";

const META_ROSTER = "godmode_inference.auto_roster_json";

const VALID_TAGS = new Set<string>([
  "fast",
  "smart",
  "coding",
  "chat",
  "local",
]);

/** Default FreeLLMAPI-shaped free/cheap roster (#816). Admin may override. */
export const DEFAULT_INFERENCE_ROSTER: RosterEntry[] = [
  {
    id: "or-free-router",
    provider: "openrouter",
    model: "openrouter/free",
    band: "trivial",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 20, rpd: 50 },
    capabilities: [],
    classifier: true,
    capabilityScore: 0.45,
    tags: ["fast"],
  },
  {
    id: "groq-llama-8b",
    provider: "groq",
    // Prefer a model still listed on current Groq free/dev keys.
    // llama-3.1-8b-instant 404s on many accounts (`model_not_found`).
    model: "openai/gpt-oss-20b",
    band: "trivial",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 30, rpd: 14400 },
    capabilities: ["tools"],
    capabilityScore: 0.55,
    tags: ["fast"],
  },
  {
    id: "gemma4-26b-trivial",
    provider: "google_ai",
    model: "gemma-4-26b-a4b-it",
    band: "trivial",
    costPer1kIn: 0,
    costPer1kOut: 0,
    // Free-tier style AQ: ~16k tokens/req, ~14k req/day (operator dogfood).
    caps: { rpm: 30, rpd: 14000, tpm: 16000 },
    capabilities: ["tools", "long_context"],
    classifier: true,
    capabilityScore: 0.7,
    tags: ["fast", "chat", "smart"],
  },
  {
    id: "gemma4-26b-chat",
    provider: "google_ai",
    model: "gemma-4-26b-a4b-it",
    band: "chat",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 30, rpd: 14000, tpm: 16000 },
    capabilities: ["tools", "long_context"],
    capabilityScore: 0.74,
    tags: ["chat", "fast", "smart"],
  },
  {
    id: "gemini-flash",
    provider: "google_ai",
    model: "gemini-3.8-flash",
    band: "chat",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 15, rpd: 1500 },
    capabilities: ["tools", "vision", "long_context"],
    capabilityScore: 0.62,
    tags: ["chat", "fast"],
  },
  {
    id: "zai-glm-flash",
    provider: "zai",
    model: "glm-5.3-flash",
    band: "chat",
    costPer1kIn: 0.05,
    costPer1kOut: 0.15,
    caps: { rpm: 60, rpd: 10000 },
    capabilities: ["tools", "vision", "long_context"],
    capabilityScore: 0.6,
    tags: ["chat"],
  },
  {
    id: "deepseek-flash",
    provider: "deepseek",
    model: "deepseek-v4-flash",
    band: "chat",
    costPer1kIn: 0.05,
    costPer1kOut: 0.15,
    caps: { rpm: 60, rpd: 10000 },
    capabilities: ["tools"],
    capabilityScore: 0.58,
    tags: ["chat", "fast"],
  },
  {
    id: "zai-glm-flash-tools",
    provider: "zai",
    model: "glm-5.3-flash",
    band: "tools",
    costPer1kIn: 0.05,
    costPer1kOut: 0.15,
    caps: { rpm: 60, rpd: 10000 },
    capabilities: ["tools", "vision", "long_context"],
    capabilityScore: 0.7,
    tags: ["coding"],
  },
  {
    id: "deepseek-flash-tools",
    provider: "deepseek",
    model: "deepseek-v4-flash",
    band: "tools",
    costPer1kIn: 0.05,
    costPer1kOut: 0.15,
    caps: { rpm: 60, rpd: 10000 },
    capabilities: ["tools"],
    capabilityScore: 0.68,
    tags: ["coding", "fast"],
  },
  {
    id: "gemma4-26b-tools",
    provider: "google_ai",
    model: "gemma-4-26b-a4b-it",
    band: "tools",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 30, rpd: 14000, tpm: 16000 },
    capabilities: ["tools", "long_context"],
    capabilityScore: 0.8,
    tags: ["coding", "fast", "smart"],
  },
  {
    id: "gemini-flash-tools",
    provider: "google_ai",
    model: "gemini-3.8-flash",
    band: "tools",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 15, rpd: 1500 },
    capabilities: ["tools", "vision", "long_context"],
    capabilityScore: 0.72,
    tags: ["coding", "fast"],
  },
  {
    id: "gemma4-31b-tools",
    provider: "google_ai",
    model: "gemma-4-31b-it",
    band: "tools",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 20, rpd: 14000, tpm: 16000 },
    capabilities: ["tools", "long_context"],
    capabilityScore: 0.82,
    tags: ["coding", "smart"],
  },
  {
    id: "or-free-tools",
    provider: "openrouter",
    model: "openrouter/free",
    band: "tools",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 20, rpd: 50 },
    capabilities: ["tools"],
    capabilityScore: 0.55,
    tags: ["fast"],
  },
  {
    id: "zai-glm-53",
    provider: "zai",
    model: "glm-5.3",
    band: "hard",
    costPer1kIn: 0.2,
    costPer1kOut: 0.6,
    caps: { rpm: 30, rpd: 2000 },
    capabilities: ["tools", "vision", "long_context"],
    capabilityScore: 0.82,
    tags: ["smart", "coding"],
  },
  {
    id: "gemma4-31b-hard",
    provider: "google_ai",
    model: "gemma-4-31b-it",
    band: "hard",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 20, rpd: 14000, tpm: 16000 },
    capabilities: ["tools", "long_context"],
    capabilityScore: 0.88,
    tags: ["smart", "coding"],
  },
  {
    id: "gemini-pro",
    provider: "google_ai",
    model: "gemini-2.5-pro",
    band: "hard",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 5, rpd: 100 },
    capabilities: ["tools", "vision", "long_context"],
    capabilityScore: 0.85,
    tags: ["smart"],
  },
  {
    id: "deepseek-chat",
    provider: "deepseek",
    model: "deepseek-chat",
    band: "hard",
    costPer1kIn: 0.14,
    costPer1kOut: 0.28,
    caps: { rpm: 60, rpd: 10000 },
    capabilities: ["tools", "long_context"],
    capabilityScore: 0.78,
    tags: ["smart", "coding"],
  },
  // OpenCode Console + Go (Zen retired; do not add Zen roster rows).
  {
    id: "opencode-console-pickle",
    provider: "opencode_console",
    model: "big-pickle",
    band: "trivial",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 30, rpd: 500 },
    capabilities: ["tools"],
    capabilityScore: 0.5,
    tags: ["fast", "chat"],
  },
  {
    id: "opencode-console-pickle-chat",
    provider: "opencode_console",
    model: "big-pickle",
    band: "chat",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 30, rpd: 500 },
    capabilities: ["tools"],
    capabilityScore: 0.55,
    tags: ["chat", "fast"],
  },
  {
    id: "opencode-go-flash",
    provider: "opencode_go",
    model: "glm-5.3-flash",
    band: "chat",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 30, rpd: 1000 },
    capabilities: ["tools"],
    capabilityScore: 0.6,
    tags: ["chat", "fast"],
  },
  {
    id: "opencode-go-tools",
    provider: "opencode_go",
    model: "glm-5.3-flash",
    band: "tools",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 30, rpd: 1000 },
    capabilities: ["tools"],
    capabilityScore: 0.65,
    tags: ["coding", "fast"],
  },
  {
    id: "cerebras-llama-8b",
    provider: "cerebras",
    model: "llama3.1-8b",
    band: "trivial",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 30, rpd: 14400 },
    capabilities: ["tools"],
    capabilityScore: 0.5,
    tags: ["fast"],
  },
  {
    id: "together-llama-70b",
    provider: "together",
    model: "meta-llama/Llama-3.3-70B-Instruct-Turbo",
    band: "tools",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 60, rpd: 1000 },
    capabilities: ["tools"],
    capabilityScore: 0.7,
    tags: ["coding", "smart"],
  },
  {
    id: "mistral-small",
    provider: "mistral",
    model: "mistral-small-latest",
    band: "chat",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 30, rpd: 1000 },
    capabilities: ["tools"],
    capabilityScore: 0.58,
    tags: ["chat", "fast"],
  },
  {
    id: "sambanova-llama-70b",
    provider: "sambanova",
    model: "Meta-Llama-3.3-70B-Instruct",
    band: "tools",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 30, rpd: 1000 },
    capabilities: ["tools"],
    capabilityScore: 0.68,
    tags: ["coding", "fast"],
  },
  // Attached local llama-server (LLAMA_EXTERNAL), e.g. z440 Gemma.
  // Injected into available roster even when Admin overrides omit these ids.
  {
    id: "local-gemma-trivial",
    provider: "local",
    // Model id is a harness hint (gemma-4 profile). llama-server with a single
    // loaded GGUF accepts this; weights path may differ on the host.
    model: "gemma-4",
    band: "trivial",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 120, rpd: 100000 },
    capabilities: ["tools", "long_context"],
    classifier: true,
    capabilityScore: 0.72,
    tags: ["local", "fast", "smart"],
  },
  {
    id: "local-gemma-chat",
    provider: "local",
    model: "gemma-4",
    band: "chat",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 120, rpd: 100000 },
    capabilities: ["tools", "long_context"],
    capabilityScore: 0.84,
    tags: ["local", "chat", "smart"],
  },
  {
    id: "local-gemma-tools",
    provider: "local",
    model: "gemma-4",
    band: "tools",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 120, rpd: 100000 },
    capabilities: ["tools", "long_context"],
    capabilityScore: 0.86,
    tags: ["local", "coding", "smart"],
  },
  {
    id: "local-gemma-hard",
    provider: "local",
    model: "gemma-4",
    band: "hard",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 120, rpd: 100000 },
    capabilities: ["tools", "long_context"],
    capabilityScore: 0.9,
    tags: ["local", "smart", "coding"],
  },
];

/** Local Auto rows always merged when LLAMA_EXTERNAL is on (Admin roster may omit). */
export const LOCAL_AUTO_ROSTER: RosterEntry[] = DEFAULT_INFERENCE_ROSTER.filter(
  (e) => e.provider === "local"
);

function mergeLocalAutoRoster(roster: RosterEntry[]): RosterEntry[] {
  if (LOCAL_AUTO_ROSTER.length === 0) return roster;
  const byId = new Map(roster.map((e) => [e.id, e]));
  for (const entry of LOCAL_AUTO_ROSTER) {
    if (!byId.has(entry.id)) {
      byId.set(entry.id, {
        ...entry,
        tags: entry.tags ? [...entry.tags] : undefined,
      });
    }
  }
  return [...byId.values()];
}

function isBand(v: unknown): v is InferenceBand {
  return typeof v === "string" && (INFERENCE_BANDS as string[]).includes(v);
}

function normalizeTags(raw: unknown): RosterTag[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const tags = raw.filter(
    (t): t is RosterTag => typeof t === "string" && VALID_TAGS.has(t)
  );
  return tags.length > 0 ? tags : undefined;
}

function normalizeEntry(raw: unknown): RosterEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === "string" ? o.id.trim() : "";
  const provider = typeof o.provider === "string" ? o.provider.trim() : "";
  const model = typeof o.model === "string" ? o.model.trim() : "";
  if (!id || !provider || !model || !isBand(o.band)) return null;
  const capsRaw =
    o.caps && typeof o.caps === "object"
      ? (o.caps as Record<string, unknown>)
      : {};
  const caps = {
    rpm: Number.isFinite(Number(capsRaw.rpm)) ? Number(capsRaw.rpm) : undefined,
    rpd: Number.isFinite(Number(capsRaw.rpd)) ? Number(capsRaw.rpd) : undefined,
    tpm: Number.isFinite(Number(capsRaw.tpm)) ? Number(capsRaw.tpm) : undefined,
    tpd: Number.isFinite(Number(capsRaw.tpd)) ? Number(capsRaw.tpd) : undefined,
  };
  const capabilities = Array.isArray(o.capabilities)
    ? (o.capabilities.filter(
        (c) => c === "tools" || c === "vision" || c === "long_context"
      ) as RosterEntry["capabilities"])
    : [];
  const capabilityScore = Number.isFinite(Number(o.capabilityScore))
    ? Math.min(1, Math.max(0, Number(o.capabilityScore)))
    : undefined;
  const tags = normalizeTags(o.tags);
  const blurb =
    typeof o.blurb === "string" && o.blurb.trim() ? o.blurb.trim() : undefined;
  return {
    id,
    provider: provider as RosterEntry["provider"],
    model,
    band: o.band,
    costPer1kIn: Number.isFinite(Number(o.costPer1kIn))
      ? Number(o.costPer1kIn)
      : 0,
    costPer1kOut: Number.isFinite(Number(o.costPer1kOut))
      ? Number(o.costPer1kOut)
      : 0,
    caps,
    capabilities,
    classifier: o.classifier === true,
    enabled: o.enabled !== false,
    capabilityScore,
    tags,
    blurb,
  };
}

/** Catalog/hand roster as stored (no bench blend). */
export function getStoredInferenceRoster(): RosterEntry[] {
  try {
    const raw = getPlatformMeta(getCloudDb(), META_ROSTER);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        const entries = parsed
          .map(normalizeEntry)
          .filter((e): e is RosterEntry => e != null);
        if (entries.length > 0) return entries;
      }
    }
  } catch {
    // fall through to defaults
  }
  return DEFAULT_INFERENCE_ROSTER.map((e) => ({
    ...e,
    tags: e.tags ? [...e.tags] : undefined,
  }));
}

/** Live roster for Auto/Admin: catalog scores blended with fresh benches. */
export function getInferenceRoster(): RosterEntry[] {
  return applyBenchScoresToRoster(getStoredInferenceRoster());
}

export function setInferenceRoster(entries: RosterEntry[]): RosterEntry[] {
  const normalized = entries
    .map(normalizeEntry)
    .filter((e): e is RosterEntry => e != null);
  const toStore = normalized.length > 0 ? normalized : DEFAULT_INFERENCE_ROSTER;
  setPlatformMeta(getCloudDb(), META_ROSTER, JSON.stringify(toStore));
  return toStore;
}

export function resetInferenceRoster(): RosterEntry[] {
  try {
    getCloudDb()
      .prepare(`DELETE FROM platform_meta WHERE key=?`)
      .run(META_ROSTER);
  } catch {
    // ignore
  }
  return DEFAULT_INFERENCE_ROSTER.map((e) => ({
    ...e,
    tags: e.tags ? [...e.tags] : undefined,
  }));
}

/**
 * Entries whose provider key is healthy for this plane.
 * `platform`: Admin/env/local only (onboarding GodMode Inference · Auto).
 * `user`: user Vault keys (+ local) only (User Inference · Auto). Never Admin.
 */
export function listAvailableRosterEntries(
  roster: RosterEntry[] = getInferenceRoster(),
  opts?: { userId?: string | null; plane?: InferenceSupplyPlane }
): RosterEntry[] {
  const userId = opts?.userId ?? null;
  const plane = opts?.plane ?? "platform";
  return mergeLocalAutoRoster(roster).filter((e) => {
    if (e.enabled === false) return false;
    if (plane === "user") {
      return resolveUserVaultSupplyKey(e.provider, userId) != null;
    }
    return resolveGodModeInferenceSupplyKey(e.provider) != null;
  });
}

/** Zero-cost roster rows with a healthy Admin/platform supply key. */
export function listAvailableFreeRosterEntries(
  roster: RosterEntry[] = getInferenceRoster(),
  opts?: { userId?: string | null; plane?: InferenceSupplyPlane }
): RosterEntry[] {
  return listAvailableRosterEntries(roster, opts).filter(
    (e) =>
      Number(e.costPer1kIn) === 0 && Number(e.costPer1kOut) === 0
  );
}

export function pickClassifierEntry(
  roster: RosterEntry[] = listAvailableRosterEntries()
): RosterEntry | null {
  const marked = roster.find((e) => e.classifier && e.band === "trivial");
  if (marked) return marked;
  const trivial = roster
    .filter((e) => e.band === "trivial")
    .sort(
      (a, b) =>
        a.costPer1kIn + a.costPer1kOut - (b.costPer1kIn + b.costPer1kOut)
    );
  return trivial[0] ?? null;
}
