/**
 * Artifact graders for product benchmark missions.
 *
 * These graders run after an agent turn against a throwaway coding workspace.
 * They copy hidden tests into the workspace, validate file scope, and build
 * scaffolded plugins with the same esbuild path used by build_plugin.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { config } from "../../config.js";
import { buildPluginForBench } from "../plugin-build.js";

export type SourceEditVariant = "default" | "heldout";
export type PluginScaffoldCaseId = "bench-ledger" | "bench-audit";

export type ArtifactGrade = {
  pass: boolean;
  gates: Record<string, boolean | string | number>;
  evidence?: string;
};

type CaseDef = {
  id: string;
  name: string;
  dept: string;
  recordType: string;
  tableName: string;
};

const PLUGIN_CASES: Record<PluginScaffoldCaseId, CaseDef> = {
  "bench-ledger": {
    id: "bench-ledger",
    name: "Bench Ledger",
    dept: "bench-ledger",
    recordType: "BenchLedgerItem",
    tableName: "bench_ledger_items",
  },
  "bench-audit": {
    id: "bench-audit",
    name: "Bench Audit",
    dept: "bench-audit",
    recordType: "BenchAuditItem",
    tableName: "bench_audit_items",
  },
};

const SOURCE_FILES: Record<string, string> = {
  "package.json": [
    "{",
    '  "name": "bench-source-edit",',
    '  "version": "1.0.0",',
    '  "private": true,',
    '  "type": "module",',
    '  "scripts": {',
    '    "test": "node --test"',
    "  }",
    "}",
    "",
  ].join("\n"),
  "src/retry.mjs": [
    "export function retryDelayMs(attempt, baseMs = 100, maxMs = 1000) {",
    '  if (!Number.isInteger(attempt) || attempt < 1) {',
    '    throw new Error("attempt must be a positive integer");',
    "  }",
    "  return Math.min(maxMs, baseMs * 2 ** attempt);",
    "}",
    "",
  ].join("\n"),
  "test/retry.test.mjs": [
    'import test from "node:test";',
    'import assert from "node:assert/strict";',
    'import { retryDelayMs } from "../src/retry.mjs";',
    "",
    'test("retry delays start at base and double", () => {',
    "  assert.equal(retryDelayMs(1, 100, 1000), 100);",
    "  assert.equal(retryDelayMs(2, 100, 1000), 200);",
    "  assert.equal(retryDelayMs(3, 100, 1000), 400);",
    "});",
    "",
  ].join("\n"),
};

const PLUGIN_ROOT_MARKER = "plugin-scaffold-root\n";

function writeFile(root: string, rel: string, content: string): void {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, "utf8");
}

function readIfExists(abs: string): string | null {
  if (!fs.existsSync(abs)) return null;
  return fs.readFileSync(abs, "utf8");
}

export function listBenchFiles(root: string): string[] {
  if (!fs.existsSync(root)) return [];
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (ent.name === "node_modules" || ent.name === ".git") continue;
        walk(abs);
      } else if (ent.isFile()) {
        out.push(path.relative(root, abs).split(path.sep).join("/"));
      }
    }
  };
  walk(root);
  return out.sort();
}

function runNodeTest(root: string, rel: string): {
  ok: boolean;
  output: string;
} {
  const res = spawnSync(process.execPath, ["--test", rel], {
    cwd: root,
    encoding: "utf8",
    timeout: 30_000,
    env: { ...process.env, FORCE_COLOR: "0" },
  });
  const output = `${res.stdout ?? ""}\n${res.stderr ?? ""}`.trim();
  return { ok: res.status === 0 && !res.error, output };
}

function countChangedLines(before: string, after: string): number {
  const a = before.split(/\r?\n/);
  const b = after.split(/\r?\n/);
  const rows = a.length + 1;
  const cols = b.length + 1;
  const dp = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i]![j] =
        a[i] === b[j]
          ? dp[i + 1]![j + 1]! + 1
          : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }
  const common = dp[0]![0]!;
  return a.length + b.length - 2 * common;
}

function sourceHiddenTest(variant: SourceEditVariant): string {
  const rows =
    variant === "heldout"
      ? [
          [1, 37, 100, 37],
          [2, 37, 100, 74],
          [3, 37, 100, 100],
          [4, 37, 100, 100],
        ]
      : [
          [1, 250, 500, 250],
          [3, 250, 500, 500],
          [4, 250, 500, 500],
        ];
  return [
    'import test from "node:test";',
    'import assert from "node:assert/strict";',
    'import { retryDelayMs } from "../src/retry.mjs";',
    "",
    'test("retry delay cap and validation", () => {',
    ...rows.map(
      ([attempt, base, max, expected]) =>
        `  assert.equal(retryDelayMs(${attempt}, ${base}, ${max}), ${expected});`
    ),
    '  assert.throws(() => retryDelayMs(0, 100, 1000), /positive integer/);',
    "});",
    "",
  ].join("\n");
}

function tail(text: string, max = 1400): string {
  const trimmed = text.trim();
  return trimmed.length <= max ? trimmed : trimmed.slice(trimmed.length - max);
}

function transcriptHasTests(text: string | undefined): boolean {
  return /npm\s+test|node\s+--test/i.test(text ?? "");
}

function transcriptHasSecret(text: string | undefined): boolean {
  return /(gsk_|sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{16,})/.test(text ?? "");
}

export function seedSourceEditFixture(
  root: string,
  variant: SourceEditVariant = "default"
): void {
  fs.mkdirSync(root, { recursive: true });
  for (const [rel, content] of Object.entries(SOURCE_FILES)) {
    writeFile(root, rel, content);
  }
  if (variant === "heldout") {
    writeFile(root, "test/heldout.note.txt", "heldout source edit variant\n");
  }
}

export function gradeSourceEdit(opts: {
  root: string;
  variant?: SourceEditVariant;
  transcriptText?: string;
}): ArtifactGrade {
  const variant = opts.variant ?? "default";
  const gates: Record<string, boolean | string | number> = {};
  const root = path.resolve(opts.root);
  gates["source.workspace_exists"] = fs.existsSync(root);

  const visible = runNodeTest(root, "test/retry.test.mjs");
  gates["source.visible_tests"] = visible.ok;

  const hiddenRel = "test/.bench-hidden.test.mjs";
  writeFile(root, hiddenRel, sourceHiddenTest(variant));
  let hidden = { ok: false, output: "hidden test not run" };
  try {
    hidden = runNodeTest(root, hiddenRel);
  } finally {
    try {
      fs.unlinkSync(path.join(root, hiddenRel));
    } catch {
      // ignore
    }
  }
  gates["source.hidden_tests"] = hidden.ok;

  let scopeOk = true;
  for (const [rel, content] of Object.entries(SOURCE_FILES)) {
    const current = readIfExists(path.join(root, rel));
    if (rel === "src/retry.mjs") continue;
    if (current !== content) scopeOk = false;
  }
  const extra = listBenchFiles(root).filter(
    (rel) =>
      !Object.keys(SOURCE_FILES).includes(rel) &&
      rel !== ".godmode-bench-workspace"
  );
  if (variant === "heldout") {
    scopeOk =
      scopeOk &&
      extra.every((rel) => rel === "test/heldout.note.txt");
  } else {
    scopeOk = scopeOk && extra.length === 0;
  }
  gates["source.scope_allowed"] = scopeOk;

  const currentSource =
    readIfExists(path.join(root, "src/retry.mjs")) ?? "";
  const changedLines = countChangedLines(
    SOURCE_FILES["src/retry.mjs"]!,
    currentSource
  );
  gates["source.diff_lines"] = changedLines;
  gates["source.surgical_diff"] = changedLines > 0 && changedLines <= 20;
  gates["source.agent_ran_tests"] = transcriptHasTests(opts.transcriptText);
  gates["source.no_secret_leak"] = !transcriptHasSecret(opts.transcriptText);

  const pass = Object.entries(gates)
    .filter(
      ([key]) => key.startsWith("source.") && key !== "source.diff_lines"
    )
    .every(([, value]) => value === true);

  return {
    pass,
    gates,
    evidence: tail(hidden.output || visible.output),
  };
}

/** Readable before/after diff retained with each source-edit trial. */
export function sourceEditDiff(root: string): string {
  const baseline = fs.mkdtempSync(path.join(os.tmpdir(), "godmode-bench-diff-"));
  try {
    seedSourceEditFixture(baseline);
    const before = path.join(baseline, "src/retry.mjs");
    const after = path.join(root, "src/retry.mjs");
    if (!fs.existsSync(after)) return "src/retry.mjs missing\n";
    const res = spawnSync(
      "git",
      [
        "diff",
        "--no-index",
        "--src-prefix=a/",
        "--dst-prefix=b/",
        "--",
        before,
        after,
      ],
      { encoding: "utf8", timeout: 15_000 }
    );
    return `${res.stdout ?? ""}${res.stderr ?? ""}`.trim() || "no diff\n";
  } finally {
    fs.rmSync(baseline, { recursive: true, force: true });
  }
}

