/**
 * Persist Admin Inference model catalog snapshots (probe + models.dev enrich).
 */

import { getCloudDb } from "../../core-db.js";
import { getFreeProvider } from "./registry.js";
import {
  appendModelsDevFreeOnlyRows,
  enrichProbedModels,
  fetchModelsDevCatalog,
  getCachedModelsDevCatalog,
  type EnrichedModelRow,
} from "./models-dev-catalog.js";
import type { ProviderProbeResult } from "./provider-probe.js";
import {
  probeConnectedAdminProviders,
  probeProvider,
} from "./provider-probe.js";

function ensureTables(): void {
  getCloudDb().exec(`
    CREATE TABLE IF NOT EXISTS godmode_inference_provider_probe (
      provider_id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      ok INTEGER NOT NULL,
      latency_ms INTEGER,
      error TEXT,
      base_url TEXT,
      models_url TEXT,
      rate_limits_json TEXT NOT NULL DEFAULT '{}',
      probed_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS godmode_inference_model_rows (
      provider_id TEXT NOT NULL,
      model_id TEXT NOT NULL,
      free INTEGER,
      payload_json TEXT NOT NULL,
      probed_at TEXT NOT NULL,
      enriched_at TEXT NOT NULL,
      PRIMARY KEY (provider_id, model_id)
    );
    CREATE INDEX IF NOT EXISTS idx_gm_inf_model_rows_free
      ON godmode_inference_model_rows(free);
  `);
}

function freeToInt(free: boolean | null): number | null {
  if (free === true) return 1;
  if (free === false) return 0;
  return null;
}

function intToFree(v: number | null | undefined): boolean | null {
  if (v === 1) return true;
  if (v === 0) return false;
  return null;
}

export function persistProviderProbeSnapshot(
  probe: ProviderProbeResult,
  rows: EnrichedModelRow[]
): void {
  ensureTables();
  const db = getCloudDb();
  db.prepare(
    `INSERT INTO godmode_inference_provider_probe (
       provider_id, label, ok, latency_ms, error, base_url, models_url,
       rate_limits_json, probed_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(provider_id) DO UPDATE SET
       label=excluded.label,
       ok=excluded.ok,
       latency_ms=excluded.latency_ms,
       error=excluded.error,
       base_url=excluded.base_url,
       models_url=excluded.models_url,
       rate_limits_json=excluded.rate_limits_json,
       probed_at=excluded.probed_at`
  ).run(
    probe.providerId,
    probe.label,
    probe.ok ? 1 : 0,
    probe.latencyMs,
    probe.error ?? null,
    probe.baseUrl,
    probe.modelsUrl,
    JSON.stringify(probe.rateLimits ?? { raw: {} }),
    probe.probedAt
  );

  if (!probe.ok) return;

  const del = db.prepare(
    `DELETE FROM godmode_inference_model_rows WHERE provider_id=?`
  );
  del.run(probe.providerId);

  const ins = db.prepare(
    `INSERT INTO godmode_inference_model_rows (
       provider_id, model_id, free, payload_json, probed_at, enriched_at
     ) VALUES (?, ?, ?, ?, ?, ?)`
  );
  for (const row of rows) {
    ins.run(
      row.providerId,
      row.modelId,
      freeToInt(row.free),
      JSON.stringify(row),
      row.probedAt,
      row.enrichedAt
    );
  }
}

