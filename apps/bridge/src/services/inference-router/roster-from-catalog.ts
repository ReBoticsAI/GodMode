/**
 * Propose / apply Auto roster rows from Admin Probe + models.dev catalog.
 * Distills short Systems‑1 blurbs; does not embed full provider docs.
 */

import { listCatalogModelRows } from "../free-inference-providers/model-catalog-store.js";
import type { EnrichedModelRow } from "../free-inference-providers/models-dev-catalog.js";
import { getFreeProvider } from "../free-inference-providers/registry.js";
import { resolveGodModeInferenceSupplyKey } from "../godmode-inference-supply.js";
import {
  DEFAULT_INFERENCE_ROSTER,
  getInferenceRoster,
  getStoredInferenceRoster,
  setInferenceRoster,
} from "./roster.js";
import { invalidateRosterBlurbCache } from "./system-one.js";
import { isNonAgentModalityModel } from "./suite-fit.js";
import type {
  InferenceBand,
  InferenceCapability,
  RosterEntry,
  RosterTag,
} from "./types.js";

const DEFAULT_CAPS = { rpm: 30, rpd: 2000, tpm: 60_000 };

function slugModel(modelId: string): string {
  return modelId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

function capsFromRow(row: EnrichedModelRow): RosterEntry["caps"] {
  const rpm =
    row.rpmLimit != null && Number.isFinite(row.rpmLimit)
      ? Math.max(1, Math.floor(row.rpmLimit))
      : DEFAULT_CAPS.rpm;
  const tpm =
    row.tpmLimit != null && Number.isFinite(row.tpmLimit)
      ? Math.max(1, Math.floor(row.tpmLimit))
      : DEFAULT_CAPS.tpm;
  return { rpm, rpd: DEFAULT_CAPS.rpd, tpm };
}

function capabilitiesFromRow(row: EnrichedModelRow): InferenceCapability[] {
  const caps = new Set<InferenceCapability>();
  for (const c of row.capabilities ?? []) {
    if (c === "tools" || c === "vision" || c === "long_context") caps.add(c);
  }
  if (row.toolCall === true) caps.add("tools");
  if ((row.context ?? 0) >= 100_000) caps.add("long_context");
  const blob = `${row.modelId} ${row.label}`.toLowerCase();
  if (/vision|vl|image|multimodal/.test(blob)) caps.add("vision");
  return [...caps];
}

function costPer1k(perMillion: number | null): number {
  if (perMillion == null || !Number.isFinite(perMillion)) return 0;
  return perMillion / 1000;
}

function capabilityScoreFromRow(row: EnrichedModelRow): number {
  let s = 0.5;
  if (row.toolCall) s += 0.1;
  if (row.reasoning) s += 0.1;
  if ((row.context ?? 0) >= 100_000) s += 0.05;
  if (row.free === true) s += 0.05;
  if (row.free === false) s -= 0.05;
  return Math.min(1, Math.max(0.2, s));
}

function tagsFromRow(
  row: EnrichedModelRow,
  band: InferenceBand
): RosterTag[] {
  const tags = new Set<RosterTag>();
  if (row.free === true) tags.add("fast");
  if (band === "chat") tags.add("chat");
  if (band === "tools" || band === "hard") tags.add("coding");
  if (row.reasoning || band === "hard") tags.add("smart");
  return [...tags];
}

/** Distill catalog facts into a short EmbeddingGemma rosterFit blurb. */
export function distillRosterBlurb(row: EnrichedModelRow): string {
  const parts = [
    `${row.providerLabel} model ${row.modelId}.`,
    row.free === true ? "Free tier." : row.free === false ? "Paid." : "",
    row.context != null ? `Context ${row.context}.` : "",
    row.toolCall === true
      ? "Supports tools."
      : row.toolCall === false
        ? "No tools."
        : "",
    row.reasoning === true ? "Reasoning capable." : "",
    row.capabilities?.includes("vision") ? "Vision." : "",
    row.rpmLimit != null ? `About ${row.rpmLimit} RPM.` : "",
    row.tpmLimit != null ? `About ${row.tpmLimit} TPM.` : "",
  ];
  return parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

function bandsForRow(row: EnrichedModelRow): InferenceBand[] {
  // Image / embed / audio / specialty-only: keep in catalog Probe, not Auto seats.
  if (isNonAgentModalityModel(row.modelId, row.label)) {
    return [];
  }
  const bands: InferenceBand[] = ["chat"];
  const caps = capabilitiesFromRow(row);
  if (row.free === true) bands.unshift("trivial");
  if (caps.includes("tools")) bands.push("tools");
  if (row.reasoning === true || (row.context ?? 0) >= 200_000) {
    bands.push("hard");
  }
  return [...new Set(bands)];
}

function entryId(providerId: string, modelId: string, band: InferenceBand): string {
  return `cat-${providerId}-${slugModel(modelId)}-${band}`;
}

export function rosterEntryFromCatalogRow(
  row: EnrichedModelRow,
  band: InferenceBand
): RosterEntry {
  const caps = capabilitiesFromRow(row);
  return {
    id: entryId(row.providerId, row.modelId, band),
    provider: row.providerId,
    model: row.modelId,
    band,
    costPer1kIn: costPer1k(row.costInputPerMillion),
    costPer1kOut: costPer1k(row.costOutputPerMillion),
    caps: capsFromRow(row),
    capabilities: caps,
    enabled: true,
    capabilityScore: capabilityScoreFromRow(row),
    tags: tagsFromRow(row, band),
    blurb: distillRosterBlurb(row),
  };
}

export function proposeRosterFromCatalog(opts?: {
  /** Only free catalog rows (default true). */
  freeOnly?: boolean;
  /** Limit to providers with Admin supply connected (default true). */
  connectedOnly?: boolean;
}): RosterEntry[] {
  const freeOnly = opts?.freeOnly !== false;
  const connectedOnly = opts?.connectedOnly !== false;
  const rows = listCatalogModelRows({
    freeOnly: freeOnly ? true : undefined,
  });
  const out: RosterEntry[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (freeOnly && row.free !== true) continue;
    const def = getFreeProvider(row.providerId);
    if (!def || def.retired) continue;
    if (def.auth === "api_key" && connectedOnly) {
      if (resolveGodModeInferenceSupplyKey(row.providerId) == null) continue;
    }
    for (const band of bandsForRow(row)) {
      const entry = rosterEntryFromCatalogRow(row, band);
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      out.push(entry);
    }
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

export type RosterSyncResult = {
  proposed: number;
  added: number;
  updated: number;
  preserved: number;
  roster: RosterEntry[];
};

/**
 * Merge catalog proposals into the live roster.
 * Existing non-cat- ids (hand / default) are preserved unless replaceAll.
 * cat-* ids are upserted from catalog; Admin-edited caps on cat-* kept when
 * `preserveCustomCaps` (default true) and entry already exists.
 */
export function applyRosterFromCatalog(opts?: {
  freeOnly?: boolean;
  connectedOnly?: boolean;
  /** Replace entire roster with defaults+proposals (destructive). */
  replaceAll?: boolean;
  preserveCustomCaps?: boolean;
  dryRun?: boolean;
}): RosterSyncResult {
  const proposed = proposeRosterFromCatalog(opts);
  const current = opts?.replaceAll
    ? DEFAULT_INFERENCE_ROSTER.map((e) => ({
        ...e,
        tags: e.tags ? [...e.tags] : undefined,
      }))
    : getStoredInferenceRoster();
  const preserveCaps = opts?.preserveCustomCaps !== false;
  const byId = new Map(current.map((e) => [e.id, e]));
  let added = 0;
  let updated = 0;
  for (const p of proposed) {
    const prev = byId.get(p.id);
    if (!prev) {
      byId.set(p.id, p);
      added += 1;
      continue;
    }
    const next: RosterEntry = {
      ...p,
      caps: preserveCaps ? { ...p.caps, ...prev.caps } : p.caps,
      classifier: prev.classifier === true ? true : p.classifier,
      enabled: prev.enabled === false ? false : p.enabled,
      blurb: p.blurb || prev.blurb,
    };
    byId.set(p.id, next);
    updated += 1;
  }
  const roster = [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
  const preserved = roster.filter((e) => !e.id.startsWith("cat-")).length;
  if (!opts?.dryRun) {
    setInferenceRoster(roster);
    invalidateRosterBlurbCache();
  }
  return {
    proposed: proposed.length,
    added,
    updated,
    preserved,
    roster: opts?.dryRun ? roster : getInferenceRoster(),
  };
}
