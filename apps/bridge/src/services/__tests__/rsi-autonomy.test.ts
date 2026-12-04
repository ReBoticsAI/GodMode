import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { migrateTenantDb } from "../../db.js";
import type { AppDatabase } from "../../db.js";
import { createReflectionProposal } from "../reflection-proposals.js";
import {
  getRsiAutonomy,
  listRsiCapabilityGaps,
  patchRsiAutonomy,
  recordRsiCapabilityGap,
  rollbackRsiRun,
  runRsiCycle,
} from "../rsi-autonomy.js";

function makeDb(): AppDatabase {
  const db = new Database(":memory:") as unknown as AppDatabase;
  migrateTenantDb(db as unknown as Database.Database);
  return db;
}

function seedMemory(db: AppDatabase, id = "mem-1", text = "old") {
  db.prepare(
    `INSERT INTO ai_memories (id, scope, chat_id, agent_id, text, category, source, status, enabled)
     VALUES (?, 'global', NULL, 'intelligence', ?, 'preference', 'test', 'active', 1)`
  ).run(id, text);
}

function seedPendingMemory(db: AppDatabase, id = "mem-pending") {
  db.prepare(
    `INSERT INTO ai_memories (id, scope, chat_id, agent_id, text, category, source, status, enabled)
     VALUES (?, 'global', NULL, 'intelligence', 'new memory', 'preference', 'reflection', 'pending', 0)`
  ).run(id);
}

describe("RSI autonomy", () => {
  it("defaults to off and persists policy changes", () => {
    const db = makeDb();
    expect(getRsiAutonomy(db).mode).toBe("off");
    const next = patchRsiAutonomy(db, {
      mode: "auto",
      maxRunsPerDay: 2,
      maxApplyPerRun: 1,
      allowKinds: ["memory"],
    });
    expect(next.mode).toBe("auto");
    expect(next.maxRunsPerDay).toBe(2);
    expect(getRsiAutonomy(db).maxApplyPerRun).toBe(1);
  });

  it("skips when off, killed, or over budget", async () => {
    const db = makeDb();
    const off = await runRsiCycle({ db, reflectionRunner: async () => ({ ok: true, agentId: "intelligence", trigger: "manual", summary: "ok" }) });
    expect(off.status).toBe("skipped");
    expect(off.reason).toMatch(/off/i);

    patchRsiAutonomy(db, { mode: "auto", killSwitch: true });
    const killed = await runRsiCycle({ db, reflectionRunner: async () => ({ ok: true, agentId: "intelligence", trigger: "manual", summary: "ok" }) });
    expect(killed.status).toBe("skipped");
    expect(killed.reason).toMatch(/kill switch/i);

    patchRsiAutonomy(db, { killSwitch: false, maxRunsPerDay: 1 });
    const first = await runRsiCycle({ db, reflectionRunner: async () => ({ ok: true, agentId: "intelligence", trigger: "manual", summary: "ok" }) });
    expect(first.status).toBe("ok");
    const second = await runRsiCycle({ db, reflectionRunner: async () => ({ ok: true, agentId: "intelligence", trigger: "manual", summary: "ok" }) });
    expect(second.status).toBe("skipped");
    expect(second.reason).toMatch(/budget/i);
  });

  it("propose mode stages without applying", async () => {
    const db = makeDb();
    patchRsiAutonomy(db, { mode: "propose" });
    const result = await runRsiCycle({
      db,
      reflectionRunner: async (deps) => {
        seedPendingMemory(deps.db);
        return { ok: true, agentId: "intelligence", trigger: "manual", summary: "staged" };
      },
    });
    expect(result.status).toBe("ok");
    expect(result.applied).toHaveLength(0);
    const row = db
      .prepare(`SELECT status FROM ai_memories WHERE id = 'mem-pending'`)
      .get() as { status: string };
    expect(row.status).toBe("pending");
  });

  it("auto mode activates new pending memories and rolls back", async () => {
    const db = makeDb();
    patchRsiAutonomy(db, { mode: "auto", allowKinds: ["memory"], maxApplyPerRun: 3 });
    const result = await runRsiCycle({
      db,
      reflectionRunner: async (deps) => {
        seedPendingMemory(deps.db);
        return { ok: true, agentId: "intelligence", trigger: "manual", summary: "applied" };
      },
    });
    expect(result.applied).toHaveLength(1);
    const active = db
      .prepare(`SELECT status FROM ai_memories WHERE id = 'mem-pending'`)
      .get() as { status: string };
    expect(active.status).toBe("active");

    const rolled = rollbackRsiRun(db, result.run.id);
    expect(rolled.restored).toBe(1);
    const pending = db
      .prepare(`SELECT status FROM ai_memories WHERE id = 'mem-pending'`)
      .get() as { status: string };
    expect(pending.status).toBe("pending");
  });

  it("auto mode applies memory proposals and restores the previous value", async () => {
    const db = makeDb();
    seedMemory(db);
    patchRsiAutonomy(db, { mode: "auto", allowKinds: ["memory"] });
    const result = await runRsiCycle({
      db,
      reflectionRunner: async (deps) => {
        createReflectionProposal(deps.db, {
          agentId: "intelligence",
          kind: "memory",
          targetId: "mem-1",
          action: "update",
          payload: { text: "new" },
        });
        return { ok: true, agentId: "intelligence", trigger: "manual", summary: "updated" };
      },
    });
    expect(result.applied).toHaveLength(1);
    const updated = db
      .prepare(`SELECT text FROM ai_memories WHERE id = 'mem-1'`)
      .get() as { text: string };
    expect(updated.text).toBe("new");

    const rolled = rollbackRsiRun(db, result.run.id);
    expect(rolled.restored).toBe(1);
    const restored = db
      .prepare(`SELECT text FROM ai_memories WHERE id = 'mem-1'`)
      .get() as { text: string };
    expect(restored.text).toBe("old");
  });

  it("records capability gaps without filing when no GitHub App is configured", async () => {
    const db = makeDb();
    const gap = await recordRsiCapabilityGap(db, {
      feature: "notebooks",
      action: "rename binder",
      detail: "no tool",
    });
    expect(gap.status).toBe("draft");
    expect(listRsiCapabilityGaps(db)).toHaveLength(1);
  });
});
