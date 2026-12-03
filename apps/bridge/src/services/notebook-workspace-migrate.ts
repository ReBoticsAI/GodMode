import type Database from "better-sqlite3";
import { addCol, tableExists } from "./db-migrations.js";

type SqliteDb = Database.Database;

/** Create Notebook SoR tables on a Workspace DB (idempotent). */
export function ensureNotebookWorkspaceSchema(db: SqliteDb): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS notebooks (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      chat_session_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS notebooks_tenant_user_idx
      ON notebooks(tenant_id, user_id, updated_at DESC);

    CREATE TABLE IF NOT EXISTS notebook_sources (
      id TEXT PRIMARY KEY,
      notebook_id TEXT NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
      source_kind TEXT NOT NULL
        CHECK (source_kind IN ('wiki_page', 'vault_secret', 'record', 'plugin')),
      source_id TEXT NOT NULL,
      label TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (notebook_id, source_kind, source_id)
    );
    CREATE INDEX IF NOT EXISTS notebook_sources_notebook_idx
      ON notebook_sources(notebook_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS notebook_notes (
      id TEXT PRIMARY KEY,
      notebook_id TEXT NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
      title TEXT NOT NULL DEFAULT '',
      body_markdown TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS notebook_notes_notebook_idx
      ON notebook_notes(notebook_id, updated_at DESC);
  `);

  if (tableExists(db, "ai_chats")) {
    addCol(db, "ai_chats", "notebook_id", "TEXT");
  }
}

export function migrateNotebookWorkspaceSchema(db: SqliteDb): void {
  ensureNotebookWorkspaceSchema(db);
}
