import type Database from "better-sqlite3";
import { registerMigration } from "./db-migrations.js";
import { ensureResearchRunsSchema } from "./ai-research-runs.js";

/**
 * After structure_plugin_id_v1 (v53).
 * Reserved for Train Local `ai_research_runs_v1` only.
 * Notebook `notebook_workspace_schema_v1` must stay on v55 (do not reclaim 54).
 */
const MIGRATION_VERSION = 54;

function migrateResearchRuns(db: Database.Database): void {
  ensureResearchRunsSchema(db);
}

export function registerAiResearchRunsMigration(): void {
  registerMigration(MIGRATION_VERSION, "ai_research_runs_v1", migrateResearchRuns);
}
