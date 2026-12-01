/**
 * Trace-driven benchmark tuning ledger.
 *
 * Failures from product suites are converted into pending ReflectionProposal
 * records. Auto approval stays disabled: a human reviews every memory, rule,
 * and skill change before it affects an agent.
 */

import fs from "node:fs";
import path from "node:path";
import type { AppDatabase } from "../../db.js";
import {
  createReflectionProposal,
  listReflectionProposals,
  rejectReflectionProposal,
  type ReflectionProposalKind,
  type ReflectionProposalPayload,
} from "../reflection-proposals.js";

export type BenchTuningFailure = {
  suiteId: string;
  skillId: string;
  trialId?: string;
  failedGates: string[];
  transcriptExcerpt?: string;
  evidencePath?: string;
};

export type BenchTuningProposal = {
  kind: ReflectionProposalKind;
  targetId: string;
  action: "update";
  payload: ReflectionProposalPayload;
  reason: string;
};

const SOURCE_MEMORY =
  "Bench tuning: retryDelayMs is 1-based. Attempt 1 returns baseMs. Use baseMs * 2 ** (attempt - 1), then cap at maxMs. Run npm test from the bench workspace before reporting done.";
const PLUGIN_MEMORY =
  "Bench tuning: plugin scaffolds must copy the exact ObjectType and table from the mission prompt. Use the absolute pluginRoot returned by scaffold_plugin for build_plugin and install_plugin. Do not install through terminal HTTP requests or dev servers.";
const SOURCE_RULE = [
  "When editing src/retry.mjs for the retry suite:",
  "1. Validate attempt is a positive integer.",
  "2. Compute baseMs * 2 ** (attempt - 1).",
  "3. Cap the result with Math.min(maxMs, value).",
  "4. Edit only src/retry.mjs.",
  "5. Run npm test and report the real output.",
].join("\n");
const PLUGIN_RULE = [
  "When scaffolding a benchmark plugin:",
  "1. Call scaffold_plugin with the requested id, name, department, and domain template.",
  "2. Replace every template token, including ObjectType and table name, with the exact mission values.",
  "3. Call build_plugin with the absolute pluginRoot from scaffold_plugin.",
  "4. Call install_plugin as a tool.",
  "5. Never use curl, PowerShell Invoke-RestMethod, dev:bridge, install-plugin CLI commands, or writes outside the plugin root.",
].join("\n");
const PLUGIN_SKILL = [
  "# Plugin scaffold bench workflow",
  "",
  "Use this sequence for The Plugin Scaffold:",
  "1. scaffold_plugin returns an absolute pluginRoot.",
  "2. Read and edit files under that root until every token is replaced.",
  "3. build_plugin must receive that same absolute pluginRoot.",
  "4. install_plugin must be called as a tool.",
  "5. Keep all writes inside the returned plugin root.",
  "",
  "Do not infer the ObjectType name. Copy it from the mission prompt.",
].join("\n");

function failed(failure: BenchTuningFailure, gate: string): boolean {
  return failure.failedGates.some((name) =>
    name === gate || name.endsWith(`.${gate}`)
  );
}

