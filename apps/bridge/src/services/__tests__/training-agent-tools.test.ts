import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { migrateTenantDb } from "../../db.js";
import type { AppDatabase } from "../../db.js";
import { executeTool } from "../ai-tool-executor.js";

function makeCtx() {
  const db = new Database(":memory:") as unknown as AppDatabase;
  migrateTenantDb(db as unknown as Database.Database);
  return { db, tenantId: "t1", userId: "u1", activeAgentId: "intelligence" };
}

describe("training agent tools", () => {
  it("lists backends and an empty job list", async () => {
    const ctx = makeCtx();
    const backends = (await executeTool(
      "list_training_backends",
      {},
      ctx
    )) as Array<{ id: string; available: boolean }>;
    expect(backends.length).toBeGreaterThan(0);
    expect(backends.some((backend) => backend.id === "unsloth_qlora")).toBe(true);

    const jobs = (await executeTool(
      "list_training_jobs",
      {},
      ctx
    )) as unknown[];
    expect(jobs).toEqual([]);

    const datasets = (await executeTool(
      "list_training_datasets",
      {},
      ctx
    )) as unknown[];
    expect(datasets).toEqual([]);
  });

  it("rejects an unavailable backend with an actionable message", async () => {
    const ctx = makeCtx();
    await expect(
      executeTool(
        "start_training",
        {
          adapterName: "demo",
          datasetPath: "C:/does/not/exist.jsonl",
          backendId: "peft_qlora",
        },
        ctx
      )
    ).rejects.toThrow(/not available/i);
    expect(
      (await executeTool("list_training_jobs", {}, ctx)) as unknown[]
    ).toEqual([]);
  });

  it("requires an adapter name", async () => {
    const ctx = makeCtx();
    await expect(
      executeTool("start_training", {}, ctx)
    ).rejects.toThrow(/adapterName required/i);
  });

  it("reports no active job on cancel", async () => {
    const ctx = makeCtx();
    const result = (await executeTool("cancel_training", {}, ctx)) as {
      cancelled: boolean;
      message: string;
    };
    expect(result.cancelled).toBe(false);
    expect(result.message).toMatch(/No active training job/i);
  });

  it("rejects an unknown job id", async () => {
    const ctx = makeCtx();
    await expect(
      executeTool("get_training_job", { id: "nope" }, ctx)
    ).rejects.toThrow(/Training job not found/i);
  });
});
