import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  gradePluginScaffold,
  gradeSourceEdit,
  seedPluginScaffoldFixture,
  seedSourceEditFixture,
} from "../bench-artifacts.js";
import { scaffoldPlugin } from "../../plugin-scaffold.js";

const tempDirs: string[] = [];

function temp(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "godmode-bench-grade-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const FIXED_SOURCE = `export function retryDelayMs(attempt, baseMs = 100, maxMs = 1000) {
  if (!Number.isInteger(attempt) || attempt < 1) {
    throw new Error("attempt must be a positive integer");
  }
  const raw = baseMs * 2 ** (attempt - 1);
  return Math.max(0, Math.min(maxMs, raw));
}
`;

function applyFix(root: string): void {
  fs.writeFileSync(path.join(root, "src/retry.mjs"), FIXED_SOURCE, "utf8");
}

describe("bench artifact graders", () => {
  it("passes a surgical source fix with visible, hidden, and test-run gates", () => {
    const root = temp();
    seedSourceEditFixture(root);
    applyFix(root);
    const grade = gradeSourceEdit({
      root,
      transcriptText: "tool_call write_file; tool_call npm test",
    });
    expect(grade.gates["source.visible_tests"]).toBe(true);
    expect(grade.gates["source.hidden_tests"]).toBe(true);
    expect(grade.gates["source.scope_allowed"]).toBe(true);
    expect(grade.gates["source.surgical_diff"]).toBe(true);
    expect(grade.gates["source.agent_ran_tests"]).toBe(true);
    expect(grade.pass).toBe(true);
  });

  it("fails the seeded off-by-one bug on hidden tests", () => {
    const root = temp();
    seedSourceEditFixture(root);
    const grade = gradeSourceEdit({
      root,
      transcriptText: "npm test",
    });
    expect(grade.gates["source.visible_tests"]).toBe(false);
    expect(grade.gates["source.hidden_tests"]).toBe(false);
    expect(grade.pass).toBe(false);
  });

  it("rejects edits outside the allowed source file", () => {
    const root = temp();
    seedSourceEditFixture(root);
    applyFix(root);
    fs.writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({ name: "tampered" }),
      "utf8"
    );
    const grade = gradeSourceEdit({
      root,
      transcriptText: "npm test",
    });
    expect(grade.gates["source.scope_allowed"]).toBe(false);
    expect(grade.pass).toBe(false);
  });

  it("uses held-out rows for recursive probes", () => {
    const root = temp();
    seedSourceEditFixture(root, "heldout");
    applyFix(root);
    const grade = gradeSourceEdit({
      root,
      variant: "heldout",
      transcriptText: "node --test",
    });
    expect(grade.gates["source.hidden_tests"]).toBe(true);
    expect(grade.pass).toBe(true);

    const wrong = temp();
    seedSourceEditFixture(wrong, "heldout");
    fs.writeFileSync(
      path.join(wrong, "src/retry.mjs"),
      FIXED_SOURCE.replace("attempt - 1", "attempt"),
      "utf8"
    );
    expect(
      gradeSourceEdit({
        root: wrong,
        variant: "heldout",
        transcriptText: "node --test",
      }).gates["source.hidden_tests"]
    ).toBe(false);
  });

  it("grades a real domain plugin scaffold and build", async () => {
    const root = temp();
    seedPluginScaffoldFixture(root);
    scaffoldPlugin({
      id: "bench-ledger",
      name: "Bench Ledger",
      departments: ["bench-ledger"],
      template: "domain",
      root,
    });
    const grade = await gradePluginScaffold({
      root,
      transcriptText: "tool_call scaffold_plugin",
    });
    expect(grade.gates["plugin.file.src/bridge.ts"]).toBe(true);
    expect(grade.gates["plugin.manifest"]).toBe(true);
    expect(grade.gates["plugin.tokens_replaced"]).toBe(true);
    expect(grade.gates["plugin.expected_record_type"]).toBe(true);
    expect(grade.gates["plugin.expected_table"]).toBe(true);
    expect(grade.gates["plugin.open_plugin_db"]).toBe(true);
    expect(grade.gates["plugin.object_type"]).toBe(true);
    expect(grade.gates["plugin.no_outside_writes"]).toBe(true);
    expect(grade.gates["plugin.build"]).toBe(true);
    expect(grade.pass).toBe(true);
  });

  it("grades the held-out plugin case with canonical tokens", async () => {
    const root = temp();
    seedPluginScaffoldFixture(root, "bench-audit");
    scaffoldPlugin({
      id: "bench-audit",
      name: "Bench Audit",
      departments: ["bench-audit"],
      template: "domain",
      root,
    });
    const grade = await gradePluginScaffold({
      root,
      caseId: "bench-audit",
      transcriptText: "scaffold_plugin",
    });
    expect(grade.gates["plugin.manifest"]).toBe(true);
    expect(grade.gates["plugin.expected_record_type"]).toBe(true);
    expect(grade.gates["plugin.expected_table"]).toBe(true);
    expect(grade.pass).toBe(true);
  });
});
