/**
 * Harness2 Propose -> Probe -> Compose dogfood (#864).
 */
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { migrateTenantDb } from "../../db.js";
import type { AppDatabase } from "../../db.js";
import { getAgent } from "../agents/agents-db.js";
import { getHarnessToolGuidance } from "../harness-components.js";
import {
  retryHarnessTask,
  runHarnessLoop,
  type HarnessLoopCandidateInput,
} from "../harness-loop.js";
import { searchHarnessLibrary } from "../harness-library.js";
import { patchRsiAutonomy } from "../rsi-autonomy.js";

const TASK =
  "Create a browser session and navigate to the page in the browser stage.";

function makeDb(): AppDatabase {
  const db = new Database(":memory:") as unknown as AppDatabase;
  migrateTenantDb(db as unknown as Database.Database);
  db.prepare(
    `INSERT INTO ai_agents
       (id, name, backend, enabled, is_template, system_prompt, config_json)
     VALUES ('intelligence', 'Intelligence', 'local', 1, 0, 'BASE_PROMPT_MARKER', '{}')
     ON CONFLICT(id) DO UPDATE SET
       system_prompt = excluded.system_prompt,
       config_json = excluded.config_json`
  ).run();
  return db;
}

function guidanceCandidate(content: string): HarnessLoopCandidateInput {
  return { componentId: "tool_guidance", content };
}

describe("harness loop (#864)", () => {
  it("proposes, probes, composes, adopts, and retries the blocked task", async () => {
    const db = makeDb();
    const result = await runHarnessLoop(db, {
      task: TASK,
      gapId: "gap-browser-session",
      candidates: [
        guidanceCandidate("Use web_search for answers."),
        guidanceCandidate(
          "Use browser_session_create then browser_navigate for the browser stage."
        ),
      ],
    });

    expect(result.status).toBe("adopted");
    expect(result.composition.selectedIndex).toBe(1);
    expect(result.composition.applied).toBe(true);
    expect(result.run.status).toBe("ok");
    expect(result.run.kind).toBe("harness");
    expect(result.run.applied_count).toBe(1);
    expect(result.run.trigger).toBe("harness-loop");

    const summary = JSON.parse(result.run.summary_json) as {
      kind: string;
      candidates: Array<{ probe?: { ok: boolean; delta: number } }>;
      composition: { decision: string; selectedIndex: number | null };
    };
    expect(summary.kind).toBe("harness_loop");
    expect(summary.candidates).toHaveLength(2);
    expect(summary.candidates[0]?.probe?.ok).toBe(false);
    expect(summary.candidates[1]?.probe?.ok).toBe(true);
    expect(summary.candidates[1]?.probe?.delta).toBeGreaterThan(0);
    expect(summary.composition).toMatchObject({
      decision: "adopted",
      selectedIndex: 1,
    });

    const agent = getAgent(db, "intelligence");
    expect(getHarnessToolGuidance(agent)).toContain("browser_session_create");

    const retry = retryHarnessTask(db, "intelligence", TASK);
    expect(retry.ok).toBe(true);
    expect(retry.coverage).toBeGreaterThan(0);
    expect(retry.guidance).toContain("browser_navigate");

    expect(result.composition.library?.indexId).toBeTruthy();
    expect(result.composition.library?.experienceId).toBeTruthy();
    const libraryRows = db
      .prepare(
        `SELECT category, text FROM ai_memories
          WHERE agent_id = 'intelligence' AND source = 'harness-loop'
          ORDER BY category`
      )
      .all() as Array<{ category: string; text: string }>;
    expect(libraryRows.map((row) => row.category)).toEqual([
      "harness_experience",
      "harness_index",
    ]);
    expect(
      libraryRows.some((row) => row.text.includes("browser_session_create"))
    ).toBe(true);
    expect(
      libraryRows.some((row) => row.text.includes("Harness EXPERIENCE"))
    ).toBe(true);

    const hits = searchHarnessLibrary(
      db,
      "intelligence",
      "browser session navigation",
      5
    );
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.score).toBeGreaterThan(0);
    expect(hits[0]?.text).toContain("browser");
  });

  it("auto-applies a guardrail edit when the policy allows it", async () => {
    const db = makeDb();
    const result = await runHarnessLoop(db, {
      task: "Install the quasar plugin.",
      candidates: [
        {
          componentId: "guardrails",
          title: "Confirm quasar plugin installs",
          content:
            "Install the quasar plugin only after explicit review and confirmation.",
        },
      ],
    });

    expect(result.status).toBe("adopted");
    expect(result.composition.applied).toBe(true);
    expect(result.run.status).toBe("ok");
    expect(result.run.applied_count).toBe(1);
    const rule = db
      .prepare(
        `SELECT description, body, status FROM ai_rules
          WHERE agent_id = 'intelligence' AND body LIKE ?`
      )
      .get("Install the quasar plugin only after%") as
      | { description: string; body: string; status: string }
      | undefined;
    expect(rule?.status).toBe("active");
    expect(rule?.body).toContain("Install the quasar plugin");
  });

  it("stages a guardrail edit for approval in propose mode", async () => {
    const db = makeDb();
    patchRsiAutonomy(db, { mode: "propose" });
    const result = await runHarnessLoop(db, {
      task: "Install the quasar plugin.",
      candidates: [
        {
          componentId: "guardrails",
          title: "Confirm quasar plugin installs",
          content:
            "Install the quasar plugin only after explicit review and confirmation.",
        },
      ],
    });

    expect(result.status).toBe("awaiting_approval");
    expect(result.composition.proposalId).toBeTruthy();
    expect(result.run.status).toBe("partial");
    expect(result.run.proposal_count).toBe(1);
    expect(result.run.applied_count).toBe(0);
    expect(result.candidates[0]?.status).toBe("awaiting_approval");
    const proposal = db
      .prepare(`SELECT kind, status FROM ai_reflection_proposals WHERE id = ?`)
      .get(result.composition.proposalId!) as {
      kind: string;
      status: string;
    };
    expect(proposal).toMatchObject({ kind: "rule", status: "pending" });
  });

  it("enforces the candidate budget and editable components", async () => {
    const db = makeDb();
    await expect(
      runHarnessLoop(db, {
        task: TASK,
        candidates: [1, 2, 3, 4].map((n) => guidanceCandidate(`candidate ${n}`)),
      })
    ).rejects.toThrow(/At most 3/);

    await expect(
      runHarnessLoop(db, {
        task: TASK,
        candidates: [{ componentId: "subagents", content: "delegate" }],
      })
    ).rejects.toThrow(/existing tools/);
  });

  it("probes only up to the budget", async () => {
    const db = makeDb();
    const result = await runHarnessLoop(db, {
      task: TASK,
      maxProbes: 1,
      candidates: [
        guidanceCandidate("Use web_search for answers."),
        guidanceCandidate(
          "Use browser_session_create then browser_navigate for the browser stage."
        ),
      ],
    });

    expect(result.candidates[0]?.probe).toBeTruthy();
    expect(result.candidates[1]?.probe).toBeUndefined();
    expect(result.status).toBe("kept");
  });
});
