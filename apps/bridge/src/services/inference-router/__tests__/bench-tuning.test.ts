import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AppDatabase } from "../../../db.js";
import {
  appendBenchTuningLedger,
  proposalsFromBenchFailures,
  rollbackBenchTuningProposals,
  stageBenchTuningProposals,
} from "../bench-tuning.js";
import {
  createReflectionProposal,
  listReflectionProposals,
} from "../../reflection-proposals.js";

describe("bench-tuning", () => {
  let db: Database.Database;
  let tmp: string;

  beforeEach(() => {
    db = new Database(":memory:");
    db.exec(`
      CREATE TABLE ai_reflection_proposals (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        target_id TEXT,
        action TEXT NOT NULL,
        payload_json TEXT NOT NULL DEFAULT '{}',
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "godmode-bench-tuning-"));
  });

  afterEach(() => {
    db.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("maps source and plugin failures to reviewable proposal kinds", () => {
    const proposals = proposalsFromBenchFailures([
      {
        suiteId: "dogfood-source-edit",
        skillId: "coding.edit",
        failedGates: ["source.hidden_tests"],
      },
      {
        suiteId: "dogfood-plugin-scaffold",
        skillId: "plugin.scaffold",
        failedGates: ["plugin.expected_record_type"],
        transcriptExcerpt: "build_plugin with plugins/bench-ledger",
      },
    ]);
    expect(proposals.map((p) => p.kind)).toEqual([
      "user_memory",
      "rule",
      "user_memory",
      "rule",
      "skill",
    ]);
    expect(proposals.every((p) => p.action === "update")).toBe(true);
    expect(JSON.stringify(proposals)).toContain("ObjectType and table name");
    expect(JSON.stringify(proposals)).toContain("absolute pluginRoot");
  });

  it("stages pending proposals once and rolls back only bench proposals", () => {
    const typedDb = db as unknown as AppDatabase;
    const failures = [
      {
        suiteId: "dogfood-plugin-scaffold",
        skillId: "plugin.scaffold",
        failedGates: ["plugin.build"],
      },
    ];
    const first = stageBenchTuningProposals(typedDb, { failures });
    const second = stageBenchTuningProposals(typedDb, { failures });
    expect(first).toHaveLength(3);
    expect(second).toHaveLength(0);

    const otherId = createReflectionProposal(typedDb, {
      agentId: "intelligence",
      kind: "memory",
      targetId: "human-authored.memory",
      action: "update",
      payload: { text: "Keep me" },
    });
    expect(
      listReflectionProposals(typedDb, "intelligence", "pending")
    ).toHaveLength(4);
    expect(rollbackBenchTuningProposals(typedDb)).toBe(3);
    const remaining = listReflectionProposals(
      typedDb,
      "intelligence",
      "pending"
    );
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe(otherId);
  });

  it("appends held-out and rollback evidence to a JSON ledger", () => {
    const file = appendBenchTuningLedger({
      evidenceDir: path.join(tmp, "bench"),
      phase: "heldout",
      failures: [],
      proposals: [{ id: "p1", kind: "rule", targetId: "bench-tuning.rule.one" }],
      heldOut: { sourceVariant: "heldout", passRate: 1 },
    });
    const entries = JSON.parse(fs.readFileSync(file, "utf8")) as Array<
      Record<string, unknown>
    >;
    expect(entries).toHaveLength(1);
    expect(entries[0].phase).toBe("heldout");
    expect(entries[0].heldOut).toEqual({
      sourceVariant: "heldout",
      passRate: 1,
    });
  });
});
