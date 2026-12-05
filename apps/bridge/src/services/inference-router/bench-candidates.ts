/**
 * Free Benchmark candidate pool from Inference catalog + keyed supply.
 * One row per (provider, model). Selection is optional subset for dogfood runs.
 * Suite-fit filters drop non-chat modalities and require tools for tool suites.
 */

import { getCloudDb, getPlatformMeta, setPlatformMeta } from "../../core-db.js";
import { resolveGodModeInferenceSupplyKey } from "../godmode-inference-supply.js";
import { resolveUserVaultSupplyKey } from "../user-inference-supply.js";
import { proposeRosterFromCatalog } from "./roster-from-catalog.js";
import {
  listAvailableFreeRosterEntries,
  getInferenceRoster,
  type InferenceSupplyPlane,
} from "./roster.js";
import { listBenchEvents } from "./bench-events.js";
import {
  hydrateModelQuarantineFromProviderErrors,
  listQuarantinedModelKeys,
} from "./bench-model-quarantine.js";
import { filterEntriesForBenchSuite } from "./suite-fit.js";
import type { RosterEntry, ToolSet } from "./types.js";

/** Apply durable provider_error rows from the rolling log into quarantine. */
function hydrateQuarantineFromLog(
  plane: InferenceSupplyPlane,
  userId?: string | null
): void {
  hydrateModelQuarantineFromProviderErrors(
    listBenchEvents({
      kind: "provider_error",
      limit: 200,
      plane,
      userId,
    }),
    { plane, userId }
  );
}

const META_PLATFORM = "godmode_inference.bench_free_selection_v1_json";
const META_USER_PREFIX = "godmode_inference.user_bench_free_selection_v1_json:";

const BAND_PREF: Record<string, number> = {
  tools: 0,
  chat: 1,
  hard: 2,
  trivial: 3,
};

export type BenchSelectionState = {
  updatedAt: string;
  /** Empty / missing = all free catalog candidates. */
  rosterIds: string[];
};

function selectionKey(
  plane: InferenceSupplyPlane,
  userId?: string | null
): string | null {
  if (plane === "platform") return META_PLATFORM;
  const id = userId?.trim();
  if (!id) return null;
  return `${META_USER_PREFIX}${id}`;
}

function emptySelection(): BenchSelectionState {
  return { updatedAt: new Date(0).toISOString(), rosterIds: [] };
}

export function loadBenchFreeSelection(opts: {
  plane: InferenceSupplyPlane;
  userId?: string | null;
}): BenchSelectionState {
  const key = selectionKey(opts.plane, opts.userId);
  if (!key) return emptySelection();
  try {
    const raw = getPlatformMeta(getCloudDb(), key);
    if (!raw) return emptySelection();
    const parsed = JSON.parse(raw) as BenchSelectionState;
    if (!parsed || !Array.isArray(parsed.rosterIds)) return emptySelection();
    return {
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : emptySelection().updatedAt,
      rosterIds: parsed.rosterIds.map(String).filter(Boolean),
    };
  } catch {
    return emptySelection();
  }
}

export function saveBenchFreeSelection(
  rosterIds: string[],
  opts: { plane: InferenceSupplyPlane; userId?: string | null }
): BenchSelectionState {
  const key = selectionKey(opts.plane, opts.userId);
  if (!key) throw new Error("user bench selection requires userId");
  const state: BenchSelectionState = {
    updatedAt: new Date().toISOString(),
    rosterIds: [...new Set(rosterIds.map(String).filter(Boolean))],
  };
  setPlatformMeta(getCloudDb(), key, JSON.stringify(state));
  return state;
}

function providerKeyed(
  provider: string,
  plane: InferenceSupplyPlane,
  userId?: string | null
): boolean {
  if (plane === "user") {
    return resolveUserVaultSupplyKey(provider, userId) != null;
  }
  return resolveGodModeInferenceSupplyKey(provider) != null;
}

function modelKey(e: RosterEntry): string {
  return `${e.provider}::${e.model}`;
}

/** Prefer tools/chat band when collapsing multi-band catalog proposals. */
function preferEntry(a: RosterEntry, b: RosterEntry): RosterEntry {
  const pa = BAND_PREF[a.band] ?? 9;
  const pb = BAND_PREF[b.band] ?? 9;
  if (pa !== pb) return pa < pb ? a : b;
  return (b.capabilityScore ?? 0) > (a.capabilityScore ?? 0) ? b : a;
}

export type BenchCandidateListOpts = {
  plane?: InferenceSupplyPlane;
  userId?: string | null;
  /** When set, filter to models that can attempt this suite. */
  toolSet?: ToolSet | null;
  /**
   * When true, keep durable-quarantined models (accept probe re-checks them).
   * Default false for dogfood free baseline.
   */
  includeQuarantined?: boolean;
};

/**
 * Free, keyed catalog models (one row per provider+model), plus free Auto
 * roster seats not already represented. Suite-fit when toolSet is provided
 * (always drops non-agent modalities; tool suites require tools).
 */
