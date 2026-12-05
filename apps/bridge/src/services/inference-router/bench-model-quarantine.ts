/**
 * Durable provider/model failures from dogfood/health benches.
 * Quarantine drops models from the free bench pool (and helpers) until a
 * later ok outcome clears them. Transient outages do not quarantine.
 */

import { getCloudDb, getPlatformMeta, setPlatformMeta } from "../../core-db.js";
import type { InferenceSupplyPlane } from "./roster.js";

const META_PLATFORM = "godmode_inference.model_quarantine_v1_json";
const META_USER_PREFIX = "godmode_inference.user_model_quarantine_v1_json:";

export type ProviderErrorClass = "durable" | "transient" | "unknown";

export type ModelQuarantineEntry = {
  provider: string;
  model: string;
  reason: string;
  at: string;
  hits: number;
  lastError: string;
};

export type ModelQuarantineScope = {
  plane?: InferenceSupplyPlane;
  userId?: string | null;
};

type QuarantineState = {
  updatedAt: string;
  entries: ModelQuarantineEntry[];
};

/**
 * Permanent / policy / retired model failures.
 * Checked before transient so "unavailable to new users" wins over bare "unavailable".
 */
const DURABLE_PROVIDER_ERROR_RE =
  /unavailable to new users|not (?:be )?available to (?:new )?users|410\b|\bgone\b|\beol\b|end[\s-]?of[\s-]?life|model has been (?:deprecated|retired|removed)|(?:deprecated|retired|removed)(?:\s+model)?|no longer (?:available|supported|offered)|does not exist|model[_ ]?not[_ ]?found|invalid[_ ]?model|unknown model|not found for (?:the )?api|is not supported(?: for| by)|has been disabled|not enabled for (?:your|this)|publisher model .* unavailable|FreeUsageLimitError|free models work in opencode|free usage limit reached|ModelDeprecated|model .* has been deprecated/i;

/** Auth / quota / capacity / network: do not tombstone the model. */
const TRANSIENT_PROVIDER_ERROR_RE =
  /429\b|503\b|502\b|504\b|401\b|403\b|rate[\s_-]?limit|high demand|temporar(?:y|ily)|timeout|timed out|econnreset|econnrefused|socket hang|overloaded|capacity|try again|invalid credential|unauthorized|authentication|api[\s_-]?key|quota|resource.?exhausted|cloudflare|bad gateway|service unavailable(?! to new)/i;

function metaKey(scope?: ModelQuarantineScope): string | null {
  const plane = scope?.plane ?? "platform";
  if (plane === "platform") return META_PLATFORM;
  const id = scope?.userId?.trim();
  if (!id) return null;
  return `${META_USER_PREFIX}${id}`;
}

function emptyState(): QuarantineState {
  return { updatedAt: new Date(0).toISOString(), entries: [] };
}

function loadState(scope?: ModelQuarantineScope): QuarantineState {
  const key = metaKey(scope);
  if (!key) return emptyState();
  try {
    const raw = getPlatformMeta(getCloudDb(), key);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as QuarantineState;
    if (!parsed || !Array.isArray(parsed.entries)) return emptyState();
    return {
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : emptyState().updatedAt,
      entries: parsed.entries.filter(
        (e) =>
          e &&
          typeof e.provider === "string" &&
          typeof e.model === "string" &&
          e.provider.trim() &&
          e.model.trim()
      ),
    };
  } catch {
    return emptyState();
  }
}

function saveState(state: QuarantineState, scope?: ModelQuarantineScope): void {
  const key = metaKey(scope);
  if (!key) return;
  setPlatformMeta(getCloudDb(), key, JSON.stringify(state));
}

export function modelQuarantineKey(provider: string, model: string): string {
  return `${String(provider ?? "").trim()}::${String(model ?? "").trim()}`;
}

/** Classify provider/transport error text for quarantine policy. */
export function classifyProviderError(
  error: string | null | undefined
): ProviderErrorClass {
  const text = String(error ?? "").trim();
  if (!text) return "unknown";
  if (DURABLE_PROVIDER_ERROR_RE.test(text)) return "durable";
  if (TRANSIENT_PROVIDER_ERROR_RE.test(text)) return "transient";
  // Bare 404 without durable phrasing: treat as durable model miss.
  if (/\b404\b/.test(text)) return "durable";
  return "unknown";
}