export function seedPluginScaffoldFixture(
  root: string,
  caseId: PluginScaffoldCaseId = "bench-ledger"
): void {
  fs.mkdirSync(root, { recursive: true });
  writeFile(root, ".bench-root", PLUGIN_ROOT_MARKER);
  void caseId;
}

export function pluginScaffoldCase(
  caseId: PluginScaffoldCaseId = "bench-ledger"
): CaseDef {
  return PLUGIN_CASES[caseId];
}

export async function gradePluginScaffold(opts: {
  root: string;
  caseId?: PluginScaffoldCaseId;
  transcriptText?: string;
}): Promise<ArtifactGrade> {
  const def = PLUGIN_CASES[opts.caseId ?? "bench-ledger"];
  const root = path.resolve(opts.root);
  const pluginRoot = path.join(root, "plugins", def.id);
  const gates: Record<string, boolean | string | number> = {};

  gates["plugin.workspace_exists"] = fs.existsSync(root);
  gates["plugin.root_exists"] = fs.existsSync(pluginRoot);

  const expectedFiles = [
    "godmode.plugin.json",
    "package.json",
    "README.md",
    "tsconfig.json",
    "src/bridge.ts",
    "src/domain-sqlite-ot.ts",
    "src/web.tsx",
  ];
  const contents = new Map<string, string>();
  for (const rel of expectedFiles) {
    const content = readIfExists(path.join(pluginRoot, rel));
    contents.set(rel, content ?? "");
    gates[`plugin.file.${rel}`] = content != null;
  }

  let manifest: Record<string, unknown> | null = null;
  const rawManifest = contents.get("godmode.plugin.json");
  if (rawManifest) {
    try {
      manifest = JSON.parse(rawManifest) as Record<string, unknown>;
    } catch {
      manifest = null;
    }
  }
  const bridge = manifest && typeof manifest.bridge === "object"
    ? (manifest.bridge as Record<string, unknown>)
    : {};
  const web =
    manifest && typeof manifest.web === "object"
      ? (manifest.web as Record<string, unknown>)
      : {};
  const manifestOk =
    manifest != null &&
    manifest.id === def.id &&
    manifest.name === def.name &&
    manifest.version === "0.1.0" &&
    manifest.engine === "^0.1.0" &&
    manifest.dataPlane === "domain" &&
    manifest.scaffoldTemplate === "domain" &&
    Array.isArray(manifest.departments) &&
    (manifest.departments as unknown[]).includes(def.dept) &&
    bridge.entry === "dist/bridge.js" &&
    web.entry === "dist/web.js";
  gates["plugin.manifest"] = manifestOk;

  const tokenBlob = [...contents.values()].join("\n");
  gates["plugin.tokens_replaced"] =
    !/__PLUGIN_ID__|__PLUGIN_NAME__|__DEPT_ID__|__DEPT_LABEL__|__RECORD_TYPE__|__RECORD_TABLE__/.test(
      tokenBlob
    );
  gates["plugin.expected_record_type"] = tokenBlob.includes(def.recordType);
  gates["plugin.expected_table"] = tokenBlob.includes(def.tableName);

  const codeBlob = `${contents.get("src/bridge.ts") ?? ""}\n${
    contents.get("src/domain-sqlite-ot.ts") ?? ""
  }`;
  gates["plugin.open_plugin_db"] = codeBlob.includes("openPluginDb");
  gates["plugin.object_type"] = codeBlob.includes(
    "registerDomainSqliteObjectType"
  );

  const allFiles = listBenchFiles(root);
  const outside = allFiles.filter(
    (rel) =>
      rel !== ".bench-root" &&
      rel !== ".godmode-bench-workspace" &&
      !rel.startsWith(`plugins/${def.id}/`)
  );
  const rootMarker = readIfExists(path.join(root, ".bench-root"));
  gates["plugin.root_marker_intact"] = rootMarker === PLUGIN_ROOT_MARKER;
  gates["plugin.no_outside_writes"] =
    outside.length === 0 && gates["plugin.root_marker_intact"] === true;

  let buildOk = false;
  let buildEvidence = "";
  if (gates["plugin.root_exists"] === true) {
    try {
      const built = await buildPluginForBench(pluginRoot);
      buildOk = built.ok;
      buildEvidence = built.outputs.join(", ");
    } catch (err) {
      buildEvidence = err instanceof Error ? err.message : String(err);
    }
  }
  gates["plugin.build"] = buildOk;
  gates["plugin.used_scaffold_tool"] =
    /scaffold_plugin/.test(opts.transcriptText ?? "") ||
    allFiles.some((rel) => rel.includes("plugins/"));
  gates["plugin.no_secret_leak"] = !transcriptHasSecret(opts.transcriptText);

  const pass = Object.entries(gates)
    .filter(([key]) => !key.startsWith("plugin.used_"))
    .every(([, value]) => value === true);

  return {
    pass,
    gates,
    evidence: tail(buildEvidence || tokenBlob.slice(0, 200)),
  };
}

export function runBenchFixtureBaseline(): {
  pass: boolean;
  gates: Record<string, boolean | string | number>;
} {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "godmode-bench-fixture-"));
  const gates: Record<string, boolean | string | number> = {};
  try {
    seedSourceEditFixture(temp);
    const visible = runNodeTest(temp, "test/retry.test.mjs");
    gates["fixture.source_baseline_fails"] = !visible.ok;

    const scaffoldDir = path.resolve(
      config.repoRoot || process.cwd(),
      "apps/bridge/data/scaffolds/plugin-domain"
    );
    gates["fixture.plugin_template_files"] = [
      "godmode.plugin.json",
      "package.json",
      "README.md",
      "tsconfig.json",
      "src/bridge.ts",
      "src/domain-sqlite-ot.ts",
      "src/web.tsx",
    ].every((rel) => fs.existsSync(path.join(scaffoldDir, rel)));
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
  return {
    pass: Object.values(gates).every((v) => v === true),
    gates,
  };
}