export function listFreeCatalogBenchCandidates(
  opts?: BenchCandidateListOpts
): RosterEntry[] {
  const plane = opts?.plane ?? "platform";
  const userId = opts?.userId ?? null;

  const proposed = proposeRosterFromCatalog({
    freeOnly: true,
    // Filter keys ourselves so User plane can use Vault.
    connectedOnly: false,
  }).filter((e) => {
    // OpenCode free-tier used to work from other clients (UA-gated). They
    // tightened it: free models are reserved for the official OpenCode app
    // now (FreeUsageLimitError / FreeTierError even with a valid Console
    // key and an opencode/* User-Agent). Keep them out of free dogfood so
    // the pool is not dominated by client-policy noise. Go / paid Models
    // credits still work for third-party agents.
    if (e.provider === "opencode_console" || e.provider === "opencode_go") {
      return false;
    }
    return providerKeyed(e.provider, plane, userId);
  });

  const byModel = new Map<string, RosterEntry>();
  for (const e of proposed) {
    if (Number(e.costPer1kIn) !== 0 || Number(e.costPer1kOut) !== 0) continue;
    const k = modelKey(e);
    const prev = byModel.get(k);
    byModel.set(k, prev ? preferEntry(prev, e) : e);
  }

  // Include free Auto roster seats (e.g. local) missing from catalog.
  const rosterFree = listAvailableFreeRosterEntries(getInferenceRoster(), {
    plane,
    userId,
  });
  const rosterPreferKeys = new Set<string>();
  for (const e of rosterFree) {
    const k = modelKey(e);
    rosterPreferKeys.add(k);
    // Prefer tools/chat band when roster ships multi-band seats (e.g. local-gemma-*).
    const prev = byModel.get(k);
    byModel.set(k, prev ? preferEntry(prev, e) : e);
  }

  const pool = [...byModel.values()];
  // Always apply suite-fit: omit toolSet ⇒ chat-safe (non-agent dropped only).
  // Tool suites: Auto roster + healthy providers before catalog score sprawl.
  const fit = filterEntriesForBenchSuite(pool, opts?.toolSet ?? null, {
    prefer: (e) => rosterPreferKeys.has(modelKey(e)),
  });
  if (opts?.includeQuarantined) return fit;
  // Durable provider errors (EOL, "new users", permanent 404) stay out of
  // free baseline until a later ok bench clears quarantine.
  hydrateQuarantineFromLog(plane, userId);
  const quarantined = listQuarantinedModelKeys({ plane, userId });
  if (quarantined.size === 0) return fit;
  return fit.filter((e) => !quarantined.has(modelKey(e)));
}

/** Resolve a bench pin id from live roster or free catalog candidates. */
export function resolveBenchCandidateEntry(
  rosterId: string,
  opts?: BenchCandidateListOpts
): RosterEntry | null {
  const id = String(rosterId ?? "").trim();
  if (!id) return null;
  const live = getInferenceRoster().find((e) => e.id === id);
  if (live) {
    return (
      filterEntriesForBenchSuite([live], opts?.toolSet ?? null)[0] ?? null
    );
  }
  return (
    listFreeCatalogBenchCandidates(opts).find((e) => e.id === id) ?? null
  );
}

/**
 * Candidates for a dogfood run: saved selection if non-empty and still
 * suite-fit, otherwise the suite-fit free catalog pool.
 */
export function listSelectedFreeBenchCandidates(
  opts?: BenchCandidateListOpts & { rosterIds?: string[] }
): RosterEntry[] {
  const plane = opts?.plane ?? "platform";
  const userId = opts?.userId ?? null;
  const toolSet = opts?.toolSet ?? null;
  const pool = listFreeCatalogBenchCandidates({ plane, userId, toolSet });
  const byId = new Map(pool.map((e) => [e.id, e]));

  if (opts?.rosterIds && opts.rosterIds.length > 0) {
    return opts.rosterIds
      .map(
        (id) =>
          byId.get(id) ??
          resolveBenchCandidateEntry(id, { plane, userId, toolSet })
      )
      .filter((e): e is RosterEntry => e != null);
  }

  const saved = loadBenchFreeSelection({ plane, userId });
  if (saved.rosterIds.length === 0) return pool;
  const selected = saved.rosterIds
    .map((id) => byId.get(id))
    .filter((e): e is RosterEntry => e != null);
  return selected.length > 0 ? selected : pool;
}

export function listBenchProvidersFromCandidates(
  candidates: RosterEntry[]
): Array<{ provider: string; count: number; models: RosterEntry[] }> {
  const by = new Map<string, RosterEntry[]>();
  for (const e of candidates) {
    const list = by.get(e.provider) ?? [];
    list.push(e);
    by.set(e.provider, list);
  }
  return [...by.entries()]
    .map(([provider, models]) => ({
      provider,
      count: models.length,
      models: models.sort((a, b) => a.model.localeCompare(b.model)),
    }))
    .sort((a, b) => a.provider.localeCompare(b.provider));
}
