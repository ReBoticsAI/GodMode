import type { AppDatabase } from "../db.js";

export type PluginContributionRole = "owner" | "shared";

export interface PluginContribution {
  pluginId: string;
  objectType: string;
  objectId: string;
  role: PluginContributionRole;
}

const CONTRIBUTABLE_OBJECT_TYPES = new Set(["StructureNode", "Agent"]);

function hasPluginContributionsTable(db: AppDatabase): boolean {
  return Boolean(
    db
      .prepare(
        `SELECT 1 FROM sqlite_master WHERE type='table' AND name='plugin_contributions'`
      )
      .get()
  );
}

/** Tenant-local provenance for records created by an installed plugin. */
export function ensurePluginContributionsTable(db: AppDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS plugin_contributions (
      plugin_id TEXT NOT NULL,
      object_type TEXT NOT NULL,
      object_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'owner',
      PRIMARY KEY (plugin_id, object_type, object_id)
    )
  `);
}

export function registerPluginContribution(
  db: AppDatabase,
  input: PluginContribution
): boolean {
  if (!CONTRIBUTABLE_OBJECT_TYPES.has(input.objectType)) return false;
  ensurePluginContributionsTable(db);
  const result = db
    .prepare(
      `INSERT OR IGNORE INTO plugin_contributions
        (plugin_id, object_type, object_id, role)
       VALUES (?, ?, ?, ?)`
    )
    .run(
      input.pluginId.trim(),
      input.objectType,
      input.objectId.trim(),
      input.role === "shared" ? "shared" : "owner"
    );
  return result.changes > 0;
}

export function removePluginContribution(
  db: AppDatabase,
  input: Pick<PluginContribution, "pluginId" | "objectType" | "objectId">
): void {
  if (!hasPluginContributionsTable(db)) return;
  db.prepare(
    `DELETE FROM plugin_contributions
      WHERE plugin_id=? AND object_type=? AND object_id=?`
  ).run(input.pluginId, input.objectType, input.objectId);
}

export function removePluginContributionsForPlugin(
  db: AppDatabase,
  pluginId: string
): void {
  if (!hasPluginContributionsTable(db)) return;
  db.prepare(`DELETE FROM plugin_contributions WHERE plugin_id=?`).run(pluginId);
}

export function listPluginContributions(
  db: AppDatabase
): PluginContribution[] {
  if (!hasPluginContributionsTable(db)) return [];
  return (
    db
      .prepare(
        `SELECT plugin_id, object_type, object_id, role
          FROM plugin_contributions
          ORDER BY plugin_id, object_type, object_id`
      )
      .all() as Array<{
      plugin_id: string;
      object_type: string;
      object_id: string;
      role: string;
    }>
  ).map((row) => ({
    pluginId: row.plugin_id,
    objectType: row.object_type,
    objectId: row.object_id,
    role: row.role === "shared" ? "shared" : "owner",
  }));
}

interface NodeBackfillRule {
  pluginId: string;
  exact?: string[];
  prefixes?: string[];
  shared?: string[];
}

const NODE_BACKFILL_RULES: readonly NodeBackfillRule[] = [
  {
    pluginId: "sierra-chart",
    exact: ["trading"],
    prefixes: ["trading-sierra"],
    shared: ["trading"],
  },
  {
    pluginId: "polymarket",
    exact: ["trading"],
    prefixes: ["trading-polymarket"],
    shared: ["trading"],
  },
  { pluginId: "entropia", prefixes: ["entropia"] },
  { pluginId: "workspace-pulse", prefixes: ["workspace-pulse"] },
];

const AGENT_BACKFILL_RULES: Readonly<Record<string, readonly string[]>> = {
  "sierra-chart": ["sierra-chart"],
  polymarket: ["polymarket"],
};

function nodeMatchesBackfillRule(
  rule: NodeBackfillRule,
  objectId: string
): boolean {
  if (rule.exact?.includes(objectId)) return true;
  for (const prefix of rule.prefixes ?? []) {
    if (objectId === prefix || objectId.startsWith(`${prefix}-`)) return true;
  }
  return false;
}

/**
 * Drop StructureNode claims that fall outside a known plugin's backfill rule.
 * Stale shared rows (for example sierra children claimed by polymarket) made
 * Marketplace plugin rows render duplicate Trading Plan / Playbooks / Config.
 * Plugins without a backfill rule are left alone.
 */
export function scrubInvalidPluginNodeContributions(db: AppDatabase): number {
  if (!hasPluginContributionsTable(db)) return 0;
  const rulesByPlugin = new Map(
    NODE_BACKFILL_RULES.map((rule) => [rule.pluginId, rule])
  );
  const rows = db
    .prepare(
      `SELECT plugin_id, object_id
         FROM plugin_contributions
        WHERE object_type='StructureNode'`
    )
    .all() as Array<{ plugin_id: string; object_id: string }>;
  let removed = 0;
  for (const row of rows) {
    const rule = rulesByPlugin.get(row.plugin_id);
    if (!rule) continue;
    if (nodeMatchesBackfillRule(rule, row.object_id)) continue;
    removePluginContribution(db, {
      pluginId: row.plugin_id,
      objectType: "StructureNode",
      objectId: row.object_id,
    });
    removed += 1;
  }
  return removed;
}

/**
 * Backfill provenance for built-in plugin integrations that predate the
 * contribution registry. Unmatched legacy rows stay unowned; they are never
 * guessed into a plugin they did not declare.
 */
export function backfillPluginContributions(db: AppDatabase): void {
  if (!hasPluginContributionsTable(db)) ensurePluginContributionsTable(db);
  if (!hasPluginContributionsTable(db)) return;

  scrubInvalidPluginNodeContributions(db);

  const nodeIds = new Set<string>();
  const knownNodeIds = db
    .prepare(`SELECT id FROM structure_nodes`)
    .all() as Array<{ id: string }>;
  for (const row of knownNodeIds) nodeIds.add(row.id);

  for (const rule of NODE_BACKFILL_RULES) {
    const shared = new Set(rule.shared ?? []);
    for (const id of rule.exact ?? []) {
      if (!nodeIds.has(id)) continue;
      registerPluginContribution(db, {
        pluginId: rule.pluginId,
        objectType: "StructureNode",
        objectId: id,
        role: shared.has(id) ? "shared" : "owner",
      });
    }
    for (const prefix of rule.prefixes ?? []) {
      for (const nodeId of nodeIds) {
        if (nodeId !== prefix && !nodeId.startsWith(`${prefix}-`)) continue;
        registerPluginContribution(db, {
          pluginId: rule.pluginId,
          objectType: "StructureNode",
          objectId: nodeId,
          role: shared.has(nodeId) ? "shared" : "owner",
        });
      }
    }
  }

  const agentIds = new Set<string>();
  if (
    db
      .prepare(
        `SELECT 1 FROM sqlite_master WHERE type='table' AND name='ai_agents'`
      )
      .get()
  ) {
    const knownAgents = db.prepare(`SELECT id FROM ai_agents`).all() as Array<{
      id: string;
    }>;
    for (const row of knownAgents) agentIds.add(row.id);
  }
  for (const [pluginId, ids] of Object.entries(AGENT_BACKFILL_RULES)) {
    for (const id of ids) {
      if (!agentIds.has(id)) continue;
      registerPluginContribution(db, {
        pluginId,
        objectType: "Agent",
        objectId: id,
        role: "owner",
      });
    }
  }
}

/** v49: establish provenance for plugin-owned structure and agent rows. */
export function migratePluginContributionRegistry(db: AppDatabase): void {
  ensurePluginContributionsTable(db);
  backfillPluginContributions(db);
}

/** v52: remove cross-plugin StructureNode contribution residue. */
export function migrateScrubPluginContributionCrossClaims(
  db: AppDatabase
): void {
  ensurePluginContributionsTable(db);
  backfillPluginContributions(db);
}

/** True when any other plugin still contributes this object. */
export function hasOtherPluginContribution(
  db: AppDatabase,
  input: Pick<PluginContribution, "pluginId" | "objectType" | "objectId">
): boolean {
  if (!hasPluginContributionsTable(db)) return false;
  return Boolean(
    db
      .prepare(
        `SELECT 1 FROM plugin_contributions
          WHERE plugin_id <> ? AND object_type=? AND object_id=? LIMIT 1`
      )
      .get(input.pluginId, input.objectType, input.objectId)
  );
}
