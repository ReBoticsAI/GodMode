import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { migrateTenantDb } from "../../db.js";
import {
  backfillPluginContributions,
  listPluginContributions,
} from "../plugin-contributions.js";

const EXPECTED_IDS = [
  "agents-overview",
  "admin-inference",
  "platform-shared",
  "platform-records",
  "you-canvas",
  "you-write",
  "you-digital",
  "you-digital-workflows",
  "you-digital-hooks",
  "you-digital-schedules",
  "you-digital-events",
  "you-digital-benchmarks",
  "you-digital-knowledge",
];

const RETIRED_IDS = [
  "you-profile",
  "platform-support",
  "platform-structure",
  "you-notifications",
  "platform-vault",
  "you-coding",
  "you-browser",
  "you-bank",
  "platform-api-keys",
];

function migrationName(db: Database.Database, version: number): string | undefined {
  return (
    db
      .prepare("SELECT name FROM schema_version WHERE version = ?")
      .get(version) as { name: string } | undefined
  )?.name;
}

describe("chat-first shell resource tree (#875)", () => {
  it("seeds durable owner rows through boot migration v48", () => {
    const db = new Database(":memory:");
    migrateTenantDb(db);

    expect(migrationName(db, 44)).toBe("shell_resource_surfaces_v1");
    expect(migrationName(db, 45)).toBe("shell_resource_surfaces_final_v1");
    expect(migrationName(db, 46)).toBe("shell_notifications_header_v1");
    expect(migrationName(db, 47)).toBe("vault_surface_consolidation_v1");
    expect(migrationName(db, 48)).toBe("chat_first_shell_tree_v1");

    const rows = db
      .prepare(
        `SELECT id, parent_id, kind, owner_kind, owner_id, sort_order
           FROM structure_nodes
          WHERE id IN (${EXPECTED_IDS.map(() => "?").join(",")})`
      )
      .all(...EXPECTED_IDS) as Array<{
      id: string;
      parent_id: string | null;
      kind: string;
      owner_kind: string;
      owner_id: string | null;
      sort_order: number;
    }>;

    expect(rows.map((row) => row.id).sort()).toEqual([...EXPECTED_IDS].sort());
    for (const row of rows) {
      expect(row.parent_id).toBeTruthy();
      expect(row.kind).toBeTruthy();
      expect(row.owner_kind).toBeTruthy();
      expect(row.owner_id).toBeTruthy();
      expect(row.sort_order).toBeGreaterThanOrEqual(0);
    }

    const labels = db
      .prepare(`SELECT id, label FROM structure_nodes WHERE id IN ('cloud','install')`)
      .all() as Array<{ id: string; label: string }>;
    expect(Object.fromEntries(labels.map((r) => [r.id, r.label]))).toEqual({
      cloud: "Cloud Chat",
      install: "Local Chat",
    });

    const wiki = db
      .prepare(`SELECT parent_id, sort_order FROM structure_nodes WHERE id='platform-wiki'`)
      .get() as { parent_id: string; sort_order: number };
    expect(wiki.parent_id).toBe("platform");
    expect(wiki.sort_order).toBe(1);

    const canvas = db
      .prepare(`SELECT parent_id, sort_order FROM structure_nodes WHERE id='you-canvas'`)
      .get() as { parent_id: string; sort_order: number };
    expect(canvas.parent_id).toBe("you");
    expect(canvas.sort_order).toBe(5);

    const write = db
      .prepare(`SELECT parent_id, kind FROM structure_nodes WHERE id='you-write'`)
      .get() as { parent_id: string; kind: string };
    expect(write.parent_id).toBe("you-canvas");
    expect(write.kind).toBe("write");

    const retired = db
      .prepare(
        `SELECT id FROM structure_nodes WHERE id IN (${RETIRED_IDS.map(() => "?").join(",")})`
      )
      .all(...RETIRED_IDS) as Array<{ id: string }>;
    expect(retired).toEqual([]);

    const vault = db
      .prepare(`SELECT label, sort_order FROM structure_nodes WHERE id='you-personal-vault'`)
      .get() as { label: string; sort_order: number };
    expect(vault.label).toBe("Vault");
    expect(vault.sort_order).toBe(4);

    const contacts = db
      .prepare(`SELECT sort_order FROM structure_nodes WHERE id='you-contacts'`)
      .get() as { sort_order: number };
    expect(contacts.sort_order).toBe(6);
  });

  it("reapplies the final reshape for tenants that recorded later migrations early", () => {
    const db = new Database(":memory:");
    migrateTenantDb(db);

    for (const version of [45, 46, 47, 48]) {
      db.prepare("DELETE FROM schema_version WHERE version = ?").run(version);
    }
    const insert = (id: string, parentId: string, kind: string, builtIn: number) =>
      db
        .prepare(
          `INSERT INTO structure_nodes
             (id, parent_id, label, icon, segment, kind, owner_kind, owner_id, built_in, sort_order)
           VALUES (?, ?, ?, 'folder', ?, ?, 'person', 'self', ?, 0)`
        )
        .run(id, parentId, id, id, kind, builtIn);

    insert("you-profile", "you", "system", 1);
    insert("you-notifications", "you", "notifications", 1);
    insert("you-coding", "you", "coding", 1);
    insert("custom-coding-note", "you-coding", "placeholder", 0);
    insert("you-browser", "you", "browser", 1);
    insert("you-bank", "you", "bank", 1);
    db.prepare(
      `INSERT INTO structure_nodes
         (id, parent_id, label, icon, segment, kind, owner_kind, owner_id, built_in, sort_order)
       VALUES ('platform-vault', 'platform', 'Platform Vault', 'vault', 'vault',
               'platform-vault', 'agent', 'intelligence', 1, 2)`
    ).run();
    db.prepare(
      `INSERT INTO structure_nodes
         (id, parent_id, label, icon, segment, kind, owner_kind, owner_id, built_in, sort_order)
       VALUES ('custom-vault-note', 'platform-vault', 'Vault notes', 'file', 'vault-notes',
               'placeholder', 'agent', 'intelligence', 0, 0)`
    ).run();
    insert("platform-structure", "platform", "system", 1);
    insert("platform-support", "platform", "system", 1);
    db.prepare(
      `INSERT INTO structure_nodes
         (id, parent_id, label, icon, segment, kind, owner_kind, owner_id, built_in, sort_order)
       VALUES ('platform-api-keys', 'platform', 'API keys', 'key', 'api-keys',
               'api-keys', 'agent', 'intelligence', 1, 1)`
    ).run();
    insert("custom-api-note", "platform-api-keys", "placeholder", 0);
    db.prepare(
      `UPDATE structure_nodes SET parent_id='you-profile'
        WHERE id IN ('you-tasks','you-calendar','you-personal-vault','you-coding','you-browser')`
    ).run();
    db.prepare(
      `UPDATE structure_nodes SET parent_id='platform-structure' WHERE id='platform-wiki'`
    ).run();
    db.prepare(`UPDATE structure_nodes SET label='Cloud' WHERE id='cloud'`).run();
    db.prepare(`UPDATE structure_nodes SET label='This install' WHERE id='install'`).run();
    db.prepare(`UPDATE structure_nodes SET icon='user' WHERE id='you'`).run();
    db.prepare(
      `INSERT INTO structure_nodes
         (id, parent_id, label, icon, segment, kind, owner_kind, owner_id, built_in, sort_order)
       VALUES ('trading', NULL, 'Trading', 'trending-up', 'trading', 'placeholder', 'person', 'self', 0, 0)`
    ).run();

    migrateTenantDb(db);

    expect(
      db
        .prepare(
          `SELECT id FROM structure_nodes WHERE id IN (${RETIRED_IDS.map(() => "?").join(",")})`
        )
        .all(...RETIRED_IDS)
    ).toEqual([]);
    expect(
      db
        .prepare(`SELECT label FROM structure_nodes WHERE id IN ('cloud','install') ORDER BY id`)
        .all()
    ).toEqual([{ label: "Cloud Chat" }, { label: "Local Chat" }]);
    expect(
      (db.prepare(`SELECT icon FROM structure_nodes WHERE id='you'`).get() as { icon: string }).icon
    ).toBe("brain");
    expect(
      (db.prepare(`SELECT parent_id FROM structure_nodes WHERE id='platform-wiki'`).get() as { parent_id: string }).parent_id
    ).toBe("platform");
    expect(
      (db.prepare(`SELECT parent_id FROM structure_nodes WHERE id='trading'`).get() as { parent_id: string }).parent_id
    ).toBe("you");
    expect(
      (db.prepare(`SELECT parent_id FROM structure_nodes WHERE id='you-tasks'`).get() as { parent_id: string }).parent_id
    ).toBe("you");
    expect(
      (db.prepare(`SELECT sort_order FROM structure_nodes WHERE id='you-contacts'`).get() as { sort_order: number }).sort_order
    ).toBe(6);
    expect(
      (db.prepare(`SELECT label FROM structure_nodes WHERE id='you-personal-vault'`).get() as { label: string }).label
    ).toBe("Vault");
    expect(
      (db.prepare(`SELECT parent_id FROM structure_nodes WHERE id='custom-vault-note'`).get() as { parent_id: string }).parent_id
    ).toBe("you-personal-vault");
    expect(
      (db.prepare(`SELECT parent_id FROM structure_nodes WHERE id='custom-coding-note'`).get() as { parent_id: string }).parent_id
    ).toBe("you-canvas");
    expect(
      (db.prepare(`SELECT parent_id FROM structure_nodes WHERE id='custom-api-note'`).get() as { parent_id: string }).parent_id
    ).toBe("you-personal-vault");
    expect(
      (db.prepare(`SELECT sort_order FROM structure_nodes WHERE id='platform-settings'`).get() as { sort_order: number }).sort_order
    ).toBe(4);
  });

  it("registers plugin-owned structure and agents through v49", () => {
    const db = new Database(":memory:");
    migrateTenantDb(db);
    expect(migrationName(db, 49)).toBe("plugin_contribution_registry_v1");

    const insertNode = (id: string, parentId: string | null) =>
      db
        .prepare(
          `INSERT INTO structure_nodes
             (id, parent_id, label, icon, segment, kind, owner_kind, owner_id, built_in, sort_order)
           VALUES (?, ?, ?, 'folder', ?, 'placeholder', 'person', 'self', 0, 0)`
        )
        .run(id, parentId, id, id);
    insertNode("trading", "you");
    insertNode("trading-sierra", "trading");
    insertNode("trading-polymarket", "trading");
    insertNode("entropia", "you");
    db.prepare(
      `INSERT INTO ai_agents (
         id, name, backend, enabled, is_template, system_prompt,
         sampling_json, thinking_json, tool_allow_json
       ) VALUES
         ('sierra-chart', 'Sierra Chart', 'cli', 1, 0, '', '{}', '{}', '{}'),
         ('polymarket', 'Polymarket', 'cli', 1, 0, '', '{}', '{}', '{}')`
    ).run();

    backfillPluginContributions(db);
    const contributions = listPluginContributions(db);
    expect(contributions).toEqual(
      expect.arrayContaining([
        {
          pluginId: "sierra-chart",
          objectType: "StructureNode",
          objectId: "trading",
          role: "shared",
        },
        {
          pluginId: "sierra-chart",
          objectType: "StructureNode",
          objectId: "trading-sierra",
          role: "owner",
        },
        {
          pluginId: "polymarket",
          objectType: "StructureNode",
          objectId: "trading",
          role: "shared",
        },
        {
          pluginId: "polymarket",
          objectType: "StructureNode",
          objectId: "trading-polymarket",
          role: "owner",
        },
        {
          pluginId: "sierra-chart",
          objectType: "Agent",
          objectId: "sierra-chart",
          role: "owner",
        },
      ])
    );
    expect(
      contributions.some(
        (c) => c.pluginId === "sierra-chart" && c.objectId === "entropia"
      )
    ).toBe(false);
    expect(
      contributions.some(
        (c) =>
          c.pluginId === "sierra-chart" &&
          c.objectId === "trading-polymarket"
      )
    ).toBe(false);
  });
});
