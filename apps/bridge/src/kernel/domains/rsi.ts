import type { ActionDef } from "@godmode/kernel";
import type { BuiltinSpec } from "./shared.js";
import { READ_PERMISSIONS, WRITE_PERMISSIONS } from "./shared.js";

const ownerRoles = ["owner", "intelligence"] as const;
const emptyInput = { type: "object", additionalProperties: false };

const RSI_AUTONOMY_ACTIONS: ActionDef[] = [
  {
    name: "run_cycle",
    label: "Run RSI Cycle",
    target: "record",
    effect: "external",
    execution: "sync",
    roles: [...ownerRoles],
    confirmation: { required: true },
    idempotency: { required: true },
    inputSchema: {
      type: "object",
      properties: { agentId: { type: "string" } },
      additionalProperties: false,
    },
  },
];

const RSI_RUN_ACTIONS: ActionDef[] = [
  {
    name: "rollback",
    label: "Rollback Run",
    target: "record",
    effect: "destructive",
    execution: "sync",
    roles: [...ownerRoles],
    confirmation: { required: true },
    idempotency: { required: true },
    inputSchema: emptyInput,
  },
];

export const RSI_SPECS: BuiltinSpec[] = [
  {
    name: "RsiAutonomy",
    label: "RSI Autonomy",
    module: "automation",
    id: "rsi_autonomy_service",
    table: "ai_settings",
    scope: "tenant",
    fields: [
      "id",
      "mode",
      ["kill_switch", "Check"],
      ["max_runs_per_day", "Int"],
      ["max_apply_per_run", "Int"],
      ["allow_kinds", "JSON"],
      "model_id",
      "bench_suite_id",
      ["bench_regression_tolerance", "Float"],
      ["file_capability_issues", "Check"],
      ["schedule", "JSON"],
      "last_run_at",
    ],
    writable: [
      "mode",
      "kill_switch",
      "max_runs_per_day",
      "max_apply_per_run",
      "allow_kinds",
      "model_id",
      "bench_suite_id",
      "bench_regression_tolerance",
      "file_capability_issues",
      "schedule",
    ],
    required: ["mode"],
    operations: ["get", "update"],
    actions: RSI_AUTONOMY_ACTIONS,
    permissions: WRITE_PERMISSIONS,
  },
  {
    name: "RsiRun",
    label: "RSI Run",
    module: "automation",
    id: "rsi_run_service",
    table: "ai_rsi_runs",
    scope: "tenant",
    defaultSort: "started_at",
    fields: [
      "id",
      "mode",
      "trigger",
      "status",
      "started_at",
      "finished_at",
      ["proposal_count", "Int"],
      ["applied_count", "Int"],
      ["summary_json", "JSON"],
      "error",
      "rolled_back_at",
    ],
    operations: ["list", "get"],
    actions: RSI_RUN_ACTIONS,
    permissions: READ_PERMISSIONS,
  },
  {
    name: "RsiCapabilityGap",
    label: "RSI Capability Gap",
    module: "automation",
    id: "rsi_capability_gap_service",
    table: "ai_rsi_capability_gaps",
    scope: "tenant",
    defaultSort: "created_at",
    fields: [
      "id",
      "feature",
      "action",
      "detail",
      "status",
      ["issue_number", "Int"],
      "issue_url",
      "error",
      "created_at",
    ],
    writable: ["feature", "action", "detail", "status"],
    required: ["feature", "action"],
    operations: ["list", "get", "create"],
    permissions: WRITE_PERMISSIONS,
  },
];
