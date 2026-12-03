import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { migrateTenantDb } from "../../db.js";
import { createStructureNodeRecord } from "../../kernel/adapters/structure-node.js";
import {
  backfillPluginContributions,
  listPluginContributions,
  registerPluginContribution,
  syncPluginStructureContributions,
} from "../plugin-contributions.js";
import { columnExists } from "../db-migrations.js";

const EXPECTED_IDS = [
  "admin-inference",
  "platform-shared",
  "platform-records",
  "you-canvas",
  "you-digital",
  "you-digital-workflows",
  "you-digital-hooks",
  "you-digital-schedules",
  "you-digital-events",
  "you-digital-benchmarks",
  "you-digital-knowledge",
  "you-digital-resources",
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
  "you-write",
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
    expect(migrationName(db, 49)).toBe("plugin_contribution_registry_v1");
    expect(migrationName(db, 50)).toBe("owner_based_shell_tree_v1");
    expect(migrationName(db, 51)).toBe("canvas_write_kind_v1");
    expect(migrationName(db, 52)).toBe(
      "scrub_plugin_contribution_cross_claims_v1"
    );
    expect(migrationName(db, 53)).toBe("structure_plugin_id_v1");
    expect(columnExists(db, "structure_nodes", "plugin_id")).toBe(true);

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
    expect(wiki.sort_order).toBe(2);

    const notebooks = db
      .prepare(
        `SELECT parent_id, kind, sort_order FROM structure_nodes WHERE id='you-notebooks'`
      )
      .get() as { parent_id: string; kind: string; sort_order: number };
    expect(notebooks.parent_id).toBe("platform");
    expect(notebooks.kind).toBe("notebooks");
    expect(notebooks.sort_order).toBe(1);

    const canvas = db
      .prepare(`SELECT parent_id, sort_order FROM structure_nodes WHERE id='you-canvas'`)
      .get() as { parent_id: string; sort_order: number };
    expect(canvas.parent_id).toBe("you");
    expect(canvas.sort_order).toBe(5);

    expect(migrationName(db, 55)).toBe("notebook_workspace_schema_v1");
    expect(
      (
        db
          .prepare(
            `SELECT name FROM sqlite_master WHERE type='table' AND name='notebooks'`
          )
          .get() as { name: string } | undefined
      )?.name
    ).toBe("notebooks");

    const retired = db
      .prepare(
        `SELECT id FROM structure_nodes WHERE id IN (${RETIRED_IDS.map(() => "?").join(",")})`
      )
      .all(...RETIRED_IDS) as Array<{ id: string }>;
    expect(retired).toEqual([]);

    const resources = db
      .prepare(`SELECT parent_id, label FROM structure_nodes WHERE id='you-digital-resources'`)
      .get() as { parent_id: string; label: string };
    expect(resources.parent_id).toBe("you-digital");
    expect(resources.label).toBe("Resources");
    expect(
      db.prepare(`SELECT id FROM structure_nodes WHERE id='agents-overview'`).get()
    ).toBeUndefined();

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

    for (const version of [45, 46, 47, 48, 51]) {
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
    insert("you-write", "you-canvas", "write", 1);
    insert("custom-write-note", "you-write", "placeholder", 0);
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
      (db.prepare(`SELECT parent_id FROM structure_nodes WHERE id='custom-write-note'`).get() as { parent_id: string }).parent_id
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

  it("stamps plugin_id and registers Workspace Pulse via slug-aware sync", () => {
    const db = new Database(":memory:");
    migrateTenantDb(db);
    expect(migrationName(db, 53)).toBe("structure_plugin_id_v1");

    db.prepare(
      `INSERT INTO structure_nodes
         (id, parent_id, label, icon, segment, kind, owner_kind, owner_id, built_in, sort_order)
       VALUES
         ('workspace-pulse', 'you', 'Workspace Pulse', 'folder', 'workspace-pulse',
          'placeholder', 'person', 'self', 0, 0),
         ('workspace-pulse-overview', 'workspace-pulse', 'Overview', 'sparkles',
          'overview', 'placeholder', 'person', 'self', 0, 0)`
    ).run();

    syncPluginStructureContributions(db, "workspace-pulse", [
      "Workspace Pulse",
    ]);

    const stamped = db
      .prepare(
        `SELECT id, plugin_id FROM structure_nodes
          WHERE id IN ('workspace-pulse','workspace-pulse-overview')
          ORDER BY id`
      )
      .all() as Array<{ id: string; plugin_id: string | null }>;
    expect(stamped).toEqual([
      { id: "workspace-pulse", plugin_id: "workspace-pulse" },
      { id: "workspace-pulse-overview", plugin_id: "workspace-pulse" },
    ]);

    const contributions = listPluginContributions(db).filter(
      (c) => c.pluginId === "workspace-pulse" && c.objectType === "StructureNode"
    );
    expect(contributions.map((c) => c.objectId).sort()).toEqual([
      "workspace-pulse",
      "workspace-pulse-overview",
    ]);
  });

  it("scrubs cross-plugin StructureNode contribution residue on v52", () => {
    const db = new Database(":memory:");
    migrateTenantDb(db);
    expect(migrationName(db, 52)).toBe(
      "scrub_plugin_contribution_cross_claims_v1"
    );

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
    insertNode("trading-sierra-trading-plan", "trading-sierra");
    insertNode("trading-polymarket", "trading");
    insertNode("trading-polymarket-trading-plan", "trading-polymarket");

    registerPluginContribution(db, {
      pluginId: "polymarket",
      objectType: "StructureNode",
      objectId: "trading-sierra-trading-plan",
      role: "shared",
    });
    registerPluginContribution(db, {
      pluginId: "sierra-chart",
      objectType: "StructureNode",
      objectId: "trading-polymarket-trading-plan",
      role: "shared",
    });

    backfillPluginContributions(db);
    const contributions = listPluginContributions(db);
    expect(
      contributions.some(
        (c) =>
          c.pluginId === "polymarket" &&
          c.objectId === "trading-sierra-trading-plan"
      )
    ).toBe(false);
    expect(
      contributions.some(
        (c) =>
          c.pluginId === "sierra-chart" &&
          c.objectId === "trading-polymarket-trading-plan"
      )
    ).toBe(false);
    expect(
      contributions.some(
        (c) =>
          c.pluginId === "polymarket" &&
          c.objectId === "trading-polymarket-trading-plan" &&
          c.role === "owner"
      )
    ).toBe(true);
  });

  it("sync under shared trading scope does not cross-claim sibling plugin leaves", () => {
    const db = new Database(":memory:");
    migrateTenantDb(db);

    const insertNode = (
      id: string,
      parentId: string | null,
      agentId: string | null
    ) =>
      db
        .prepare(
          `INSERT INTO structure_nodes
             (id, parent_id, label, icon, segment, kind, agent_id, owner_kind, owner_id, built_in, sort_order)
           VALUES (?, ?, ?, 'folder', ?, 'placeholder', ?, 'person', 'self', 0, 0)`
        )
        .run(id, parentId, id, id, agentId);

    insertNode("trading", "you", null);
    insertNode("trading-sierra", "trading", "sierra-chart");
    insertNode("trading-sierra-trading-plan", "trading-sierra", null);
    insertNode("trading-polymarket", "trading", "polymarket");
    insertNode("trading-polymarket-trading-plan", "trading-polymarket", null);

    syncPluginStructureContributions(db, "polymarket", ["trading"]);
    syncPluginStructureContributions(db, "sierra-chart", ["trading"]);

    const contributions = listPluginContributions(db);
    expect(
      contributions.some(
        (c) =>
          c.pluginId === "polymarket" &&
          c.objectId === "trading-sierra-trading-plan"
      )
    ).toBe(false);
    expect(
      contributions.some(
        (c) =>
          c.pluginId === "sierra-chart" &&
          c.objectId === "trading-polymarket-trading-plan"
      )
    ).toBe(false);
    expect(
      contributions.some(
        (c) =>
          c.pluginId === "polymarket" &&
          c.objectId === "trading" &&
          c.role === "shared"
      )
    ).toBe(true);
    expect(
      contributions.some(
        (c) =>
          c.pluginId === "polymarket" &&
          c.objectId === "trading-polymarket-trading-plan" &&
          c.role === "owner"
      )
    ).toBe(true);
    expect(
      contributions.some(
        (c) =>
          c.pluginId === "sierra-chart" &&
          c.objectId === "trading-sierra-trading-plan" &&
          c.role === "owner"
      )
    ).toBe(true);
  });

  it("moves owner-based pages to agents and removes retired wrappers in v50", () => {
    const db = new Database(":memory:");
    migrateTenantDb(db);

    const insert = (id: string, parentId: string | null, agentId: string | null) =>
      db
        .prepare(
          `INSERT INTO structure_nodes
             (id, parent_id, label, icon, segment, kind, agent_id, owner_kind, owner_id, built_in, sort_order)
           VALUES (?, ?, ?, 'folder', ?, 'placeholder', ?, 'person', 'self', 1, 0)`
        )
        .run(id, parentId, id, id, agentId);

    insert("ecommerce", "you", null);
    insert("ecommerce-website", "ecommerce", null);
    insert("content", "you", null);
    insert("content-x", "content", null);
    insert("misc-child", "content", null);
    insert("investments", "you", null);
    insert("investments-interactive-brokers", "investments", "interactive-brokers");
    insert("investments-questrade", "investments", "questrade");
    insert("trading", "you", null);
    insert("trading-trump-tracker", "trading", "trump-tracker");
    db.prepare(
      `INSERT INTO structure_nodes
         (id, parent_id, label, icon, segment, kind, owner_kind, owner_id, built_in, sort_order)
       VALUES ('agents-overview', 'agents', 'Overview', 'bot', 'overview', 'agents',
               'agent', 'intelligence', 1, 0)`
    ).run();
    db.prepare("DELETE FROM schema_version WHERE version = 50").run();

    migrateTenantDb(db);

    expect(migrationName(db, 50)).toBe("owner_based_shell_tree_v1");
    expect(migrationName(db, 51)).toBe("canvas_write_kind_v1");
    expect(migrationName(db, 52)).toBe(
      "scrub_plugin_contribution_cross_claims_v1"
    );
    expect(
      db
        .prepare(
          `SELECT id FROM structure_nodes WHERE id IN
             ('ecommerce','ecommerce-website','content','content-x','misc-child','investments','agents-overview')`
        )
        .all()
    ).toEqual([]);
    const kept = db
      .prepare(
        `SELECT id, parent_id, agent_id, owner_kind, owner_id
           FROM structure_nodes
          WHERE id IN ('investments-interactive-brokers','investments-questrade','trading-trump-tracker')
          ORDER BY id`
      )
      .all() as Array<{
      id: string;
      parent_id: string;
      agent_id: string;
      owner_kind: string;
      owner_id: string;
    }>;
    expect(kept).toEqual([
      {
        id: "investments-interactive-brokers",
        parent_id: "agents",
        agent_id: "interactive-brokers",
        owner_kind: "agent",
        owner_id: "interactive-brokers",
      },
      {
        id: "investments-questrade",
        parent_id: "agents",
        agent_id: "questrade",
        owner_kind: "agent",
        owner_id: "questrade",
      },
      {
        id: "trading-trump-tracker",
        parent_id: "agents",
        agent_id: "trump-tracker",
        owner_kind: "agent",
        owner_id: "trump-tracker",
      },
    ]);
  });

  it("defaults person-created pages to their own Resources tree", () => {
    const db = new Database(":memory:");
    migrateTenantDb(db);

    const created = createStructureNodeRecord(
      db,
      { id: "notes", label: "Notes", icon: "folder" },
      { userId: "test-user", source: "http" }
    ) as unknown as { data: Record<string, unknown> };
    const row = db
      .prepare(`SELECT parent_id, owner_kind, owner_id FROM structure_nodes WHERE id=?`)
      .get("you-digital-resources-notes") as {
      parent_id: string;
      owner_kind: string;
      owner_id: string;
    };

    expect(row).toEqual({
      parent_id: "you-digital-resources",
      owner_kind: "agent",
      owner_id: "user-test-user",
    });
    expect(created.data.id).toBe("you-digital-resources-notes");

    createStructureNodeRecord(
      db,
      { id: "root-page", label: "Root page", icon: "folder", parent_id: null },
      { userId: "test-user", source: "http" }
    );
    expect(
      (db
        .prepare(`SELECT parent_id FROM structure_nodes WHERE id='root-page'`)
        .get() as { parent_id: string | null }).parent_id
    ).toBeNull();
  });
});
