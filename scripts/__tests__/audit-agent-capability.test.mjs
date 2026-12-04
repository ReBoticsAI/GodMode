import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  auditAgentCapability,
  discoverCapabilities,
} from "../audit-agent-capability.mjs";

const repoRoot = path.resolve(import.meta.dirname, "../..");

function writeFixture(root, relative, content) {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function makeFixture(overrides = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gm-agent-capability-"));
  const files = {
    "apps/web/src/lib/graph-floating-surfaces.ts":
      'export const SURFACES = [\n  {\n    tab: "tasks",\n    event: "godmode:open-tasks",\n  },\n];\n',
    "apps/web/src/components/chat-shell/collaboration-canvas-context.tsx":
      'export type CollaborationCanvasKind = "write" | "browser";\n',
    "apps/bridge/src/services/ai-tools-registry.ts":
      'export const TOOLS = [{ name: "open_surface" }];\n',
    "apps/bridge/src/kernel/auto-tools.ts":
      'export const KERNEL = [{ name: "run_record_action" }];\n',
    "apps/bridge/src/services/agent-surface-tools.ts":
      'export const AGENT_OPEN_SURFACE_TARGETS = [{ id: "dashboard" }, { id: "chat" }, { id: "tasks" }, { id: "write" }, { id: "browser" }];\n',
    "apps/bridge/src/kernel/adapters/productivity.ts":
      'export const TASK_ACTIONS = [{ name: "move" }];\n',
    "apps/bridge/src/kernel/domains/productivity.ts":
      'export const SPECS = [{ name: "TaskCard", actions: TASK_ACTIONS }];\n',
    ...overrides,
  };
  for (const [relative, content] of Object.entries(files)) {
    writeFixture(root, relative, content);
  }
  const inventoryPath = path.join(root, "inventory.json");
  fs.writeFileSync(
    inventoryPath,
    JSON.stringify(
      {
        version: 1,
        surfaces: {
          dashboard: { path: "open_surface" },
          chat: { path: "open_surface" },
          tasks: { path: "open_surface" },
          write: { path: "open_surface" },
          browser: { path: "open_surface" },
        },
        kernelActions: {
          "TaskCard.move": { path: "generated", tool: "task_card_move" },
        },
        knownGaps: [],
      },
      null,
      2
    )
  );
  return { root, inventoryPath };
}

test("the live repository passes the capability audit", () => {
  const result = auditAgentCapability({ repoRoot });
  assert.equal(result.ok, true, result.errors.join("\n"));
  assert.ok(result.surfaceCount >= 34);
  assert.ok(result.kernelActionCount >= 20);
});

test("discovery finds shell and canvas surfaces", () => {
  const caps = discoverCapabilities(repoRoot);
  for (const id of ["dashboard", "tasks", "notebooks", "write", "browser", "computer", "terminal"]) {
    assert.ok(caps.surfaces.includes(id), `missing ${id}`);
  }
});

test("a new surface without a tool path fails", () => {
  const { root, inventoryPath } = makeFixture({
    "apps/web/src/lib/graph-floating-surfaces.ts":
      'export const SURFACES = [\n  {\n    tab: "tasks",\n  },\n  {\n    tab: "new-surface",\n  },\n];\n',
  });
  try {
    const result = auditAgentCapability({ repoRoot: root, inventoryPath });
    assert.equal(result.ok, false);
    assert.match(result.errors.join("\n"), /Surface "new-surface" has no agent path/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a surface missing from open_surface targets fails", () => {
  const { root, inventoryPath } = makeFixture({
    "apps/bridge/src/services/agent-surface-tools.ts":
      'export const AGENT_OPEN_SURFACE_TARGETS = [{ id: "dashboard" }, { id: "chat" }, { id: "write" }, { id: "browser" }];\n',
  });
  try {
    const result = auditAgentCapability({ repoRoot: root, inventoryPath });
    assert.equal(result.ok, false);
    assert.match(result.errors.join("\n"), /Surface "tasks" is not exposed by open_surface/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a new kernel action without a tool path fails", () => {
  const { root, inventoryPath } = makeFixture({
    "apps/bridge/src/kernel/adapters/productivity.ts":
      'export const TASK_ACTIONS = [{ name: "move" }, { name: "archive" }];\n',
  });
  try {
    const result = auditAgentCapability({ repoRoot: root, inventoryPath });
    assert.equal(result.ok, false);
    assert.match(result.errors.join("\n"), /Kernel action "TaskCard.archive" has no agent path/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a known gap without an issue fails", () => {
  const { root, inventoryPath } = makeFixture();
  try {
    const inventory = JSON.parse(fs.readFileSync(inventoryPath, "utf8"));
    inventory.knownGaps = [{ feature: "notebooks", missing: ["create_notebook"] }];
    fs.writeFileSync(inventoryPath, JSON.stringify(inventory, null, 2));
    const result = auditAgentCapability({ repoRoot: root, inventoryPath });
    assert.equal(result.ok, false);
    assert.match(result.errors.join("\n"), /needs an issue number/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
