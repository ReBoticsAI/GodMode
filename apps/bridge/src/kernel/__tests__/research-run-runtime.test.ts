import type { ObjectTypeDef } from "@godmode/kernel";
import { describe, expect, it } from "vitest";
import type { OperationContext } from "../adapter-registry.js";
import { researchRunRuntimeAdapter } from "../adapters/runtime.js";
import type { ResearchRunRow } from "../../services/ai-research-runs.js";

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

const def: ObjectTypeDef = {
  name: "ResearchRun",
  label: "Research Run",
  labelPlural: "Research Runs",
  module: "runtime",
  storage: { kind: "adapter", adapterId: "research_run_runtime" },
  fields: [{ name: "id", label: "id", fieldType: "Data" }],
  permissions: [{ role: "owner", read: true, write: true }],
  operations: ["list", "get"],
  contractVersion: 1,
  schemaVersion: 1,
};

const owner: OperationContext = {
  userId: "u1",
  role: "owner",
  isAdmin: false,
};

describe("researchRunRuntimeAdapter", () => {
  it("creates and updates a ResearchRun through kernel actions", () => {
    const db = memoryDb() as never;
    const created = researchRunRuntimeAdapter.actions!.create(
      db,
      def,
      "",
      {
        name: "overnight",
        budget_seconds: 90,
        metric_name: "val_loss",
        metric_direction: "lower",
      },
      owner
    ) as { id: string; data: { status: string; budget_seconds: number } };

    expect(created.id).toBeTruthy();
    expect(created.data.status).toBe("draft");
    expect(created.data.budget_seconds).toBe(90);

    const updated = researchRunRuntimeAdapter.actions!.update_status(
      db,
      def,
      created.id,
      { status: "active", linked_job_ids: ["job-1"] },
      owner
    ) as { data: { status: string; linked_job_ids_json: string } };

    expect(updated.data.status).toBe("active");
    expect(JSON.parse(updated.data.linked_job_ids_json)).toEqual(["job-1"]);

    const listed = researchRunRuntimeAdapter.list!(db, def, {});
    expect(listed.total).toBe(1);
    expect(listed.records[0]?.id).toBe(created.id);
  });

  it("owner-gates ResearchRun mutations", () => {
    const db = memoryDb() as never;
    expect(() =>
      researchRunRuntimeAdapter.actions!.create(
        db,
        def,
        "",
        { name: "x" },
        { ...owner, role: "editor" }
      )
    ).toThrow(/owner role required/i);
  });
});
