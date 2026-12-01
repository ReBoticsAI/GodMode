import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { config } from "../../../config.js";
import {
  assertBenchPathAllowed,
  assertBenchTerminalCommandAllowed,
  BENCH_WORKSPACE_MARKER,
  createBenchWorkspace,
  isBenchWorkspaceRoot,
} from "../bench-workspace.js";

describe("bench trial workspaces", () => {
  let originalRepoRoot: string;
  let scratch: string;

  beforeEach(() => {
    originalRepoRoot = config.repoRoot;
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), "godmode-bench-ws-"));
    config.repoRoot = scratch;
  });

  afterEach(() => {
    config.repoRoot = originalRepoRoot;
    fs.rmSync(scratch, { recursive: true, force: true });
  });

  it("creates a fresh seeded workspace with retained evidence dir", () => {
    const first = createBenchWorkspace({
      tenantId: "tenant-1",
      benchRunId: "run-1",
      suiteId: "dogfood-source-edit",
      trialId: "trial-1",
      kind: "source-edit",
    });
    const second = createBenchWorkspace({
      tenantId: "tenant-1",
      benchRunId: "run-1",
      suiteId: "dogfood-source-edit",
      trialId: "trial-2",
      kind: "source-edit",
    });

    expect(first.root).not.toBe(second.root);
    expect(first.relativePath).toBe(
      "artifacts/agent-bench/run-bc3f17288b85/suite-7a25878f2ff3/trial-a60ea31bf08d/workspace"
    );
    expect(first.evidencePath).toBe(
      "artifacts/agent-bench/run-bc3f17288b85/suite-7a25878f2ff3/trial-a60ea31bf08d"
    );
    expect(fs.existsSync(path.join(first.root, "src/retry.mjs"))).toBe(true);
    expect(fs.existsSync(path.join(first.root, "test/retry.test.mjs"))).toBe(true);
    expect(fs.existsSync(path.join(first.artifactDir, "workspace"))).toBe(true);
    const marker = JSON.parse(
      fs.readFileSync(path.join(first.root, BENCH_WORKSPACE_MARKER), "utf8")
    ) as { benchRunId?: string; suiteId?: string; trialId?: string };
    expect(marker.benchRunId).toBe("run-1");
    expect(marker.suiteId).toBe("dogfood-source-edit");
    expect(marker.trialId).toBe("trial-1");

    fs.writeFileSync(path.join(first.root, "mutation.txt"), "changed", "utf8");
    expect(fs.existsSync(path.join(second.root, "mutation.txt"))).toBe(false);
  });

  it("seeds plugin-scaffold fixtures with a root marker", () => {
    const ws = createBenchWorkspace({
      tenantId: "tenant-1",
      benchRunId: "run-2",
      suiteId: "dogfood-plugin-scaffold",
      trialId: "trial-1",
      kind: "plugin-scaffold",
    });
    expect(fs.readFileSync(path.join(ws.root, ".bench-root"), "utf8")).toBe(
      "plugin-scaffold-root\n"
    );
  });

  it("only accepts workspace roots minted in this process", () => {
    const ws = createBenchWorkspace({
      tenantId: "tenant-1",
      benchRunId: "run-3",
      suiteId: "dogfood-source-edit",
      trialId: "trial-1",
      kind: "source-edit",
    });
    expect(isBenchWorkspaceRoot(ws.root, "tenant-1")).toBe(true);
    expect(isBenchWorkspaceRoot(path.join(scratch, "elsewhere"), "tenant-1")).toBe(
      false
    );

    fs.writeFileSync(
      path.join(ws.root, BENCH_WORKSPACE_MARKER),
      JSON.stringify({ token: "forged" }),
      "utf8"
    );
    expect(isBenchWorkspaceRoot(ws.root, "tenant-1")).toBe(false);
  });

  it("blocks host restart commands inside benchmark workspaces", () => {
    const ws = createBenchWorkspace({
      tenantId: "tenant-1",
      benchRunId: "run-4",
      suiteId: "dogfood-plugin-scaffold",
      trialId: "trial-1",
      kind: "plugin-scaffold",
    });
    expect(() =>
      assertBenchTerminalCommandAllowed(
        ws.root,
        "npm run dev:bridge -- --install-plugin bench-ledger"
      )
    ).toThrow(/may not start dev servers/);
    expect(() =>
      assertBenchTerminalCommandAllowed(ws.root, "npm test")
    ).not.toThrow();
    expect(() =>
      assertBenchTerminalCommandAllowed(scratch, "npm run dev:bridge")
    ).not.toThrow();
  });

  it("rejects plugin paths outside the benchmark workspace", () => {
    const ws = createBenchWorkspace({
      tenantId: "tenant-1",
      benchRunId: "run-5",
      suiteId: "dogfood-plugin-scaffold",
      trialId: "trial-1",
      kind: "plugin-scaffold",
    });
    expect(
      assertBenchPathAllowed(
        ws.root,
        path.join(ws.root, "plugins/bench-ledger"),
        "build_plugin"
      )
    ).toBe(path.join(ws.root, "plugins/bench-ledger"));
    expect(() =>
      assertBenchPathAllowed(
        ws.root,
        path.join(scratch, "plugins/bench-ledger"),
        "install_plugin"
      )
    ).toThrow(/must stay inside the benchmark workspace/);
    expect(() =>
      assertBenchPathAllowed(undefined, "plugins/anything", "build_plugin")
    ).not.toThrow();
  });
});
