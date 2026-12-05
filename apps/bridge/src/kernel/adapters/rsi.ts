import { randomUUID } from "node:crypto";
import type {
  ListRecordsResult,
  ObjectTypeDef,
  RecordData,
  RecordRow,
} from "@godmode/kernel";
import type { AppDatabase } from "../../db.js";
import {
  ensureRsiSchema,
  getRsiAutonomy,
  getRsiRun,
  listRsiCapabilityGaps,
  listRsiRuns,
  patchRsiAutonomy,
  rollbackRsiRun,
  runRsiCycle,
  type RsiAutonomyConfig,
} from "../../services/rsi-autonomy.js";
import type { HarnessComponentId } from "../../services/harness-components.js";
import {
  runHarnessLoop,
  type HarnessLoopCandidateInput,
} from "../../services/harness-loop.js";
import { getRsiRuntime } from "../../services/rsi-runtime.js";
import type { RecordAdapter, RecordQuery } from "../adapter-registry.js";

function record(
  def: ObjectTypeDef,
  id: string,
  data: Record<string, unknown>
): RecordRow {
  return { id, objectType: def.name, data: { id, ...data } };
}

function configRecordData(config: RsiAutonomyConfig): RecordData {
  return {
    mode: config.mode,
    kill_switch: config.killSwitch ? 1 : 0,
    max_runs_per_day: config.maxRunsPerDay,
    max_apply_per_run: config.maxApplyPerRun,
    allow_kinds: config.allowKinds,
    allow_harness_components: config.allowHarnessComponents,
    auto_build_gaps: config.autoBuildGaps ? 1 : 0,
    model_id: config.modelId,
    bench_suite_id: config.benchSuiteId,
    bench_regression_tolerance: config.benchRegressionTolerance,
    file_capability_issues: config.fileCapabilityIssues ? 1 : 0,
    schedule: config.schedule,
    last_run_at: config.lastRunAt,
  };
}

function autonomyRecord(db: AppDatabase, def: ObjectTypeDef): RecordRow {
  return record(def, "rsi", configRecordData(getRsiAutonomy(db)));
}

function configPatchFromRecord(data: RecordData): Partial<RsiAutonomyConfig> {
  const patch: Partial<RsiAutonomyConfig> = {};
  if (typeof data.mode === "string") patch.mode = data.mode as RsiAutonomyConfig["mode"];
  if (data.kill_switch !== undefined) patch.killSwitch = Boolean(data.kill_switch);
  if (data.max_runs_per_day !== undefined) {
    patch.maxRunsPerDay = Number(data.max_runs_per_day);
  }
  if (data.max_apply_per_run !== undefined) {
    patch.maxApplyPerRun = Number(data.max_apply_per_run);
  }
  if (Array.isArray(data.allow_kinds)) {
    patch.allowKinds = data.allow_kinds.filter(
      (value): value is RsiAutonomyConfig["allowKinds"][number] =>
        value === "memory" || value === "rule" || value === "skill"
    );
  }
  if (Array.isArray(data.allow_harness_components)) {
    patch.allowHarnessComponents = data.allow_harness_components.filter(
      (value): value is RsiAutonomyConfig["allowHarnessComponents"][number] =>
        value === "system_prompt" ||
        value === "guardrails" ||
        value === "memory" ||
        value === "skills" ||
        value === "tool_guidance" ||
        value === "scripts"
    );
  }
  if (data.auto_build_gaps !== undefined) {
    patch.autoBuildGaps = Boolean(data.auto_build_gaps);
  }
  if (data.model_id !== undefined) {
    patch.modelId = data.model_id ? String(data.model_id) : null;
  }
  if (data.bench_suite_id !== undefined) {
    patch.benchSuiteId = data.bench_suite_id
      ? String(data.bench_suite_id)
      : null;
  }
  if (data.bench_regression_tolerance !== undefined) {
    patch.benchRegressionTolerance = Number(data.bench_regression_tolerance);
  }
  if (data.file_capability_issues !== undefined) {
    patch.fileCapabilityIssues = Boolean(data.file_capability_issues);
  }
  if (data.schedule && typeof data.schedule === "object") {
    patch.schedule = data.schedule as RsiAutonomyConfig["schedule"];
  }
  return patch;
}