export async function enrichAndPersistProbe(
  probe: ProviderProbeResult,
  opts?: { catalog?: import("./models-dev-catalog.js").ModelsDevCatalog | null }
): Promise<EnrichedModelRow[]> {
  if (!probe.ok) {
    persistProviderProbeSnapshot(probe, []);
    return [];
  }
  let catalog = opts?.catalog ?? getCachedModelsDevCatalog()?.catalog ?? null;
  if (!catalog) {
    try {
      const fetched = await fetchModelsDevCatalog();
      catalog = fetched.catalog;
    } catch {
      catalog = null;
    }
  }
  const def = getFreeProvider(probe.providerId);
  const docsUrl = def?.docsUrl ?? probe.docsUrl ?? null;
  const probedRows = enrichProbedModels({
    providerId: probe.providerId,
    providerLabel: probe.label,
    models: probe.models,
    rateLimits: probe.rateLimits,
    probedAt: probe.probedAt,
    catalog,
    docsUrl,
  });
  const rows = appendModelsDevFreeOnlyRows({
    providerId: probe.providerId,
    providerLabel: probe.label,
    existing: probedRows,
    catalog,
    rateLimits: probe.rateLimits,
    probedAt: probe.probedAt,
    docsUrl,
  });
  persistProviderProbeSnapshot(probe, rows);
  return rows;
}

export function listCatalogModelRows(opts?: {
  providerId?: string;
  freeOnly?: boolean;
}): EnrichedModelRow[] {
  ensureTables();
  const providerId = opts?.providerId?.trim() || "";
  const freeOnly = opts?.freeOnly === true;
  let sql = `SELECT payload_json, free FROM godmode_inference_model_rows`;
  const params: unknown[] = [];
  const where: string[] = [];
  if (providerId) {
    where.push(`provider_id=?`);
    params.push(providerId);
  }
  if (freeOnly) {
    where.push(`free=1`);
  }
  if (where.length) sql += ` WHERE ${where.join(" AND ")}`;
  sql += ` ORDER BY provider_id ASC, model_id ASC`;
  const raw = getCloudDb().prepare(sql).all(...params) as Array<{
    payload_json: string;
    free: number | null;
  }>;
  const out: EnrichedModelRow[] = [];
  for (const row of raw) {
    try {
      const parsed = JSON.parse(row.payload_json) as EnrichedModelRow;
      if (parsed && typeof parsed.modelId === "string") {
        if (parsed.free === undefined) parsed.free = intToFree(row.free);
        const def = getFreeProvider(parsed.providerId);
        if (def?.label) parsed.providerLabel = def.label;
        out.push(parsed);
      }
    } catch {
      /* skip corrupt */
    }
  }
  return out;
}

export function listCatalogProviderProbes(): Array<{
  providerId: string;
  label: string;
  ok: boolean;
  latencyMs: number | null;
  error: string | null;
  probedAt: string;
  rateLimits: unknown;
}> {
  ensureTables();
  const rows = getCloudDb()
    .prepare(
      `SELECT provider_id, label, ok, latency_ms, error, probed_at, rate_limits_json
       FROM godmode_inference_provider_probe
       ORDER BY provider_id ASC`
    )
    .all() as Array<{
    provider_id: string;
    label: string;
    ok: number;
    latency_ms: number | null;
    error: string | null;
    probed_at: string;
    rate_limits_json: string;
  }>;
  return rows.map((r) => {
    const def = getFreeProvider(r.provider_id);
    return {
      providerId: r.provider_id,
      label: def?.label ?? r.label,
      ok: r.ok === 1,
      latencyMs: r.latency_ms,
      error: r.error,
      probedAt: r.probed_at,
      rateLimits: (() => {
        try {
          return JSON.parse(r.rate_limits_json);
        } catch {
          return { raw: {} };
        }
      })(),
    };
  });
}

/**
 * Refresh models.dev cache and re-enrich last successful probe snapshots.
 * When probe=true, also re-probe connected Admin providers first.
 */
