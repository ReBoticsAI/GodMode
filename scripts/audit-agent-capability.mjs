#!/usr/bin/env node
/**
 * Agent capability parity gate (#921).
 *
 * A shell surface the user can operate must be openable by an agent, and every
 * declared kernel action must have a tool path. This audit derives both sets
 * from source and checks them against scripts/agent-capability-inventory.json.
 *
 * Usage:
 *   node scripts/audit-agent-capability.mjs
 *   node scripts/audit-agent-capability.mjs --write
 *   node scripts/audit-agent-capability.mjs --print-missing
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const inventoryPath = path.join(repoRoot, "scripts/agent-capability-inventory.json");

/** Shell surfaces handled by dedicated events rather than GRAPH_FLOATING_SURFACES. */
const DEDICATED_SURFACES = ["dashboard", "chat"];

function read(filePath) {
  return fs.readFileSync(filePath, "utf8");
}

function parseTs(filePath) {
  return ts.createSourceFile(
    filePath,
    read(filePath),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
}

function propertyName(node) {
  if (ts.isPropertyAssignment(node)) {
    if (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) {
      return node.name.text;
    }
  }
  return null;
}

function stringValue(node) {
  if (!node) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  return null;
}

function unwrapExpression(node) {
  let current = node;
  while (
    current &&
    (ts.isAsExpression(current) ||
      ts.isSatisfiesExpression(current) ||
      ts.isParenthesizedExpression(current))
  ) {
    current = current.expression;
  }
  return current;
}

function objectProperty(objectLiteral, name) {
  for (const prop of objectLiteral.properties) {
    if (propertyName(prop) === name) return prop.initializer;
  }
  return null;
}

function collectObjectNames(arrayLiteral) {
  const names = [];
  for (const element of arrayLiteral.elements) {
    if (!ts.isObjectLiteralExpression(element)) continue;
    const name = stringValue(objectProperty(element, "name"));
    if (name) names.push(name);
  }
  return names;
}

export function discoverShellSurfaces(root = repoRoot) {
  const file = path.join(root, "apps/web/src/lib/graph-floating-surfaces.ts");
  const text = read(file);
  const tabs = new Set(DEDICATED_SURFACES);
  for (const match of text.matchAll(/^\s*tab:\s*"([^"]+)"/gm)) {
    tabs.add(match[1]);
  }
  return [...tabs].sort();
}

