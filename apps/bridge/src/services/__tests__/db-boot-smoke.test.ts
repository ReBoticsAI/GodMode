import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { migrateTenantDb, TENANT_BOOT_MIGRATIONS } from "../../db.js";

const db = new Database(":memory:");
migrateTenantDb(db);

const firstVersions = db
  .prepare("SELECT version, name FROM schema_version ORDER BY version")
  .all() as Array<{ version: number; name: string }>;
/** Boot list tip plus satellite migrations registered outside TENANT_BOOT. */
assert.equal(
  (
    firstVersions.find((row) => row.version === 53) as
      | { name: string }
      | undefined
  )?.name,
  "structure_plugin_id_v1"
);
assert.equal(
  (
    firstVersions.find((row) => row.version === 54) as
      | { name: string }
      | undefined
  )?.name,
  "notebook_workspace_schema_v1"
);
assert.equal(
  Boolean(
    db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type='table' AND name='notebooks'`
      )
      .get()
  ),
  true,
  "notebooks table must exist after v54"
);
assert.equal(
  (
    db.prepare("PRAGMA table_info(ai_chats)").all() as Array<{ name: string }>
  ).some((col) => col.name === "notebook_id"),
  true,
  "ai_chats.notebook_id must exist after v54"
);
const bootVersions = new Set(
  TENANT_BOOT_MIGRATIONS.map(({ version }) => version)
);
assert.deepEqual(
  firstVersions
    .filter((row) => bootVersions.has(row.version))
    .map(({ version, name }) => ({ version, name })),
  TENANT_BOOT_MIGRATIONS.map(({ version, name }) => ({ version, name }))
);
assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
assert.equal(
  (
    db.prepare("PRAGMA table_info(ai_chats)").all() as Array<{ name: string }>
  ).some((col) => col.name === "turn_state_json"),
  true,
  "ai_chats.turn_state_json must exist after tenant boot"
);

const tradingTables = db
  .prepare(
    `SELECT name FROM sqlite_master WHERE type='table'
     AND (
       name GLOB 'sc_*'
       OR name IN ('playbooks', 'backtest_runs', 'backtest_sweeps', 'backtest_trades', 'pm_signals')
     )
     ORDER BY name`
  )
  .all() as Array<{ name: string }>;
assert.deepEqual(
  tradingTables,
  [],
  "vanilla OSS tenant boot must not create trading plugin tables"
);
assert.equal(
  (
    db.prepare("PRAGMA table_info(ai_chats)").all() as Array<{ name: string }>
  ).some((col) => col.name === "turn_state_json"),
  true,
  "ai_chats.turn_state_json must exist after tenant boot"
);

const firstSchemaCount = (
  db
    .prepare(
      `SELECT COUNT(*) AS count FROM sqlite_master
       WHERE type IN ('table', 'index', 'trigger', 'view')`
    )
    .get() as { count: number }
).count;
migrateTenantDb(db);
assert.equal(
  (
    db
      .prepare(
        `SELECT COUNT(*) AS count FROM sqlite_master
         WHERE type IN ('table', 'index', 'trigger', 'view')`
      )
      .get() as { count: number }
  ).count,
  firstSchemaCount
);
assert.deepEqual(
  db.prepare("SELECT version, name FROM schema_version ORDER BY version").all(),
  firstVersions
);
assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);

db.close();
console.log("db-boot-smoke.test.ts: ok");
