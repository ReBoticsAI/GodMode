import Database from "better-sqlite3";
import { beforeEach, describe, expect, it, vi } from "vitest";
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

const benchState = vi.hoisted(() => ({
  runs: 0,
  scores: [0.8, 0.9],
}));

vi.mock("../inference-router/bench-runner.js", () => ({
  runBenchSuite: async () => {
    const score =
      benchState.scores[
        Math.min(benchState.runs, benchState.scores.length - 1)
      ];
    benchState.runs += 1;
    return {
      suiteId: "bench-router-trivial",
      ranAt: "2026-12-04T01:00:00.000Z",
      records: [
        {
          rosterId: "roster-1",
          provider: "test",
          model: "test-model",
          score,
          ok: true,
          error: null,
        },
      ],
    };
  },
}));

vi.mock("../inference-router/bench-scores.js", () => ({
  listBenchScores: () => [
    { rosterId: "roster-1", suiteId: "bench-router-trivial", score: 0.4 },
  ],
}));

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

function seedRule(db: AppDatabase, id = "rule-1") {
  db.prepare(
    `INSERT INTO ai_rules (id, agent_id, description, body, priority, enabled, status)
     VALUES (?, 'intelligence', 'Old rule', 'Old rule body', 10, 1, 'active')`
  ).run(id);
}

function seedSkill(db: AppDatabase, id = "skill-1") {
  db.prepare(
    `INSERT INTO ai_skills (id, agent_id, name, description, body, enabled, status)
     VALUES (?, 'intelligence', 'Old skill', 'Old description', 'Old skill body', 1, 'active')`
  ).run(id);
}