export function discoverCanvasKinds(root = repoRoot) {
  const file = path.join(
    root,
    "apps/web/src/components/chat-shell/collaboration-canvas-context.tsx"
  );
  const text = read(file);
  const block = text.match(
    /export type CollaborationCanvasKind\s*=([\s\S]*?);/
  );
  if (!block) return [];
  return [...block[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort();
}

/** Static and kernel-generic tool names available to agents. */
export function discoverStaticToolNames(root = repoRoot) {
  const files = [
    path.join(root, "apps/bridge/src/services/ai-tools-registry.ts"),
    path.join(root, "apps/bridge/src/kernel/auto-tools.ts"),
  ];
  const names = new Set();
  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    const source = parseTs(file);
    function visit(node) {
      if (ts.isObjectLiteralExpression(node)) {
        const name = stringValue(objectProperty(node, "name"));
        if (name) names.add(name);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  return [...names].sort();
}

/** Surface ids exposed by the signed-in open_surface tool. */
export function discoverOpenSurfaceTargets(root = repoRoot) {
  const file = path.join(root, "apps/bridge/src/services/agent-surface-tools.ts");
  if (!fs.existsSync(file)) return [];
  const source = parseTs(file);
  const targets = new Set();
  function visit(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      if (node.name.text === "AGENT_OPEN_SURFACE_TARGETS" && node.initializer && ts.isArrayLiteralExpression(unwrapExpression(node.initializer))) {
        for (const element of unwrapExpression(node.initializer).elements) {
          if (!ts.isObjectLiteralExpression(element)) continue;
          const id = stringValue(objectProperty(element, "id"));
          if (id) targets.add(id);
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return [...targets].sort();
}

/** Action names exported as `*_ACTIONS` arrays in kernel adapters. */
export function discoverActionArrays(root = repoRoot) {
  const dir = path.join(root, "apps/bridge/src/kernel/adapters");
  const actions = new Map();
  if (!fs.existsSync(dir)) return actions;
  for (const entry of fs.readdirSync(dir)) {
    if (!entry.endsWith(".ts")) continue;
    const file = path.join(dir, entry);
    const source = parseTs(file);
    function visit(node) {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
        const name = node.name.text;
        if (name.endsWith("_ACTIONS") && node.initializer && ts.isArrayLiteralExpression(unwrapExpression(node.initializer))) {
          actions.set(name, collectObjectNames(unwrapExpression(node.initializer)));
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  return actions;
}

function snakeCase(value) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase();
}

/**
 * Kernel actions derived from domain specs and their action arrays.
 * Static arrays and inline arrays are resolved; dynamic spreads are skipped
 * because the registry generates those at runtime.
 */
export function discoverKernelActions(root = repoRoot) {
  const actionArrays = discoverActionArrays(root);
  const dir = path.join(root, "apps/bridge/src/kernel/domains");
  const actions = new Map();
  const skipped = [];
  if (!fs.existsSync(dir)) return { actions, skipped };
  for (const entry of fs.readdirSync(dir)) {
    if (!entry.endsWith(".ts")) continue;
    const file = path.join(dir, entry);
    const source = parseTs(file);
    function visit(node) {
      if (!ts.isVariableDeclaration(node) || !node.initializer) {
        ts.forEachChild(node, visit);
        return;
      }
      const initializer = unwrapExpression(node.initializer);
      if (!ts.isArrayLiteralExpression(initializer)) {
        ts.forEachChild(node, visit);
        return;
      }
      for (const element of initializer.elements) {
        if (!ts.isObjectLiteralExpression(element)) continue;
        const typeName = stringValue(objectProperty(element, "name"));
        if (!typeName) continue;
        const actionsNode = objectProperty(element, "actions");
        if (!actionsNode) continue;
        if (ts.isSpreadElement(actionsNode)) {
          skipped.push(`${typeName} (dynamic spread)`);
          continue;
        }
        let names = [];
        if (ts.isIdentifier(actionsNode)) {
          names = actionArrays.get(actionsNode.text) ?? [];
        } else if (ts.isArrayLiteralExpression(actionsNode)) {
          names = collectObjectNames(actionsNode);
        }
        for (const actionName of names) {
          actions.set(`${typeName}.${actionName}`, `${snakeCase(typeName)}_${actionName}`);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  return {
    actions: new Map([...actions.entries()].sort(([a], [b]) => a.localeCompare(b))),
    skipped: skipped.sort(),
  };
}

export function discoverCapabilities(root = repoRoot) {
  const shell = discoverShellSurfaces(root);
  const canvas = discoverCanvasKinds(root);
  const surfaces = [...new Set([...shell, ...canvas])].sort();
  const staticTools = discoverStaticToolNames(root);
  const openSurfaceTargets = discoverOpenSurfaceTargets(root);
  const kernel = discoverKernelActions(root);
  return {
    surfaces,
    shell,
    canvas,
    staticTools,
    openSurfaceTargets,
    kernelActions: kernel.actions,
    skippedKernelActions: kernel.skipped,
  };
}

function loadInventory(filePath) {
  if (!fs.existsSync(filePath)) {
    return { version: 1, policy: "", surfaces: {}, kernelActions: {}, knownGaps: [] };
  }
  return JSON.parse(read(filePath));
}

export function buildInventory(capabilities, previous = {}) {
  const surfaces = {};
  for (const id of capabilities.surfaces) {
    surfaces[id] = { path: "open_surface" };
  }
  const kernelActions = {};
  for (const [id, tool] of capabilities.kernelActions) {
    kernelActions[id] = { path: "generated", tool };
  }
  return {
    version: 1,
    policy:
      "Every shell surface and Canvas kind must be openable through open_surface. Every kernel action must resolve to its generated tool or run_record_action. knownGaps must link an issue.",
    surfaces,
    kernelActions,
    knownGaps: previous.knownGaps ?? [],
  };
}

export function auditAgentCapability(opts = {}) {
  const root = opts.repoRoot ?? repoRoot;
  const invPath = opts.inventoryPath ?? inventoryPath;
  const capabilities = discoverCapabilities(root);
  const inventory = loadInventory(invPath);
  const errors = [];
  const warnings = [];

  const hasOpenSurface = capabilities.staticTools.includes("open_surface");
  const hasRunRecordAction = capabilities.staticTools.includes("run_record_action");
  if (!hasOpenSurface) {
    errors.push('Missing static tool "open_surface". Every surface needs an agent path.');
  }
  if (!hasRunRecordAction) {
    errors.push('Missing static tool "run_record_action". Kernel actions need the generic fallback.');
  }

  const surfaces = inventory.surfaces ?? {};
  const openSurfaceTargets = new Set(capabilities.openSurfaceTargets);
  for (const id of capabilities.surfaces) {
    const entry = surfaces[id];
    if (!entry) {
      errors.push(`Surface "${id}" has no agent path in ${path.relative(root, invPath)}.`);
      continue;
    }
    if (entry.path !== "open_surface") {
      errors.push(`Surface "${id}" must use open_surface (found "${entry.path}").`);
      continue;
    }
    if (!openSurfaceTargets.has(id)) {
      errors.push(`Surface "${id}" is not exposed by open_surface. Add it to AGENT_OPEN_SURFACE_TARGETS.`);
    }
  }
  for (const id of Object.keys(surfaces)) {
    if (!capabilities.surfaces.includes(id)) {
      warnings.push(`Inventory lists stale surface "${id}".`);
    }
  }

  const kernelActions = inventory.kernelActions ?? {};
  for (const [id, expectedTool] of capabilities.kernelActions) {
    const entry = kernelActions[id];
    if (!entry) {
      errors.push(`Kernel action "${id}" has no agent path (expected ${expectedTool} or run_record_action).`);
      continue;
    }
    if (entry.path === "generated") {
      if (entry.tool !== expectedTool) {
        errors.push(`Kernel action "${id}" tool mismatch: expected "${expectedTool}", found "${entry.tool}".`);
      }
    } else if (entry.path !== "run_record_action") {
      errors.push(`Kernel action "${id}" has invalid path "${entry.path}".`);
    }
  }
  for (const id of Object.keys(kernelActions)) {
    if (!capabilities.kernelActions.has(id)) {
      warnings.push(`Inventory lists stale kernel action "${id}".`);
    }
  }

  const knownGaps = Array.isArray(inventory.knownGaps) ? inventory.knownGaps : [];
  for (const gap of knownGaps) {
    if (!gap.feature || !Array.isArray(gap.missing) || gap.missing.length === 0) {
      errors.push("knownGaps entry needs a feature and a non-empty missing list.");
    }
    if (!Number.isInteger(gap.issue) || gap.issue <= 0) {
      errors.push(`knownGaps entry "${gap.feature ?? "(unknown)"}" needs an issue number.`);
    }
  }

  return {
    ok: errors.length === 0,
    surfaceCount: capabilities.surfaces.length,
    kernelActionCount: capabilities.kernelActions.size,
    skippedKernelActions: capabilities.skippedKernelActions,
    knownGapCount: knownGaps.length,
    errors,
    warnings,
    capabilities,
    inventory,
  };
}

function printMissing(result) {
  const inventory = result.inventory ?? {};
  const surfaces = inventory.surfaces ?? {};
  const kernelActions = inventory.kernelActions ?? {};
  const missingSurfaces = result.capabilities.surfaces.filter((id) => !surfaces[id]);
  const missingActions = [...result.capabilities.kernelActions].filter(
    ([id]) => !kernelActions[id]
  );
  console.log(
    JSON.stringify(
      {
        surfaces: Object.fromEntries(
          missingSurfaces.map((id) => [id, { path: "open_surface" }])
        ),
        kernelActions: Object.fromEntries(
          missingActions.map(([id, tool]) => [id, { path: "generated", tool }])
        ),
      },
      null,
      2
    )
  );
}

function main() {
  const result = auditAgentCapability({
    repoRoot,
    inventoryPath,
  });

  if (process.argv.includes("--write")) {
    const next = buildInventory(result.capabilities, result.inventory);
    fs.writeFileSync(inventoryPath, `${JSON.stringify(next, null, 2)}\n`);
    console.log(
      `agent capability: wrote ${result.surfaceCount} surfaces and ${result.kernelActionCount} kernel actions to ${path.relative(repoRoot, inventoryPath)}`
    );
    return;
  }

  if (process.argv.includes("--print-missing")) {
    printMissing(result);
    return;
  }

  for (const w of result.warnings) console.warn(`warn: ${w}`);
  for (const e of result.errors) console.error(`error: ${e}`);
  if (result.skippedKernelActions.length) {
    console.warn(
      `note: skipped dynamic kernel actions: ${result.skippedKernelActions.join(", ")}`
    );
  }

  if (!result.ok) {
    console.error(
      `agent capability: FAIL (${result.errors.length} error(s); ${result.surfaceCount} surfaces; ${result.kernelActionCount} kernel actions)`
    );
    process.exitCode = 1;
    return;
  }

  console.log(
    `agent capability: OK (${result.surfaceCount} surfaces, ${result.kernelActionCount} kernel actions, ${result.knownGapCount} known gaps)`
  );
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  main();
}
