import Database from "better-sqlite3";
import { describe, expect, it, vi } from "vitest";
import { migrateTenantDb } from "../../db.js";
import type { AppDatabase } from "../../db.js";
import { registerCoreObjectTypes } from "../../kernel/core-object-types.js";
import { AGENT_OPEN_SURFACE_TARGETS } from "../agent-surface-tools.js";
import { executeTool } from "../ai-tool-executor.js";
import { AI_TOOL_REGISTRY } from "../ai-tools-registry.js";
import { listRsiCapabilityGaps } from "../rsi-autonomy.js";

/**
 * Deterministic proof for #921: the acceptance scenario runs through the same
 * tool executor the agent loop uses. Providers and trainers are mocked or
 * intentionally unavailable; every durable write still crosses the kernel.
 */
vi.mock("../inference-router/bench-runner.js", () => ({
  listBenchSuiteIds: () => ["bench-router-trivial"],
  runBenchSuite: async ({ suiteId }: { suiteId: string }) => ({
    suiteId,
    ranAt: "2026-12-04T18:00:00.000Z",
    records: [
      {
        rosterId: "proof-roster",
        provider: "proof",
        model: "proof-model",
        score: 1,
        ok: true,
        error: null,
      },
    ],
  }),
}));

function makeCtx() {
  registerCoreObjectTypes();
  const db = new Database(":memory:") as unknown as AppDatabase;
  migrateTenantDb(db as unknown as Database.Database);
  return {
    db,
    tenantId: "tenant-proof",
    userId: "user-proof",
    activeAgentId: "intelligence",
    isAdmin: true,
  };
}

describe("agent capability proof (#921)", () => {
  it("runs the multi-surface acceptance task through the agent tool path", async () => {
    const ctx = makeCtx();

    // 1. Notebook, granted source, and a grounded notebook query.
    const notebook = (await executeTool(
      "create_notebook",
      { title: "Set up my week" },
      ctx
    )) as { id: string };
    const task = (await executeTool(
      "create_user_task",
      {
        title: "Research the topic",
        dueAt: "2026-12-05T09:00:00.000Z",
      },
      ctx
    )) as { id: string };

    await executeTool(
      "add_notebook_source",
      {
        notebookId: notebook.id,
        sourceKind: "record",
        sourceId: task.id,
        label: "Research task",
      },
      ctx
    );
    const sources = (await executeTool(
      "list_notebook_sources",
      { notebookId: notebook.id },
      ctx
    )) as Array<{ source_id: string }>;
    expect(sources.map((source) => source.source_id)).toContain(task.id);

    const chat = (await executeTool(
      "notebook_chat",
      { notebookId: notebook.id, query: "what is planned" },
      ctx
    )) as { context: string };
    expect(chat.context).toContain("Notebook sources");

    // 2. Reschedule the task and create plus reschedule a calendar event.
    await executeTool(
      "update_record",
      {
        objectType: "TaskCard",
        id: task.id,
        data: { due_at: "2026-12-06T09:00:00.000Z" },
      },
      ctx
    );
    const updatedTask = (await executeTool(
      "get_record",
      { objectType: "TaskCard", id: task.id },
      ctx
    )) as { data: { due_at: string } };
    expect(updatedTask.data.due_at).toContain("2026-12-06");

    const event = (await executeTool(
      "create_user_calendar_event",
      {
        title: "Bench review",
        start_at: "2026-12-05T10:00:00.000Z",
      },
      ctx
    )) as { id: string };
    await executeTool(
      "update_record",
      {
        objectType: "CalendarEvent",
        id: event.id,
        data: { start_at: "2026-12-05T11:00:00.000Z" },
      },
      ctx
    );
    const updatedEvent = (await executeTool(
      "get_record",
      { objectType: "CalendarEvent", id: event.id },
      ctx
    )) as { data: { start_at: string } };
    expect(updatedEvent.data.start_at).toContain("11:00");

    // 3. Bench suite. The provider call is mocked; the tool path is real.
    const bench = (await executeTool(
      "bench_run_suite",
      { suiteId: "bench-router-trivial" },
      ctx
    )) as { suiteId: string; records: Array<{ score: number }> };
    expect(bench.suiteId).toBe("bench-router-trivial");
    expect(bench.records[0]?.score).toBe(1);

    // Training has no configured backend here, so the agent records the gap.
    const backends = (await executeTool(
      "list_training_backends",
      {},
      ctx
    )) as Array<{ id: string }>;
    expect(backends.some((backend) => backend.id === "peft_qlora")).toBe(true);
    await expect(
      executeTool(
        "start_training",
        { adapterName: "proof-adapter", backendId: "peft_qlora" },
        ctx
      )
    ).rejects.toThrow(/not available|not configured/i);

    const gap = (await executeTool(
      "report_capability_gap",
      {
        feature: "Training",
        action: "start a training job",
        detail: "No configured trainer backend on this host.",
      },
      ctx
    )) as { id: string; status: string };
    expect(gap.status).toBe("draft");
    expect(
      listRsiCapabilityGaps(ctx.db, 10).some((row) => row.id === gap.id)
    ).toBe(true);

    // 4. Every signed-in surface opens with the same tool.
    for (const target of AGENT_OPEN_SURFACE_TARGETS) {
      const opened = (await executeTool(
        "open_surface",
        { surface: target.id },
        ctx
      )) as { uiAction: { type: string; tab: string } };
      expect(opened.uiAction).toMatchObject({
        type: "open_surface",
        tab: target.id,
      });
    }

    // 5. Browser and Computer stages expose the same pause/takeover/resume
    // handoff tools the Passenger path uses.
    const toolNames = new Set(AI_TOOL_REGISTRY.map((tool) => tool.name));
    for (const name of [
      "browser_session_pause",
      "browser_session_takeover",
      "browser_session_resume",
      "computer_session_create",
    ]) {
      expect(toolNames.has(name)).toBe(true);
    }

    // 6. Kernel writes leave an append-only audit trail.
    const audit = ctx.db
      .prepare(`SELECT action FROM platform_action_log ORDER BY id`)
      .all() as Array<{ action: string }>;
    expect(audit.some((row) => row.action === "object.create.TaskCard")).toBe(
      true
    );
    expect(audit.some((row) => row.action === "object.update.TaskCard")).toBe(
      true
    );
    expect(
      audit.some((row) => row.action === "object.create.CalendarEvent")
    ).toBe(true);
    expect(
      audit.some((row) => row.action === "object.update.CalendarEvent")
    ).toBe(true);
  });
});
