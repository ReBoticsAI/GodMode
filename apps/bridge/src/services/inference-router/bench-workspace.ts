/**
 * Fresh, isolated coding workspaces for product benchmark trials.
 * Workspaces live under the resolved coding root and remain in gitignored
 * artifacts so failed trials can be inspected after the run.
 */

import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { resolveCodingRoot, resolveUnderBase } from "../coding/fs-tools.js";
import {
  seedPluginScaffoldFixture,
  seedSourceEditFixture,
  type PluginScaffoldCaseId,
  type SourceEditVariant,
} from "./bench-artifacts.js";

export type BenchWorkspaceKind = "source-edit" | "plugin-scaffold";

export const BENCH_WORKSPACE_MARKER = ".godmode-bench-workspace";
const BENCH_WORKSPACE_TOKEN = randomUUID();

export type BenchWorkspace = {
  /** Absolute workspace path. */
  root: string;
  /** Path relative to the coding root, safe for coding tools. */
  relativePath: string;
  /** Absolute artifact directory retained for evidence. */
  artifactDir: string;
  /** Artifact directory relative to the coding root. */
  evidencePath: string;
};

/**
 * Keep trial directories short enough for Windows child-process cwd paths.
 * Full ids stay in the workspace marker and bench records.
 */
function shortSegment(prefix: string, value: string): string {
  const digest = createHash("sha1").update(value).digest("hex").slice(0, 12);
  return `${prefix}-${digest}`;
}

export function createBenchWorkspace(opts: {
  tenantId?: string | null;
  benchRunId: string;
  suiteId: string;
  trialId: string;
  kind: BenchWorkspaceKind;
  variant?: SourceEditVariant;
  caseId?: PluginScaffoldCaseId;
}): BenchWorkspace {
  const codingRoot = resolveCodingRoot({ tenantId: opts.tenantId });
  const artifactDir = path.join(
    codingRoot,
    "artifacts",
    "agent-bench",
    shortSegment("run", opts.benchRunId),
    shortSegment("suite", opts.suiteId),
    shortSegment("trial", opts.trialId)
  );
  const root = path.join(artifactDir, "workspace");
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(
    path.join(root, BENCH_WORKSPACE_MARKER),
    JSON.stringify({
      version: 1,
      token: BENCH_WORKSPACE_TOKEN,
      benchRunId: opts.benchRunId,
      suiteId: opts.suiteId,
      trialId: opts.trialId,
      createdAt: new Date().toISOString(),
    }),
    "utf8"
  );

  if (opts.kind === "source-edit") {
    seedSourceEditFixture(root, opts.variant ?? "default");
  } else {
    seedPluginScaffoldFixture(root, opts.caseId ?? "bench-ledger");
  }

  const toRelative = (abs: string): string =>
    path.relative(codingRoot, abs).split(path.sep).join("/");
  return {
    root,
    relativePath: toRelative(root),
    artifactDir,
    evidencePath: toRelative(artifactDir),
  };
}

const BENCH_TERMINAL_DENY = [
  /\bdev:bridge\b/i,
  /\bnpm(?:\.cmd)?\s+run\s+dev\b/i,
  /--install-plugin\b/i,
  /\binstall_plugin\b/i,
  /\btsx\s+watch\b/i,
  /\bvite\b/i,
  /\bconcurrently\b/i,
  /\bpm2\b/i,
  /\bnohup\b/i,
];

function insideBenchWorkspace(abs: string): boolean {
  let dir = path.resolve(abs);
  for (;;) {
    if (fs.existsSync(path.join(dir, BENCH_WORKSPACE_MARKER))) return true;
    const parent = path.dirname(dir);
    if (parent === dir) return false;
    dir = parent;
  }
}

/** Keep benchmark terminal calls from restarting or mutating the host app. */
export function assertBenchTerminalCommandAllowed(
  cwd: string,
  command: string
): void {
  if (!insideBenchWorkspace(cwd)) return;
  const normalized = String(command ?? "").replace(/\s+/g, " ").trim();
  if (BENCH_TERMINAL_DENY.some((re) => re.test(normalized))) {
    throw new Error(
      "Benchmark terminal commands may not start dev servers or install plugins. " +
        "Use scaffold_plugin, build_plugin, and local file edits only."
    );
  }
}

/**
 * Keep benchmark plugin paths inside the trial workspace. Plugin build and
 * install normally use `codingFsOpts(ctx).root`, but a model can pass an
 * explicit path or use an override that resolves to the live repo. Fail closed
 * before any build, install, or kernel activation touches the host app.
 */
export function assertBenchPathAllowed(
  benchRoot: string | undefined,
  target: string,
  label: string
): string {
  const resolvedTarget = path.resolve(String(target ?? ""));
  const root = benchRoot?.trim() ? path.resolve(benchRoot.trim()) : null;
  if (!root) return resolvedTarget;
  const rel = path.relative(root, resolvedTarget);
  if (rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    throw new Error(
      `${label} must stay inside the benchmark workspace. ` +
        "Use the absolute pluginRoot returned by scaffold_plugin."
    );
  }
  return resolvedTarget;
}

/**
 * Only paths minted by createBenchWorkspace in this Bridge process may be
 * passed through the public chat body as a workspace override.
 */
export function isBenchWorkspaceRoot(
  root: string | undefined,
  tenantId: string | null | undefined
): boolean {
  if (!root?.trim() || !path.isAbsolute(root.trim())) return false;
  try {
    const codingRoot = resolveCodingRoot({ tenantId });
    const abs = resolveUnderBase(codingRoot, root.trim());
    if (abs !== path.resolve(root.trim())) return false;
    const raw = fs.readFileSync(
      path.join(abs, BENCH_WORKSPACE_MARKER),
      "utf8"
    ) as string;
    const marker = JSON.parse(raw) as { token?: string };
    return marker.token === BENCH_WORKSPACE_TOKEN;
  } catch {
    return false;
  }
}
