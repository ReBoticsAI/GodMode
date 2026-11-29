import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { migrateTenantDb } from "../../db.js";

const EXPECTED_IDS = [
  "agents-overview",
  "admin-inference",
  "platform-api-keys",
  "platform-shared",
  "platform-records",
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
];

describe("shell resource surfaces (#873)", () => {
  it("seeds durable product rows through boot migration v44", () => {
    const db = new Database(":memory:");
    migrateTenantDb(db);

    expect(
      (
        db
          .prepare("SELECT name FROM schema_version WHERE version = 44")
          .get() as { name: string } | undefined
      )?.name
    ).toBe("shell_resource_surfaces_v1");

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
      .prepare(`SELECT parent_id FROM structure_nodes WHERE id='platform-wiki'`)
      .get() as { parent_id: string };
    expect(wiki.parent_id).toBe("platform-intelligence");

    const retired = db
      .prepare(
        `SELECT id FROM structure_nodes WHERE id IN (${RETIRED_IDS.map(() => "?").join(",")})`
      )
      .all(...RETIRED_IDS) as Array<{ id: string }>;
    expect(retired).toEqual([]);

    expect(
      (
        db
          .prepare("SELECT name FROM schema_version WHERE version = 45")
          .get() as { name: string } | undefined
      )?.name
    ).toBe("shell_resource_surfaces_final_v1");

    expect(
      (
        db
          .prepare("SELECT name FROM schema_version WHERE version = 46")
          .get() as { name: string } | undefined
      )?.name
    ).toBe("shell_notifications_header_v1");

    expect(
      (
        db
          .prepare("SELECT name FROM schema_version WHERE version = 47")
          .get() as { name: string } | undefined
      )?.name
    ).toBe("vault_surface_consolidation_v1");

    const vault = db
      .prepare(`SELECT label, sort_order FROM structure_nodes WHERE id='you-personal-vault'`)
      .get() as { label: string; sort_order: number };
    expect(vault.label).toBe("Vault");
    expect(vault.sort_order).toBe(4);

    const contacts = db
      .prepare(`SELECT sort_order FROM structure_nodes WHERE id='you-contacts'`)
      .get() as { sort_order: number };
    expect(contacts.sort_order).toBe(8);
  });

  it("reapplies the final reshape for tenants that recorded v44 early", () => {
    const db = new Database(":memory:");
    migrateTenantDb(db);

    db.prepare("DELETE FROM schema_version WHERE version = 45").run();
    db.prepare("DELETE FROM schema_version WHERE version = 46").run();
    db.prepare("DELETE FROM schema_version WHERE version = 47").run();
    db.prepare(
      `INSERT INTO structure_nodes
         (id, parent_id, label, icon, segment, kind, owner_kind, owner_id, built_in, sort_order)
       VALUES ('you-profile', 'you', 'Profile', 'user', 'you-profile', 'system', 'person', 'self', 1, 1)`
    ).run();
    db.prepare(
      `INSERT INTO structure_nodes
         (id, parent_id, label, icon, segment, kind, owner_kind, owner_id, built_in, sort_order)
       VALUES ('you-notifications', 'you', 'Notifications', 'bell', 'notifications', 'notifications', 'person', 'self', 1, 8)`
    ).run();
    db.prepare(
      `INSERT INTO structure_nodes
         (id, parent_id, label, icon, segment, kind, owner_kind, owner_id, built_in, sort_order)
       VALUES ('platform-vault', 'platform', 'Platform Vault', 'vault', 'vault', 'platform-vault', 'agent', 'intelligence', 1, 2)`
    ).run();
    db.prepare(
      `INSERT INTO structure_nodes
         (id, parent_id, label, icon, segment, kind, owner_kind, owner_id, built_in, sort_order)
       VALUES ('custom-vault-note', 'platform-vault', 'Vault notes', 'file', 'vault-notes', 'placeholder', 'agent', 'intelligence', 0, 0)`
    ).run();
    db.prepare(
      `INSERT INTO structure_nodes
         (id, parent_id, label, icon, segment, kind, owner_kind, owner_id, built_in, sort_order)
       VALUES ('platform-structure', 'platform', 'Structure', 'workflow', 'platform-structure', 'system', 'agent', 'intelligence', 1, 8)`
    ).run();
    db.prepare(
      `INSERT INTO structure_nodes
         (id, parent_id, label, icon, segment, kind, owner_kind, owner_id, built_in, sort_order)
       VALUES ('platform-support', 'platform', 'Support', 'life-buoy', 'platform-support', 'system', 'agent', 'intelligence', 1, 6)`
    ).run();
    db.prepare(
      `UPDATE structure_nodes SET parent_id='you-profile' WHERE id IN ('you-tasks','you-calendar','you-personal-vault','you-coding','you-browser')`
    ).run();
    db.prepare(
      `UPDATE structure_nodes SET parent_id='platform-structure' WHERE id='platform-wiki'`
    ).run();
    db.prepare(
      `UPDATE structure_nodes SET label='Cloud' WHERE id='cloud'`
    ).run();
    db.prepare(
      `UPDATE structure_nodes SET label='This install' WHERE id='install'`
    ).run();
    db.prepare(
      `UPDATE structure_nodes SET icon='user' WHERE id='you'`
    ).run();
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
    ).toBe("platform-intelligence");
    expect(
      (db.prepare(`SELECT parent_id FROM structure_nodes WHERE id='trading'`).get() as { parent_id: string }).parent_id
    ).toBe("you");
    expect(
      (db.prepare(`SELECT parent_id FROM structure_nodes WHERE id='you-tasks'`).get() as { parent_id: string }).parent_id
    ).toBe("you");
    expect(
      (db.prepare(`SELECT sort_order FROM structure_nodes WHERE id='you-contacts'`).get() as { sort_order: number }).sort_order
    ).toBe(8);
    expect(
      (db.prepare(`SELECT label FROM structure_nodes WHERE id='you-personal-vault'`).get() as { label: string }).label
    ).toBe("Vault");
    expect(
      (db.prepare(`SELECT parent_id FROM structure_nodes WHERE id='custom-vault-note'`).get() as { parent_id: string }).parent_id
    ).toBe("you-personal-vault");
    expect(
      (db.prepare(`SELECT sort_order FROM structure_nodes WHERE id='platform-settings'`).get() as { sort_order: number }).sort_order
    ).toBe(4);
  });
});
