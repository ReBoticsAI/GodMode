import { describe, expect, it } from "vitest";
import {
  createResearchRun,
  getResearchRun,
  listResearchRuns,
  updateResearchRunStatus,
  type ResearchRunRow,
} from "../ai-research-runs.js";

/** Minimal SQLite-ish stand-in so CI does not need a native better-sqlite3 bind. */
function memoryDb() {
  const rows = new Map<string, ResearchRunRow>();
  return {
    exec(_sql: string) {
      /* schema no-op for fake */
    },
    prepare(sql: string) {
      if (sql.startsWith("INSERT INTO ai_research_runs")) {
        return {
          run(
            id: string,
            name: string,
            programSkillId: string | null,
            sandboxRoot: string | null,
            budgetSeconds: number,
            metricName: string,
            metricDirection: string,
            notes: string | null
          ) {
            const now = new Date().toISOString();
            rows.set(id, {
              id,
              name,
              status: "draft",
              program_skill_id: programSkillId,
              sandbox_root: sandboxRoot,
              budget_seconds: budgetSeconds,
              metric_name: metricName,
              metric_direction: metricDirection,
              best_metric: null,
              linked_job_ids_json: "[]",
              artifact_paths_json: "[]",
              iterations_json: "[]",
              notes,
              created_at: now,
              updated_at: now,
              finished_at: null,
            });
          },
        };
      }
      if (sql.startsWith("SELECT * FROM ai_research_runs WHERE id")) {
        return {
          get(id: string) {
            return rows.get(id);
          },
        };
      }
      if (sql.startsWith("SELECT * FROM ai_research_runs ORDER BY")) {
        return {
          all(limit: number) {
            return [...rows.values()]
              .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
              .slice(0, limit);
          },
        };
      }
      if (sql.startsWith("UPDATE ai_research_runs SET")) {
        return {
          run(
            status: string,
            best: number | null,
            linked: string,
            artifacts: string,
            iterations: string,
            finishedAt: string | null,
            id: string
          ) {
            const cur = rows.get(id);
            if (!cur) return;
            rows.set(id, {
              ...cur,
              status,
              best_metric: best,
              linked_job_ids_json: linked,
              artifact_paths_json: artifacts,
              iterations_json: iterations,
              finished_at: finishedAt,
              updated_at: new Date().toISOString(),
            });
          },
        };
      }
      throw new Error(`unexpected sql in fake db: ${sql}`);
    },
  };
}

describe("ai_research_runs", () => {
  it("creates, lists, and updates a ResearchRun", () => {
    const db = memoryDb() as unknown as Parameters<typeof createResearchRun>[0];
    const run = createResearchRun(db, {
      name: "tiny-scratch",
      budgetSeconds: 90,
      metricName: "val_bpb",
      metricDirection: "lower",
    });
    expect(run.id).toBeTruthy();
    expect(run.status).toBe("draft");
    expect(run.budget_seconds).toBe(90);
    expect(run.metric_name).toBe("val_bpb");

    const listed = listResearchRuns(db);
    expect(listed).toHaveLength(1);
    expect(listed[0].id).toBe(run.id);

    const updated = updateResearchRunStatus(db, run.id, "active", {
      linkedJobIds: ["job-1"],
      bestMetric: 1.23,
    });
    expect(updated?.status).toBe("active");
    expect(updated?.best_metric).toBe(1.23);
    expect(JSON.parse(updated!.linked_job_ids_json)).toEqual(["job-1"]);
    expect(getResearchRun(db, run.id)?.status).toBe("active");
  });

  it("rejects empty name", () => {
    const db = memoryDb() as unknown as Parameters<typeof createResearchRun>[0];
    expect(() => createResearchRun(db, { name: "  " })).toThrow(/name required/i);
  });
});