const rsiAutonomyAdapter: RecordAdapter = {
  id: "rsi_autonomy_service",
  get(db, def, id): RecordRow | null {
    return id === "rsi" ? autonomyRecord(db, def) : null;
  },
  update(db, def, id, data): RecordRow {
    if (id !== "rsi") throw new Error("RsiAutonomy is a singleton");
    patchRsiAutonomy(db, configPatchFromRecord(data));
    return autonomyRecord(db, def);
  },
  actions: {
    run_cycle: async (db, _def, id, input, ctx) => {
      if (id !== "rsi") throw new Error("RsiAutonomy is a singleton");
      const runtime = getRsiRuntime();
      if (!runtime?.llm) {
        throw new Error("RSI runtime is not ready");
      }
      return runRsiCycle(
        {
          db,
          llm: runtime.llm,
          tenantId: ctx.tenantId ?? null,
          bus: ctx.bus ?? runtime.bus,
          agentId:
            typeof input.agentId === "string" && input.agentId.trim()
              ? input.agentId.trim()
              : "intelligence",
          userId: ctx.userId ?? null,
          isAdmin: Boolean(ctx.isAdmin),
        },
        "manual"
      );
    },
    run_harness_loop: async (db, _def, id, input, ctx) => {
      if (id !== "rsi") throw new Error("RsiAutonomy is a singleton");
      const rawCandidates = Array.isArray(input.candidates)
        ? input.candidates
        : [];
      const candidates: HarnessLoopCandidateInput[] = rawCandidates
        .filter(
          (candidate): candidate is Record<string, unknown> =>
            candidate != null && typeof candidate === "object"
        )
        .map((candidate) => ({
          componentId: String(
            candidate.componentId ?? ""
          ) as HarnessComponentId,
          content: String(candidate.content ?? ""),
          ...(typeof candidate.title === "string"
            ? { title: candidate.title }
            : {}),
          ...(typeof candidate.description === "string"
            ? { description: candidate.description }
            : {}),
          ...(typeof candidate.targetId === "string"
            ? { targetId: candidate.targetId }
            : {}),
        }));
      return runHarnessLoop(db, {
        agentId:
          typeof input.agentId === "string" && input.agentId.trim()
            ? input.agentId.trim()
            : (ctx.agentId ?? "intelligence"),
        task: String(input.task ?? ""),
        ...(typeof input.gapId === "string" ? { gapId: input.gapId } : {}),
        ...(input.maxProbes != null
          ? { maxProbes: Number(input.maxProbes) }
          : {}),
        candidates,
      });
    },
  },
};

const rsiRunAdapter: RecordAdapter = {
  id: "rsi_run_service",
  list(db, def, query: RecordQuery): ListRecordsResult {
    ensureRsiSchema(db);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const rows = listRsiRuns(db, limit);
    return {
      objectType: def.name,
      records: rows.map((row) =>
        record(def, row.id, row as unknown as RecordData)
      ),
      total: rows.length,
    };
  },
  get(db, def, id): RecordRow | null {
    ensureRsiSchema(db);
    const row = getRsiRun(db, id);
    return row ? record(def, row.id, row as unknown as RecordData) : null;
  },
  actions: {
    rollback: (db, _def, id) => rollbackRsiRun(db, id),
  },
};

const rsiCapabilityGapAdapter: RecordAdapter = {
  id: "rsi_capability_gap_service",
  list(db, def, query): ListRecordsResult {
    ensureRsiSchema(db);
    const limit = Math.min(200, Math.max(1, Number(query.limit) || 50));
    const rows = listRsiCapabilityGaps(db, limit) as Array<
      Record<string, unknown>
    >;
    return {
      objectType: def.name,
      records: rows.map((row) =>
        record(def, String(row.id), row as unknown as RecordData)
      ),
      total: rows.length,
    };
  },
  get(db, def, id): RecordRow | null {
    ensureRsiSchema(db);
    const row = db
      .prepare(`SELECT * FROM ai_rsi_capability_gaps WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    return row ? record(def, String(row.id), row as RecordData) : null;
  },
  create(db, def, data): RecordRow {
    ensureRsiSchema(db);
    const id = typeof data.id === "string" && data.id ? data.id : randomUUID();
    const feature = String(data.feature ?? "").trim();
    const action = String(data.action ?? "").trim();
    if (!feature || !action) {
      throw new Error("Capability gap requires feature and action");
    }
    db.prepare(
      `INSERT INTO ai_rsi_capability_gaps (id, feature, action, detail, status)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      id,
      feature,
      action,
      String(data.detail ?? ""),
      String(data.status ?? "draft")
    );
    const row = db
      .prepare(`SELECT * FROM ai_rsi_capability_gaps WHERE id = ?`)
      .get(id) as Record<string, unknown>;
    return record(def, id, row as RecordData);
  },
};

export const rsiAdapters: RecordAdapter[] = [
  rsiAutonomyAdapter,
  rsiRunAdapter,
  rsiCapabilityGapAdapter,
];
