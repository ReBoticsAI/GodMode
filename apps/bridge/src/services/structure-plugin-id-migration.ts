import type Database from "better-sqlite3";
import { addCol } from "./db-migrations.js";
import { registerMigration } from "./db-migrations.js";

const MIGRATION_VERSION = 52;

/**
 * Idempotent backfill: set plugin_id on structure_nodes that belong to a plugin.
 * Uses the same string-matching heuristics as the old sync function, but as a
 * one-time migration. Future syncs use the plugin_id column directly.
 */
function backfillPluginId(db: Database.Database): void {
  const hasContributions = db
    .prepare(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='plugin_contributions'`
    )
    .get();
  if (!hasContributions) return;

  // Get all plugin IDs that have contributed structure nodes
  const pluginIds = db
    .prepare(
      `SELECT DISTINCT plugin_id FROM plugin_contributions WHERE object_type='StructureNode'`
    )
    .all() as Array<{ plugin_id: string }>;

  const update = db.prepare(
    `UPDATE structure_nodes SET plugin_id = ? WHERE id = ? AND (plugin_id IS NULL OR plugin_id = '')`
  );

  for (const { plugin_id } of pluginIds) {
    // Find all structure nodes contributed by this plugin
    const contribs = db
      .prepare(
        `SELECT object_id FROM plugin_contributions WHERE plugin_id = ? AND object_type = 'StructureNode'`
      )
      .all(plugin_id) as Array<{ object_id: string }>;
    for (const { object_id } of contribs) {
      update.run(plugin_id, object_id);
    }
  }
}

function migratePluginId(db: Database.Database): void {
  addCol(db, "structure_nodes", "plugin_id", "TEXT");
  backfillPluginId(db);
}

export function registerStructurePluginIdMigration(): void {
  registerMigration(MIGRATION_VERSION, "structure_plugin_id_v1", migratePluginId);
}