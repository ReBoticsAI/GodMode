import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
function load(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}
function save(rel, s) {
  fs.writeFileSync(path.join(root, rel), s);
  console.log("wrote", rel);
}
function mustInclude(s, needle, label) {
  if (!s.includes(needle)) {
    console.error("MISSING:", label);
    process.exit(1);
  }
}

// ---------------------------------------------------------------------------
// knowledge-store: strip tools from Intelligence toolAllow on uninstall
// ---------------------------------------------------------------------------
{
  const rel = "apps/bridge/src/services/knowledge-store.ts";
  let s = load(rel);
  const nl = s.includes("\r\n") ? "\r\n" : "\n";
  if (!s.includes("stripIntelligenceToolsAfterPluginUninstall")) {
    const anchor =
      `export function refreshIntelligenceToolsAfterPluginInstall(db: AppDatabase): void {${nl}` +
      `  repairPersonalTenantDefaults(db);${nl}` +
      `}`;
    const add =
      anchor +
      `${nl}${nl}` +
      `/** Remove plugin tool names from personal Intelligence toolAllow after uninstall (#653). */${nl}` +
      `export function stripIntelligenceToolsAfterPluginUninstall(${nl}` +
      `  db: AppDatabase,${nl}` +
      `  toolNames: string[]${nl}` +
      `): void {${nl}` +
      `  if (!toolNames.length) return;${nl}` +
      `  if (isOperatorTenantDb(db)) return;${nl}` +
      `  const intel = getAgent(db, "intelligence");${nl}` +
      `  if (!intel) return;${nl}` +
      `  const allow = intel.toolAllow;${nl}` +
      `  if (allow == null || allow.length === 0) return;${nl}` +
      `  const drop = new Set(toolNames);${nl}` +
      `  const next = allow.filter((name) => !drop.has(name));${nl}` +
      `  if (next.length === allow.length) return;${nl}` +
      `  updateAgent(db, "intelligence", { toolAllow: next });${nl}` +
      `}`;
    mustInclude(s, anchor, "refreshIntelligenceToolsAfterPluginInstall");
    s = s.replace(anchor, add);
    save(rel, s);
  } else {
    console.log("knowledge strip already present");
  }
}

