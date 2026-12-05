import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { migrateTenantDb } from "../../db.js";
import type { AppDatabase } from "../../db.js";
import { executeTool } from "../ai-tool-executor.js";

function makeCtx(overrides: Record<string, unknown> = {}) {
  const db = new Database(":memory:") as unknown as AppDatabase;
  migrateTenantDb(db as unknown as Database.Database);
  return {
    db,
    tenantId: "t1",
    userId: "u1",
    activeAgentId: "intelligence",
    ...overrides,
  };
}

describe("notebook agent tools", () => {
  it("creates, renames, grants, and revokes a notebook without an active UI session", async () => {
    const ctx = makeCtx();

    const created = (await executeTool(
      "create_notebook",
      { title: "Research" },
      ctx
    )) as { id: string; title: string };
    expect(created.title).toBe("Research");

    const detail = (await executeTool(
      "get_notebook",
      { notebookId: created.id },
      ctx
    )) as { notebook: { id: string }; sources: unknown[]; notes: unknown[] };
    expect(detail.notebook.id).toBe(created.id);
    expect(detail.sources).toEqual([]);
    expect(detail.notes).toEqual([]);

    const renamed = (await executeTool(
      "update_notebook",
      { notebookId: created.id, title: "Research v2" },
      ctx
    )) as { title: string };
    expect(renamed.title).toBe("Research v2");

    const source = (await executeTool(
      "add_notebook_source",
      {
        notebookId: created.id,
        sourceKind: "record",
        sourceId: "rec-1",
        label: "Record one",
      },
      ctx
    )) as { id: string; source_id: string };
    expect(source.source_id).toBe("rec-1");

    const sources = (await executeTool(
      "list_notebook_sources",
      { notebookId: created.id },
      ctx
    )) as Array<{ id: string }>;
    expect(sources).toHaveLength(1);

    await executeTool(
      "remove_notebook_source",
      {
        notebookId: created.id,
        sourceKind: "record",
        sourceId: "rec-1",
      },
      ctx
    );
    const after = (await executeTool(
      "list_notebook_sources",
      { notebookId: created.id },
      ctx
    )) as unknown[];
    expect(after).toEqual([]);

    const note = (await executeTool(
      "write_notebook_note",
      { notebookId: created.id, title: "Finding", bodyMarkdown: "Body" },
      ctx
    )) as { title: string };
    expect(note.title).toBe("Finding");

    const chat = (await executeTool(
      "notebook_chat",
      { notebookId: created.id, query: "what changed" },
      ctx
    )) as { notebook: { id: string }; context: string };
    expect(chat.notebook.id).toBe(created.id);
    expect(chat.context).toContain("Notebook sources");

    await executeTool("delete_notebook", { notebookId: created.id }, ctx);
    await expect(
      executeTool("get_notebook", { notebookId: created.id }, ctx)
    ).rejects.toThrow(/not found/i);
  });

  it("keeps notebooks scoped to the signed-in user", async () => {
    const ctx = makeCtx();
    const created = (await executeTool(
      "create_notebook",
      { title: "Private" },
      ctx
    )) as { id: string };

    await expect(
      executeTool(
        "get_notebook",
        { notebookId: created.id },
        makeCtx({ userId: "u2" })
      )
    ).rejects.toThrow(/not found/i);
  });

  it("rejects ungranted citations", async () => {
    const ctx = makeCtx();
    const created = (await executeTool(
      "create_notebook",
      { title: "Citations" },
      ctx
    )) as { id: string };

    await expect(
      executeTool(
        "cite_sources",
        {
          notebookId: created.id,
          citations: [{ sourceKind: "record", sourceId: "rec-9" }],
        },
        ctx
      )
    ).rejects.toThrow(/ungranted source/i);
  });

  it("requires a notebook id when no notebook is active", async () => {
    const ctx = makeCtx();
    await expect(
      executeTool("list_notebook_sources", {}, ctx)
    ).rejects.toThrow(/notebookId is required/i);
  });
});