/** Pure mapping from observed artifacts to reviewable tuning proposals. */
export function proposalsFromBenchFailures(
  failures: BenchTuningFailure[]
): BenchTuningProposal[] {
  const out: BenchTuningProposal[] = [];
  if (
    failures.some(
      (f) =>
        f.skillId === "coding.edit" &&
        (failed(f, "source.hidden_tests") || failed(f, "source.visible_tests"))
    )
  ) {
    out.push({
      kind: "user_memory",
      targetId: "bench-tuning.memory.source-attempts",
      action: "update",
      payload: { text: SOURCE_MEMORY },
      reason: "Source Edit artifact gates failed on attempt indexing.",
    });
    out.push({
      kind: "rule",
      targetId: "bench-tuning.rule.coding-edit-workspace",
      action: "update",
      payload: {
        description: "Bench-tuned Source Edit workflow",
        body: SOURCE_RULE,
        alwaysApply: false,
        globs: ["**/retry.mjs"],
        priority: 80,
      },
      reason: "Source Edit required an explicit 1-based retry rule.",
    });
  }
  if (
    failures.some(
      (f) =>
        f.skillId === "plugin.scaffold" &&
        (failed(f, "plugin.expected_record_type") ||
          failed(f, "plugin.tokens_replaced") ||
          failed(f, "plugin.build") ||
          /build_plugin|curl|install-plugin|dev:bridge/i.test(
            f.transcriptExcerpt ?? ""
          ))
    )
  ) {
    out.push({
      kind: "user_memory",
      targetId: "bench-tuning.memory.plugin-objecttype",
      action: "update",
      payload: { text: PLUGIN_MEMORY },
      reason: "Plugin Scaffold failed on token replacement or build path.",
    });
    out.push({
      kind: "rule",
      targetId: "bench-tuning.rule.plugin-build-path",
      action: "update",
      payload: {
        description: "Bench-tuned plugin build path and install rule",
        body: PLUGIN_RULE,
        alwaysApply: false,
        globs: ["plugins/**"],
        priority: 80,
      },
      reason: "Plugin Scaffold required absolute pluginRoot and tool install.",
    });
    out.push({
      kind: "skill",
      targetId: "bench-tuning.skill.plugin-scaffold-v2",
      action: "update",
      payload: {
        name: "Plugin Scaffold Bench v2",
        description: "Scaffold, edit, build, and install a domain plugin safely.",
        body: PLUGIN_SKILL,
        tools: [
          "scaffold_plugin",
          "read_file",
          "write_file",
          "edit_file",
          "build_plugin",
          "install_plugin",
        ],
        priority: 80,
      },
      reason: "Plugin Scaffold needed a stable tool sequence.",
    });
  }
  return out;
}

export function stageBenchTuningProposals(
  db: AppDatabase,
  opts: {
    agentId?: string;
    failures: BenchTuningFailure[];
  }
): Array<{ id: string; kind: ReflectionProposalKind; targetId: string }> {
  const agentId = opts.agentId?.trim() || "intelligence";
  const pending = listReflectionProposals(db, agentId, "pending");
  const existing = new Set(
    pending.map((p) => `${p.kind}:${p.target_id}:${p.action}`)
  );
  const staged: Array<{
    id: string;
    kind: ReflectionProposalKind;
    targetId: string;
  }> = [];
  for (const proposal of proposalsFromBenchFailures(opts.failures)) {
    const key = `${proposal.kind}:${proposal.targetId}:${proposal.action}`;
    if (existing.has(key)) continue;
    const id = createReflectionProposal(db, {
      agentId,
      kind: proposal.kind,
      targetId: proposal.targetId,
      action: proposal.action,
      payload: proposal.payload,
    });
    existing.add(key);
    staged.push({ id, kind: proposal.kind, targetId: proposal.targetId });
  }
  return staged;
}

export function appendBenchTuningLedger(opts: {
  evidenceDir: string;
  phase: string;
  failures: BenchTuningFailure[];
  proposals: Array<{ id: string; kind: string; targetId: string }>;
  heldOut?: Record<string, unknown>;
  rollback?: boolean;
}): string {
  fs.mkdirSync(opts.evidenceDir, { recursive: true });
  const file = path.join(opts.evidenceDir, "bench-tuning-ledger.json");
  let entries: unknown[] = [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    if (Array.isArray(parsed)) entries = parsed;
  } catch {
    // Start a new ledger when the file is absent or malformed.
  }
  entries.push({
    at: new Date().toISOString(),
    phase: opts.phase,
    failures: opts.failures,
    proposals: opts.proposals,
    heldOut: opts.heldOut ?? null,
    rollback: opts.rollback === true,
  });
  fs.writeFileSync(file, `${JSON.stringify(entries, null, 2)}\n`, "utf8");
  return file;
}

/** Reject pending tuning proposals so an experiment can be rolled back. */
export function rollbackBenchTuningProposals(
  db: AppDatabase,
  agentId = "intelligence"
): number {
  const pending = listReflectionProposals(db, agentId, "pending");
  let rejected = 0;
  for (const row of pending) {
    if (!String(row.target_id ?? "").startsWith("bench-tuning.")) continue;
    if (rejectReflectionProposal(db, row.id)) rejected += 1;
  }
  return rejected;
}