describe("RSI autonomy", () => {
  beforeEach(() => {
    benchState.runs = 0;
    benchState.scores = [0.8, 0.9];
  });

  it("defaults to off and persists policy changes", () => {
    const db = makeDb();
    expect(getRsiAutonomy(db).mode).toBe("off");
    const next = patchRsiAutonomy(db, {
      mode: "auto",
      maxRunsPerDay: 2,
      maxApplyPerRun: 1,
      allowKinds: ["memory"],
      modelId: "provider:openai_compatible:openrouter:test-model",
    });
    expect(next.mode).toBe("auto");
    expect(next.maxRunsPerDay).toBe(2);
    expect(next.modelId).toBe("provider:openai_compatible:openrouter:test-model");
    expect(getRsiAutonomy(db).maxApplyPerRun).toBe(1);
    const scheduled = patchRsiAutonomy(db, {
      schedule: { enabled: true, cron: "0 4 * * *", timezone: "UTC" },
    });
    expect(scheduled.schedule).toEqual({
      enabled: true,
      cron: "0 4 * * *",
      timezone: "UTC",
    });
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

  it("auto mode applies rule and skill updates and restores the previous content", async () => {
    const db = makeDb();
    seedRule(db);
    seedSkill(db);
    patchRsiAutonomy(db, {
      mode: "auto",
      allowKinds: ["rule", "skill"],
      maxApplyPerRun: 5,
    });
    const result = await runRsiCycle({
      db,
      reflectionRunner: async (deps) => {
        createReflectionProposal(deps.db, {
          agentId: "intelligence",
          kind: "rule",
          targetId: "rule-1",
          action: "update",
          payload: { description: "New rule", body: "New rule body", priority: 90 },
        });
        createReflectionProposal(deps.db, {
          agentId: "intelligence",
          kind: "skill",
          targetId: "skill-1",
          action: "update",
          payload: {
            name: "New skill",
            description: "New description",
            body: "New skill body",
          },
        });
        return { ok: true, agentId: "intelligence", trigger: "manual", summary: "updated" };
      },
    });
    expect(result.applied).toHaveLength(2);
    expect(result.applied.map((change) => change.type).sort()).toEqual([
      "proposal_rule",
      "proposal_skill",
    ]);
    const rule = db
      .prepare(`SELECT description, body, priority FROM ai_rules WHERE id = 'rule-1'`)
      .get() as { description: string; body: string; priority: number };
    expect(rule).toEqual({
      description: "New rule",
      body: "New rule body",
      priority: 90,
    });
    const skill = db
      .prepare(`SELECT name, description, body FROM ai_skills WHERE id = 'skill-1'`)
      .get() as { name: string; description: string; body: string };
    expect(skill).toEqual({
      name: "New skill",
      description: "New description",
      body: "New skill body",
    });

    const rolled = rollbackRsiRun(db, result.run.id);
    expect(rolled.restored).toBe(2);
    const ruleAfter = db
      .prepare(`SELECT description, body, priority FROM ai_rules WHERE id = 'rule-1'`)
      .get() as { description: string; body: string; priority: number };
    expect(ruleAfter).toEqual({
      description: "Old rule",
      body: "Old rule body",
      priority: 10,
    });
    const skillAfter = db
      .prepare(`SELECT name, description, body FROM ai_skills WHERE id = 'skill-1'`)
      .get() as { name: string; description: string; body: string };
    expect(skillAfter).toEqual({
      name: "Old skill",
      description: "Old description",
      body: "Old skill body",
    });
  });

  it("auto mode activates new pending rules and skills and rolls them back", async () => {
    const db = makeDb();
    patchRsiAutonomy(db, {
      mode: "auto",
      allowKinds: ["rule", "skill"],
      maxApplyPerRun: 5,
    });
    const result = await runRsiCycle({
      db,
      reflectionRunner: async (deps) => {
        deps.db
          .prepare(
            `INSERT INTO ai_rules (id, agent_id, description, body, status)
             VALUES ('rule-pending', 'intelligence', 'Rule', 'Body', 'pending')`
          )
          .run();
        deps.db
          .prepare(
            `INSERT INTO ai_skills (id, agent_id, name, description, body, status)
             VALUES ('skill-pending', 'intelligence', 'Skill', 'Desc', 'Body', 'pending')`
          )
          .run();
        return { ok: true, agentId: "intelligence", trigger: "manual", summary: "staged" };
      },
    });
    expect(result.applied).toHaveLength(2);
    const rule = db
      .prepare(`SELECT status FROM ai_rules WHERE id = 'rule-pending'`)
      .get() as { status: string };
    const skill = db
      .prepare(`SELECT status FROM ai_skills WHERE id = 'skill-pending'`)
      .get() as { status: string };
    expect(rule.status).toBe("active");
    expect(skill.status).toBe("active");

    const rolled = rollbackRsiRun(db, result.run.id);
    expect(rolled.restored).toBe(2);
    const ruleAfter = db
      .prepare(`SELECT status FROM ai_rules WHERE id = 'rule-pending'`)
      .get() as { status: string };
    const skillAfter = db
      .prepare(`SELECT status FROM ai_skills WHERE id = 'skill-pending'`)
      .get() as { status: string };
    expect(ruleAfter.status).toBe("pending");
    expect(skillAfter.status).toBe("pending");
  });

  it("passes cloud fallback, the admin plane, and the selected model to reflection", async () => {
    const db = makeDb();
    patchRsiAutonomy(db, {
      mode: "propose",
      modelId: "provider:openai_compatible:openrouter:test-model",
    });
    let captured: Record<string, unknown> | null = null;
    await runRsiCycle({
      db,
      isAdmin: true,
      userId: "admin-1",
      reflectionRunner: async (deps) => {
        captured = deps as unknown as Record<string, unknown>;
        return { ok: true, agentId: "intelligence", trigger: "manual", summary: "cloud" };
      },
    });
    expect(captured).toMatchObject({
      cloudFallback: true,
      isAdmin: true,
      userId: "admin-1",
      modelId: "provider:openai_compatible:openrouter:test-model",
    });
  });

  it("records a post-apply bench delta in the run summary", async () => {
    const db = makeDb();
    patchRsiAutonomy(db, {
      mode: "auto",
      allowKinds: ["memory"],
      benchSuiteId: "bench-router-trivial",
    });
    const result = await runRsiCycle({
      db,
      reflectionRunner: async (deps) => {
        seedPendingMemory(deps.db);
        return { ok: true, agentId: "intelligence", trigger: "manual", summary: "bench" };
      },
    });
    const summary = JSON.parse(result.run.summary_json) as {
      bench?: { beforeAvg?: number; afterAvg?: number; delta?: number };
    };
    expect(summary.bench?.beforeAvg).toBeCloseTo(0.8);
    expect(summary.bench?.afterAvg).toBeCloseTo(0.9);
    expect(summary.bench?.delta).toBeCloseTo(0.1);
    expect(result.applied).toHaveLength(1);
  });

  it("rolls back and pauses when the post-apply bench regresses", async () => {
    const db = makeDb();
    benchState.scores = [0.8, 0.7];
    patchRsiAutonomy(db, {
      mode: "auto",
      allowKinds: ["memory"],
      benchSuiteId: "bench-router-trivial",
      benchRegressionTolerance: 0.05,
    });
    const result = await runRsiCycle({
      db,
      reflectionRunner: async (deps) => {
        seedPendingMemory(deps.db);
        return { ok: true, agentId: "intelligence", trigger: "manual", summary: "regressed" };
      },
    });
    expect(result.status).toBe("error");
    expect(result.reason).toMatch(/regressed/i);
    expect(result.applied).toHaveLength(0);
    expect(result.run.rolled_back_at).not.toBeNull();
    expect(getRsiAutonomy(db).killSwitch).toBe(true);
    const memory = db
      .prepare(`SELECT status FROM ai_memories WHERE id = 'mem-pending'`)
      .get() as { status: string };
    expect(memory.status).toBe("pending");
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
