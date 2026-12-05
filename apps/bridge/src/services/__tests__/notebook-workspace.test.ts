import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { migrateTenantDb } from "../../db.js";
import {
  addNotebookSource,
  createNotebook,
  getNotebookWikiOverride,
  listNotebookSources,
} from "../notebook-service.js";
import { migrateNotebooksDirectoryV55 } from "../structure.js";

describe("notebook workspace Phase 1", () => {
  it("creates schema, directory row, grants, and scoped wiki override", () => {
    const db = new Database(":memory:");
    migrateTenantDb(db);

    const node = db
      .prepare(
        `SELECT id, kind, parent_id FROM structure_nodes WHERE id='you-notebooks'`
      )
      .get() as { id: string; kind: string; parent_id: string };
    expect(node.kind).toBe("notebooks");
    expect(node.parent_id).toBe("platform");

    expect(
      (
        db
          .prepare(
            `SELECT name FROM schema_version WHERE version=58`
          )
          .get() as { name: string }
      ).name
    ).toBe("notebooks_platform_parent_v1");

    // Existing workspaces seeded before v56 still had the personal parent.
    // The v58 convergence pass must reparent the built-in row.
    db.prepare(
      `UPDATE structure_nodes SET parent_id='you' WHERE id='you-notebooks'`
    ).run();
    migrateNotebooksDirectoryV55(db);
    const moved = db
      .prepare(
        `SELECT parent_id, sort_order FROM structure_nodes WHERE id='you-notebooks'`
      )
      .get() as { parent_id: string; sort_order: number };
    expect(moved.parent_id).toBe("platform");
    expect(moved.sort_order).toBe(1);

    expect(
      (
        db
          .prepare(
            `SELECT name FROM schema_version WHERE version=55`
          )
          .get() as { name: string }
      ).name
    ).toBe("notebook_workspace_schema_v1");

    const notebook = createNotebook(db, {
      tenantId: "t1",
      userId: "u1",
      title: "Research",
    });
    expect(notebook.title).toBe("Research");

    db.exec(`
      INSERT INTO wiki_pages
        (id, tenant_id, space, slug, title, body_markdown, visibility, author_user_id)
      VALUES
        ('page-granted', 't1', 'lab', 'granted', 'Granted Page',
         'alpha secret topic about notebooks', 'internal', 'u1'),
        ('page-hidden', 't1', 'lab', 'hidden', 'Hidden Page',
         'beta should not leak into notebook', 'internal', 'u1');
    `);

    addNotebookSource(db, notebook.id, {
      tenantId: "t1",
      userId: "u1",
      sourceKind: "wiki_page",
      sourceId: "page-granted",
      wikiScope: { tenantIds: ["t1"] },
    });

    const sources = listNotebookSources(db, notebook.id, {
      tenantId: "t1",
      userId: "u1",
    });
    expect(sources).toHaveLength(1);
    expect(sources[0]!.source_id).toBe("page-granted");

    const override = getNotebookWikiOverride(db, notebook.id, "notebooks");
    expect(override).toContain("Granted Page");
    expect(override).toContain("page-granted");
    expect(override).not.toContain("Hidden Page");
    expect(override).not.toContain("page-hidden");
    expect(override).not.toContain("beta should not leak");
  });
});