// ---------------------------------------------------------------------------
// plugin-lifecycle: unregister + strip tools + delete coding-root source
// ---------------------------------------------------------------------------
{
  const rel = "apps/bridge/src/services/plugin-lifecycle.ts";
  let s = load(rel);
  const nl = s.includes("\r\n") ? "\r\n" : "\n";

  if (!s.includes("stripIntelligenceToolsAfterPluginUninstall")) {
    mustInclude(
      s,
      `  refreshIntelligenceToolsAfterPluginInstall,${nl}` +
        `  removePluginKnowledge,${nl}` +
        `} from "./knowledge-store.js";`,
      "knowledge imports"
    );
    s = s.replace(
      `  refreshIntelligenceToolsAfterPluginInstall,${nl}` +
        `  removePluginKnowledge,${nl}` +
        `} from "./knowledge-store.js";`,
      `  refreshIntelligenceToolsAfterPluginInstall,${nl}` +
        `  removePluginKnowledge,${nl}` +
        `  stripIntelligenceToolsAfterPluginUninstall,${nl}` +
        `} from "./knowledge-store.js";`
    );
  }

  if (!s.includes("resolveCodingRoot")) {
    // place after path import
    mustInclude(s, `import path from "node:path";${nl}`, "path import");
    s = s.replace(
      `import path from "node:path";${nl}`,
      `import path from "node:path";${nl}` +
        `import { resolveCodingRoot } from "./coding/fs-tools.js";${nl}`
    );
  }

  if (!s.includes("deleteCodingRootPluginSource")) {
    const helper =
      `${nl}` +
      `/**${nl}` +
      ` * Policy (#653): on last-tenant uninstall, delete coding-root plugins/<id>${nl}` +
      ` * when the install root sits under that coding root. Plugin SQLite under${nl}` +
      ` * plugin-data/ is retained for reinstall recovery.${nl}` +
      ` */${nl}` +
      `export function deleteCodingRootPluginSource(opts: {${nl}` +
      `  tenantId: string;${nl}` +
      `  pluginId: string;${nl}` +
      `  pluginRoot: string;${nl}` +
      `}): { deleted: boolean; path?: string } {${nl}` +
      `  const root = opts.pluginRoot.trim();${nl}` +
      `  if (!root) return { deleted: false };${nl}` +
      `  let codingRoot: string;${nl}` +
      `  try {${nl}` +
      `    codingRoot = resolveCodingRoot({ tenantId: opts.tenantId });${nl}` +
      `  } catch {${nl}` +
      `    return { deleted: false };${nl}` +
      `  }${nl}` +
      `  const expected = path.resolve(codingRoot, "plugins", opts.pluginId);${nl}` +
      `  const resolved = path.resolve(root);${nl}` +
      `  const underExpected =${nl}` +
      `    resolved === expected ||${nl}` +
      `    resolved.startsWith(expected + path.sep);${nl}` +
      `  if (!underExpected) return { deleted: false };${nl}` +
      `  if (!fs.existsSync(expected)) return { deleted: false, path: expected };${nl}` +
      `  fs.rmSync(expected, { recursive: true, force: true });${nl}` +
      `  return { deleted: true, path: expected };${nl}` +
      `}${nl}`;

    const anchor =
      `export async function uninstallPluginForTenant(`;
    mustInclude(s, anchor, "uninstallPluginForTenant");
    s = s.replace(anchor, helper + anchor);
  }

  if (!s.includes("pluginRuntime.unregister(pluginId)")) {
    const old =
      `  if (!core.prepare(\`SELECT 1 FROM tenant_plugins WHERE plugin_id=? LIMIT 1\`).get(pluginId)) {${nl}` +
      `    unregisterObjectTypesByPlugin(pluginId);${nl}` +
      `    if (pluginRoot) {${nl}` +
      `      try {${nl}` +
      `        revokeCapabilityGrants(pluginRoot);${nl}` +
      `      } catch {${nl}` +
      `        /* grants file may already be gone with the install tree */${nl}` +
      `      }${nl}` +
      `    }${nl}` +
      `  }${nl}` +
      `}`;
    const neu =
      `  if (!core.prepare(\`SELECT 1 FROM tenant_plugins WHERE plugin_id=? LIMIT 1\`).get(pluginId)) {${nl}` +
      `    const toolNames = pluginRuntime${nl}` +
      `      .allTools()${nl}` +
      `      .filter((t) => t.pluginId === pluginId)${nl}` +
      `      .map((t) => t.name);${nl}` +
      `    try {${nl}` +
      `      const tenantDb = getTenantDb(tenantId);${nl}` +
      `      stripIntelligenceToolsAfterPluginUninstall(tenantDb, toolNames);${nl}` +
      `      scheduleCapabilityRebuild(tenantDb, "intelligence");${nl}` +
      `    } catch (stripErr) {${nl}` +
      `      console.warn(${nl}` +
      `        \`[plugins] post-uninstall toolAllow strip failed for \${pluginId}:\`,${nl}` +
      `        stripErr instanceof Error ? stripErr.message : stripErr${nl}` +
      `      );${nl}` +
      `    }${nl}` +
      `    unregisterObjectTypesByPlugin(pluginId);${nl}` +
      `    pluginRuntime.unregister(pluginId);${nl}` +
      `    if (pluginRoot) {${nl}` +
      `      try {${nl}` +
      `        revokeCapabilityGrants(pluginRoot);${nl}` +
      `      } catch {${nl}` +
      `        /* grants file may already be gone with the install tree */${nl}` +
      `      }${nl}` +
      `    }${nl}` +
      `    try {${nl}` +
      `      deleteCodingRootPluginSource({ tenantId, pluginId, pluginRoot });${nl}` +
      `    } catch (delErr) {${nl}` +
      `      console.warn(${nl}` +
      `        \`[plugins] coding-root source delete failed for \${pluginId}:\`,${nl}` +
      `        delErr instanceof Error ? delErr.message : delErr${nl}` +
      `      );${nl}` +
      `    }${nl}` +
      `  }${nl}` +
      `}`;
    mustInclude(s, old, "last-tenant uninstall cleanup");
    s = s.replace(old, neu);
  }

  save(rel, s);
}

// ---------------------------------------------------------------------------
// docs: uninstall policy
// ---------------------------------------------------------------------------
{
  const rel = "docs/PLUGIN_AUTHORING.md";
  let s = load(rel);
  const old =
    `- **Uninstall** closes open plugin SQLite handles but **retains** \`plugin-data/{tenant}/{plugin}.sqlite\` (same spirit as retained ObjectType Records). Reinstall can reopen the file.`;
  const neu =
    `- **Uninstall** (last tenant) unregisters live tools/ObjectTypes, strips those tool names from Intelligence \`toolAllow\`, and **deletes** coding-root \`plugins/<id>\` when the install root sits under that coding root. It closes open plugin SQLite handles but **retains** \`plugin-data/{tenant}/{plugin}.sqlite\` for reinstall recovery (same spirit as retained ObjectType Records).`;
  if (s.includes(old)) {
    s = s.replace(old, neu);
    save(rel, s);
  } else if (s.includes("deletes** coding-root")) {
    console.log("docs already updated");
  } else {
    console.error("docs uninstall bullet not found");
    process.exit(1);
  }
}

console.log("phase B complete");
