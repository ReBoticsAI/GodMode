import type { AppDatabase } from "../db.js";
import { columnExists } from "./db-migrations.js";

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

/** Determine whether a structure node belongs to a different plugin. */
export function nodeBelongsToOtherPlugin(
  node: { id: string; agentId?: string | null; ownerId?: string | null },
  currentPluginId: string,
  allPluginIds: readonly string[]
): string | null {
  const otherIds = allPluginIds.filter((id) => id !== currentPluginId);
  const haystack = [node.id, node.agentId ?? "", node.ownerId ?? ""]
    .join(" ")
    .toLowerCase();
  for (const otherId of otherIds) {
    if (haystack.includes(otherId.toLowerCase())) return otherId;
    const segment = otherId.split("-")[0]?.toLowerCase() ?? "";
    if (segment.length >= 4 && haystack.includes(segment)) return otherId;
  }
  return null;
}

/** Remove all StructureNode contributions for a plugin (before re-sync). */
export function cleanupWrongPluginContributions(
  db: AppDatabase,
  pluginId: string,
  _allPluginIds: readonly string[]
): void {
  if (!hasPluginContributionsTable(db)) return;
  db.prepare(
    `DELETE FROM plugin_contributions WHERE plugin_id=? AND object_type='StructureNode'`
  ).run(pluginId);
}

/**
 * Sync plugin structure contributions using plugin_id column when available.
 * Case-insensitive and slug-aware so labels like "Workspace Pulse" match
 * node ids such as workspace-pulse.
 */
export function syncPluginStructureContributions(
  db: AppDatabase,
  pluginId: string,
  departments: readonly string[] | undefined
): void {
  const hasPluginIdCol = columnExists(db, "structure_nodes", "plugin_id");

  const scopes = (departments ?? [])
    .map((id) => id.trim())
    .filter(Boolean)
    .flatMap((id) => {
      const slug = id.toLowerCase().replace(/\s+/g, "-");
      return slug !== id ? [id, slug] : [id];
    });
  if (scopes.length === 0) return;

  ensurePluginContributionsTable(db);

  const rows = db
    .prepare(`SELECT id, agent_id, owner_id, parent_id FROM structure_nodes`)
    .all() as Array<{
    id: string;
    agent_id: string | null;
    owner_id: string | null;
    parent_id: string | null;
  }>;

  const knownAgents = new Set<string>();
  for (const row of rows) {
    const owned = scopes.some(
      (scope) =>
        row.id.toLowerCase() === scope.toLowerCase() ||
        row.id.toLowerCase().startsWith(`${scope.toLowerCase()}-`)
    );
    if (!owned) continue;
    const agentStr = [row.id, row.agent_id ?? "", row.owner_id ?? ""]
      .join(" ")
      .toLowerCase();
    if (agentStr.includes(pluginId.toLowerCase())) {
      if (row.agent_id) knownAgents.add(row.agent_id);
      if (
        row.owner_id &&
        row.owner_id !== "intelligence" &&
        row.owner_id !== "self"
      ) {
        knownAgents.add(row.owner_id);
      }
    }
  }

  const sortedRows = [...rows].sort(
    (a, b) => a.id.length - b.id.length || a.id.localeCompare(b.id)
  );

  const nodeOwner = new Map<string, string | null>();
  for (const row of sortedRows) {
    const owned = scopes.some(
      (scope) =>
        row.id.toLowerCase() === scope.toLowerCase() ||
        row.id.toLowerCase().startsWith(`${scope.toLowerCase()}-`)
    );
    if (!owned) continue;

    const agentStr = [row.agent_id ?? "", row.owner_id ?? ""]
      .join(" ")
      .toLowerCase();
    if (agentStr.includes(pluginId.toLowerCase())) {
      nodeOwner.set(row.id, pluginId);
      continue;
    }
    const agentId = row.agent_id ?? row.owner_id;
    if (agentId && knownAgents.has(agentId)) {
      nodeOwner.set(row.id, pluginId);
      continue;
    }
    const parent = row.parent_id;
    if (parent && nodeOwner.has(parent)) {
      const po = nodeOwner.get(parent);
      if (po && po !== "__skip__") {
        nodeOwner.set(row.id, po);
        continue;
      }
    }
    // Plugin-prefixed department trees (e.g. workspace-pulse*) are owned by
    // this plugin even when owner_id is still the personal "self" default.
    const pluginKey = pluginId.toLowerCase();
    if (
      row.id.toLowerCase() === pluginKey ||
      row.id.toLowerCase().startsWith(`${pluginKey}-`)
    ) {
      nodeOwner.set(row.id, pluginId);
      continue;
    }
    // Multi-plugin shared roots (e.g. trading) stay unowned by a single plugin.
    if (
      row.agent_id === "intelligence" ||
      row.owner_id === "intelligence" ||
      row.agent_id === "self" ||
      row.owner_id === "self" ||
      !row.agent_id ||
      !row.owner_id
    ) {
      nodeOwner.set(row.id, null);
    } else {
      nodeOwner.set(row.id, "__skip__");
    }
  }

  if (pluginId === "polymarket") {
    for (const row of rows) {
      if (row.id.includes("trump")) {
        nodeOwner.set(row.id, pluginId);
      }
    }
  }

  if (hasPluginIdCol) {
    for (const row of rows) {
      const owned = scopes.some(
        (scope) =>
          row.id.toLowerCase() === scope.toLowerCase() ||
          row.id.toLowerCase().startsWith(`${scope.toLowerCase()}-`)
      );
      if (!owned) continue;
      db.prepare(`UPDATE structure_nodes SET plugin_id = NULL WHERE id = ?`).run(
        row.id
      );
    }
  }

  const tagStmt = hasPluginIdCol
    ? db.prepare(`UPDATE structure_nodes SET plugin_id = ? WHERE id = ?`)
    : null;

  // Shared contributions are only for declared shared roots (e.g. `trading`).
  // Prefix children with unresolved ownership must not become shared, or
  // sibling plugin leaves (Trading Plan / Playbooks / Config) cross-claim and
  // duplicate under each Marketplace / Plugins row.
  const sharedRoots = new Set(
    (
      NODE_BACKFILL_RULES.find((rule) => rule.pluginId === pluginId)?.shared ??
      []
    ).map((id) => id.toLowerCase())
  );

  for (const row of rows) {
    const owned = scopes.some(
      (scope) =>
        row.id.toLowerCase() === scope.toLowerCase() ||
        row.id.toLowerCase().startsWith(`${scope.toLowerCase()}-`)
    );
    if (!owned) continue;
    const owner = nodeOwner.get(row.id);
    if (owner === "__skip__") continue;
    if (owner === pluginId) {
      if (hasPluginIdCol) {
        tagStmt!.run(pluginId, row.id);
      }
      registerPluginContribution(db, {
        pluginId,
        objectType: "StructureNode",
        objectId: row.id,
        role: "owner",
      });
      continue;
    }
    if (owner === null && sharedRoots.has(row.id.toLowerCase())) {
      registerPluginContribution(db, {
        pluginId,
        objectType: "StructureNode",
        objectId: row.id,
        role: "shared",
      });
    }
  }

  scrubInvalidPluginNodeContributions(db);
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