export async function syncInferenceModelCatalog(opts?: {
  probe?: boolean;
  forceModelsDev?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<{
  modelsDev: { fetchedAt: string; fromCache: boolean };
  probes: ProviderProbeResult[];
  rows: EnrichedModelRow[];
}> {
  ensureTables();
  const modelsDev = await fetchModelsDevCatalog({
    force: opts?.forceModelsDev !== false,
    fetchImpl: opts?.fetchImpl,
  });

  let probes: ProviderProbeResult[] = [];
  if (opts?.probe) {
    probes = await probeConnectedAdminProviders({ fetchImpl: opts.fetchImpl });
  } else {
    // Re-enrich from last successful probe payloads stored as model rows'
    // provider probe metadata: we only have rate limits + need model list.
    // Rebuild from existing rows' payloads is enough for catalog refresh;
    // for full re-enrich we need original probe models. Store them via
    // re-reading model rows grouped by provider is lossy for non-free.
    // So: if not probing, load last probe ok providers and re-probe those
    // that have a snapshot? Plan says: re-enrich last probe snapshots
    // without calling providers unless probe=1.
    // We keep last model ids in godmode_inference_model_rows; re-enrich
    // those payloads' core fields from models.dev while preserving free/probedAt.
    const existing = listCatalogModelRows();
    const byProvider = new Map<string, EnrichedModelRow[]>();
    for (const row of existing) {
      const list = byProvider.get(row.providerId) ?? [];
      list.push(row);
      byProvider.set(row.providerId, list);
    }
    const allRows: EnrichedModelRow[] = [];
    for (const [providerId, prev] of byProvider) {
      const def = getFreeProvider(providerId);
      const probeMeta = listCatalogProviderProbes().find(
        (p) => p.providerId === providerId
      );
      const rateLimits = (probeMeta?.rateLimits ?? {
        raw: {},
      }) as import("./provider-probe.js").ProbeRateLimits;
      const probedAt = probeMeta?.probedAt ?? prev[0]?.probedAt ?? new Date().toISOString();
      const asProbed = prev.map((r) => ({
        id: r.modelId,
        label: r.label,
        contextLength: r.context ?? undefined,
        capabilities: r.capabilities,
        free: r.free,
      }));
      const enriched = appendModelsDevFreeOnlyRows({
        providerId,
        providerLabel: def?.label ?? providerId,
        existing: enrichProbedModels({
          providerId,
          providerLabel: def?.label ?? providerId,
          models: asProbed,
          rateLimits,
          probedAt,
          catalog: modelsDev.catalog,
          docsUrl: def?.docsUrl ?? null,
        }),
        catalog: modelsDev.catalog,
        rateLimits,
        probedAt,
        docsUrl: def?.docsUrl ?? null,
      });
      const fauxProbe: ProviderProbeResult = {
        providerId,
        label: def?.label ?? providerId,
        ok: true,
        baseUrl: def?.baseUrl ?? "",
        modelsUrl: "",
        latencyMs: probeMeta?.latencyMs ?? 0,
        models: asProbed,
        rateLimits,
        probedAt,
        docsUrl: def?.docsUrl,
      };
      persistProviderProbeSnapshot(fauxProbe, enriched);
      allRows.push(...enriched);
    }
    return {
      modelsDev: {
        fetchedAt: modelsDev.fetchedAt,
        fromCache: modelsDev.fromCache,
      },
      probes: [],
      rows: allRows,
    };
  }

  const allRows: EnrichedModelRow[] = [];
  for (const probe of probes) {
    const rows = await enrichAndPersistProbe(probe, {
      catalog: modelsDev.catalog,
    });
    allRows.push(...rows);
  }
  return {
    modelsDev: {
      fetchedAt: modelsDev.fetchedAt,
      fromCache: modelsDev.fromCache,
    },
    probes,
    rows: allRows,
  };
}

/** Persist after a live admin probe (single or batch). */
export async function persistProbesAfterLive(
  probes: ProviderProbeResult[]
): Promise<EnrichedModelRow[]> {
  let catalog = getCachedModelsDevCatalog()?.catalog ?? null;
  if (!catalog) {
    try {
      catalog = (await fetchModelsDevCatalog()).catalog;
    } catch {
      catalog = null;
    }
  }
  const all: EnrichedModelRow[] = [];
  for (const probe of probes) {
    const rows = await enrichAndPersistProbe(probe, { catalog: catalog ?? undefined });
    all.push(...rows);
  }
  return all;
}

export { probeProvider };