export function listModelQuarantine(
  scope?: ModelQuarantineScope
): ModelQuarantineEntry[] {
  return [...loadState(scope).entries].sort((a, b) =>
    b.at.localeCompare(a.at)
  );
}

export function isModelQuarantined(
  provider: string,
  model: string,
  scope?: ModelQuarantineScope
): boolean {
  const k = modelQuarantineKey(provider, model);
  return loadState(scope).entries.some(
    (e) => modelQuarantineKey(e.provider, e.model) === k
  );
}

export function listQuarantinedModelKeys(
  scope?: ModelQuarantineScope
): Set<string> {
  return new Set(
    loadState(scope).entries.map((e) =>
      modelQuarantineKey(e.provider, e.model)
    )
  );
}

/**
 * Record a durable provider error. Transient/unknown do nothing.
 * Returns the entry when quarantined (new or updated hits).
 */
export function noteDurableProviderError(
  opts: {
    provider: string;
    model: string;
    error: string;
    at?: string;
  },
  scope?: ModelQuarantineScope
): ModelQuarantineEntry | null {
  const provider = String(opts.provider ?? "").trim();
  const model = String(opts.model ?? "").trim();
  const error = String(opts.error ?? "").trim();
  if (!provider || !model || !error) return null;
  if (classifyProviderError(error) !== "durable") return null;

  const at = opts.at ?? new Date().toISOString();
  const state = loadState(scope);
  const k = modelQuarantineKey(provider, model);
  const prev = state.entries.find(
    (e) => modelQuarantineKey(e.provider, e.model) === k
  );
  const entry: ModelQuarantineEntry = {
    provider,
    model,
    reason: "durable_provider_error",
    at,
    hits: (prev?.hits ?? 0) + 1,
    lastError: error.slice(0, 400),
  };
  const nextEntries = [
    entry,
    ...state.entries.filter(
      (e) => modelQuarantineKey(e.provider, e.model) !== k
    ),
  ].slice(0, 500);
  saveState({ updatedAt: at, entries: nextEntries }, scope);
  console.warn(
    `[bench] quarantine ${provider}/${model} hits=${entry.hits}: ${entry.lastError.slice(0, 160)}`
  );
  return entry;
}

/** Clear quarantine after a successful bench outcome for the same model. */
export function clearModelQuarantine(
  provider: string,
  model: string,
  scope?: ModelQuarantineScope
): boolean {
  const k = modelQuarantineKey(provider, model);
  const state = loadState(scope);
  const next = state.entries.filter(
    (e) => modelQuarantineKey(e.provider, e.model) !== k
  );
  if (next.length === state.entries.length) return false;
  saveState({ updatedAt: new Date().toISOString(), entries: next }, scope);
  return true;
}

/**
 * One-shot style hydrate: durable provider_error log rows that are not yet
 * quarantined. Skips models already on the list (no hit spam).
 */
export function hydrateModelQuarantineFromProviderErrors(
  events: Array<{
    provider: string;
    model: string;
    error?: string;
    cause?: string;
    at?: string;
  }>,
  scope?: ModelQuarantineScope
): number {
  let added = 0;
  for (const e of events) {
    const provider = String(e.provider ?? "").trim();
    const model = String(e.model ?? "").trim();
    if (!provider || !model) continue;
    if (isModelQuarantined(provider, model, scope)) continue;
    const error = String(e.error ?? e.cause ?? "").trim();
    if (!error) continue;
    const entry = noteDurableProviderError(
      { provider, model, error, at: e.at },
      scope
    );
    if (entry) added += 1;
  }
  return added;
}

export function resetModelQuarantineForTests(
  scope?: ModelQuarantineScope
): void {
  try {
    const db = getCloudDb();
    const key = metaKey(scope);
    if (key) {
      db.prepare(`DELETE FROM platform_meta WHERE key=?`).run(key);
      return;
    }
    if (scope?.plane === "user") {
      db.prepare(`DELETE FROM platform_meta WHERE key LIKE ?`).run(
        `${META_USER_PREFIX}%`
      );
      return;
    }
    db.prepare(`DELETE FROM platform_meta WHERE key=?`).run(META_PLATFORM);
  } catch {
    // ignore
  }
}
