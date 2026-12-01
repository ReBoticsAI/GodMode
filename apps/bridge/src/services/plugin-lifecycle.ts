import fs from "node:fs";
import path from "node:path";
import { resolveCodingRoot } from "./coding/fs-tools.js";
import { createRequire } from "node:module";
import { getPlatformMeta, setPlatformMeta, type CoreDatabase } from "../core-db.js";
import type { AppDatabase } from "../db.js";
import { readGodmodePluginManifest } from "@godmode/plugin-api";
import { ensurePluginBuilt } from "./plugin-build.js";
import { assertDeployAllowed } from "./authority/deploy-authority.js";
import { assertDeleteAllowed } from "./authority/delete-authority.js";
import {
  discoverPluginRoots,
  loadPluginFromRoot,
  type LoadPluginsResult,
} from "../plugins/loader.js";
import { pluginRuntime } from "../plugins/runtime.js";
import {
  importPluginKnowledgeFromRoot,
  refreshIntelligenceToolsAfterPluginInstall,
  removePluginKnowledge,
  stripIntelligenceToolsAfterPluginUninstall,
} from "./knowledge-store.js";
import { scheduleCapabilityRebuild } from "./capability-index.js";
import { getTenantDb } from "../tenant-registry.js";
import {
  applyPluginObjectTypeSeeds,
  registerPluginObjectTypes,
} from "../kernel/plugin-object-types.js";
import { unregisterObjectTypesByPlugin } from "../kernel/registry.js";
import { emitKernelStructureChanged } from "../kernel/adapter-registry.js";
import { prunePluginStructureNodes } from "./structure.js";
import {
  cleanupWrongPluginContributions,
  registerPluginContribution,
  removePluginContributionsForPlugin,
  syncPluginStructureContributions,
} from "./plugin-contributions.js";
import { listInstalledPlugins } from "../plugins/plugin-install.js";
import { revokeCapabilityGrants } from "./plugin-capabilities.js";
import { getPluginChild } from "../plugins/plugin-child-registry.js";
import { closePluginSqlite } from "./plugin-sqlite.js";
import { assertPluginDataPlane } from "./plugin-data-plane.js";
import {
  PluginLoopError,
  assertLivePluginRoot,
  isPluginLoopError,
  toPluginLoopError,
} from "./plugin-loop-error.js";
import { config } from "../config.js";
import {
  ensureAgentFromTemplate,
  type AgentTemplateInput,
} from "./agents/cli-harness-agents.js";
import type { AgentBackendKind } from "./agents/types.js";

const hostRequire = createRequire(import.meta.url);
const HOST_LINKED_PACKAGES = ["plugin-api", "plugin-host"] as const;
const PLUGIN_PATHS_KEY = "marketplace.plugin_paths";
const REPAIR_SAAS_OPERATOR_PLUGINS_META = "repair_saas_operator_tenant_plugins_v1";

/**
 * Local / private hub: operator tenant is the personal workspace, so boot may
 * auto-install every host-loaded plugin onto it.
 * SaaS: operator is the control plane (Admin's Project). Never sink customer /
 * dogfood paths from `marketplace.plugin_paths` into that tenant (#746).
 */
export function shouldAutoInstallLoadedPluginsOntoOperator(): boolean {
  return !config.isSaas;
}

/**
 * One-time SaaS repair (#746): Admin's Project accumulated host-wide plugin
 * installs before boot stopped auto-installing onto the operator tenant. Remove
 * those rows and structure so the control plane is not a customer/dogfood sink.
 */
export async function pruneSaasOperatorTenantPluginResidueOnce(
  core: CoreDatabase,
  operatorTenantId: string
): Promise<{ pruned: string[] }> {
  if (!config.isSaas) return { pruned: [] };
  if (getPlatformMeta(core, REPAIR_SAAS_OPERATOR_PLUGINS_META) === "done") {
    return { pruned: [] };
  }

  const rows = core
    .prepare(
      `SELECT plugin_id FROM tenant_plugins WHERE tenant_id=? ORDER BY plugin_id`
    )
    .all(operatorTenantId) as Array<{ plugin_id: string }>;

  const pruned: string[] = [];
  for (const { plugin_id } of rows) {
    try {
      await uninstallPluginForTenant(core, operatorTenantId, plugin_id, {
        authorityExempt: true,
      });
      pruned.push(plugin_id);
    } catch (error) {
      console.warn(
        `[plugins] SaaS operator tenant plugin prune failed for ${plugin_id}:`,
        error instanceof Error ? error.message : error
      );
    }
  }

  setPlatformMeta(core, REPAIR_SAAS_OPERATOR_PLUGINS_META, "done");
  if (pruned.length > 0) {
    console.log(
      `[plugins] SaaS operator tenant: pruned ${pruned.length} leaked plugin(s): ${pruned.join(", ")}`
    );
  }
  return { pruned };
}

export interface ActivatePluginResult {
  pluginId: string;
  pluginRoot: string;
  installed: boolean;
  built: boolean;
  reloaded: boolean;
}

export function ensureTenantPluginsStorage(core: CoreDatabase): void {
  core.transaction(() => {
    core.exec(`
      CREATE TABLE IF NOT EXISTS tenant_plugins (
        tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        plugin_id TEXT NOT NULL,
        version TEXT NOT NULL,
        installed_at TEXT NOT NULL DEFAULT (datetime('now')),
        plugin_root TEXT,
        state TEXT NOT NULL DEFAULT 'active',
        desired_state TEXT NOT NULL DEFAULT 'active',
        last_error TEXT,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (tenant_id, plugin_id)
      );
      CREATE INDEX IF NOT EXISTS tenant_plugins_tenant_idx ON tenant_plugins(tenant_id);
    `);
    const columns = new Set(
      (core.prepare(`PRAGMA table_info(tenant_plugins)`).all() as Array<{ name: string }>).map(
        (column) => column.name
      )
    );
    if (!columns.has("state")) {
      core.exec(`ALTER TABLE tenant_plugins ADD COLUMN state TEXT NOT NULL DEFAULT 'active'`);
    }
    if (!columns.has("last_error")) {
      core.exec(`ALTER TABLE tenant_plugins ADD COLUMN last_error TEXT`);
    }
    if (!columns.has("desired_state")) {
      core.exec(
        `ALTER TABLE tenant_plugins ADD COLUMN desired_state TEXT NOT NULL DEFAULT 'active'`
      );
    }
    if (!columns.has("updated_at")) {
      core.exec(`ALTER TABLE tenant_plugins ADD COLUMN updated_at TEXT`);
      core.exec(`UPDATE tenant_plugins SET updated_at=COALESCE(updated_at, installed_at)`);
    }
  })();
}

export function persistPluginPath(core: CoreDatabase, pluginRoot: string): void {
  const existing = core.prepare(`SELECT value FROM platform_meta WHERE key=?`).get(
    PLUGIN_PATHS_KEY
  ) as { value: string } | undefined;
  const paths: string[] = existing?.value ? JSON.parse(existing.value) : [];
  const resolved = path.resolve(pluginRoot);
  if (!paths.some((candidate) => path.resolve(candidate) === resolved)) paths.push(resolved);
  core
    .prepare(
      `INSERT INTO platform_meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value=excluded.value`
    )
    .run(PLUGIN_PATHS_KEY, JSON.stringify(paths));
}

/**
 * Prepare only host-owned links below a validated plugin root. Link deletion
 * cannot escape node_modules/@godmode, and targets must resolve from Bridge.
 */
export function prepareHostPackageLinks(pluginRoot: string): void {
  const root = path.resolve(pluginRoot);
  readGodmodePluginManifest(root);
  const packageDir = path.join(root, "node_modules", "@godmode");
  fs.mkdirSync(packageDir, { recursive: true });

  for (const name of HOST_LINKED_PACKAGES) {
    let resolvedPackage: string;
    try {
      resolvedPackage = path.dirname(hostRequire.resolve(`@godmode/${name}/package.json`));
    } catch {
      console.warn(`[plugins] host package @godmode/${name} not resolvable; skip link for ${root}`);
      continue;
    }
    if (!fs.existsSync(path.join(resolvedPackage, "dist", "index.js"))) continue;

    const linkPath = path.resolve(packageDir, name);
    if (!linkPath.startsWith(packageDir + path.sep)) {
      throw new Error(`Unsafe plugin host link path: ${linkPath}`);
    }
    try {
      fs.lstatSync(linkPath);
      if (fs.realpathSync(linkPath) === fs.realpathSync(resolvedPackage)) continue;
      fs.rmSync(linkPath, { recursive: true, force: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        fs.rmSync(linkPath, { recursive: true, force: true });
      }
    }

    const type = process.platform === "win32" ? "junction" : "dir";
    fs.symlinkSync(resolvedPackage, linkPath, type);
  }
}

function syncPluginKnowledgeForTenant(
  tenantId: string,
  pluginId: string,
  pluginRoot: string
): void {
  const { rules, skills } = importPluginKnowledgeFromRoot(
    getTenantDb(tenantId),
    pluginRoot,
    pluginId
  );
  if (rules > 0 || skills > 0) {
    console.log(
      `[plugins] imported knowledge for ${pluginId} on tenant ${tenantId}: ${rules} rules, ${skills} skills`
    );
  }
}

const AGENT_BACKEND_KINDS = new Set<AgentBackendKind>([
  "local",
  "provider",
  "cli",
  "acp",
  "remote",
  "cursor",
  "cursor_cloud",
]);

/** Host-applied `contributes.agents` from the plugin manifest (Directory seed). */
export function applyPluginContributedAgents(
  tenantId: string,
  pluginId: string,
  agents: Array<{
    id: string;
    name: string;
    description?: string;
    icon?: string;
    backend: string;
    systemPrompt?: string;
    toolAllow?: string[] | null;
    config?: Record<string, unknown>;
    parentId?: string | null;
    team?: string | null;
  }> | undefined
): { created: string[]; updated: string[] } {
  const created: string[] = [];
  const updated: string[] = [];
  if (!agents?.length) return { created, updated };
  const db = getTenantDb(tenantId);
  for (const a of agents) {
    const backend = AGENT_BACKEND_KINDS.has(a.backend as AgentBackendKind)
      ? (a.backend as AgentBackendKind)
      : "cli";
    const template: AgentTemplateInput = {
      id: a.id,
      name: a.name,
      description: a.description,
      icon: a.icon,
      backend,
      systemPrompt: a.systemPrompt,
      toolAllow: a.toolAllow,
      config: a.config,
      parentId: a.parentId,
      team: a.team,
    };
    const result = ensureAgentFromTemplate(db, template);
    registerPluginContribution(db, {
      pluginId,
      objectType: "Agent",
      objectId: result.agentId,
      role: "owner",
    });
    if (result.created) created.push(result.agentId);
    else updated.push(result.agentId);
  }
  return { created, updated };
}

export async function installPluginForTenant(
  core: CoreDatabase,
  tenantId: string,
  pluginId: string,
  pluginRoot?: string
): Promise<void> {
  const loaded = pluginRuntime.getPlugin(pluginId);
  if (!loaded) throw new Error(`Plugin not loaded: ${pluginId}`);
  const root = path.resolve(pluginRoot ?? loaded.pluginRoot);
  registerPluginObjectTypes(loaded.manifest);
  ensureTenantPluginsStorage(core);
  core
    .prepare(
      `INSERT INTO tenant_plugins
       (tenant_id, plugin_id, version, plugin_root, state, desired_state, last_error, updated_at)
       VALUES (?, ?, ?, ?, 'installing', 'active', NULL, datetime('now'))
       ON CONFLICT(tenant_id, plugin_id) DO UPDATE SET
         version=excluded.version, plugin_root=excluded.plugin_root,
         state='installing', desired_state='active', last_error=NULL,
         installed_at=datetime('now'),
         updated_at=datetime('now')`
    )
    .run(tenantId, pluginId, loaded.manifest.version, root);
  try {
    applyPluginObjectTypeSeeds(getTenantDb(tenantId), loaded.manifest);
    await pluginRuntime.installPluginForTenant(pluginId, tenantId);
    const allPluginIds = listInstalledPlugins(core, tenantId).map((r) => r.plugin_id);
    cleanupWrongPluginContributions(
      getTenantDb(tenantId),
      pluginId,
      []
    );
    syncPluginStructureContributions(
      getTenantDb(tenantId),
      pluginId,
      loaded.manifest.departments
    );
    applyPluginContributedAgents(
      tenantId,
      pluginId,
      loaded.manifest.contributes?.agents
    );
    syncPluginKnowledgeForTenant(tenantId, pluginId, root);
    core
      .prepare(
        `UPDATE tenant_plugins SET state='active', last_error=NULL,
         updated_at=datetime('now') WHERE tenant_id=? AND plugin_id=?`
      )
      .run(tenantId, pluginId);
    try {
      const tenantDb = getTenantDb(tenantId);
      refreshIntelligenceToolsAfterPluginInstall(tenantDb);
      scheduleCapabilityRebuild(tenantDb, "intelligence");
    } catch (refreshErr) {
      console.warn(
        `[plugins] post-install tool catalog refresh failed for ${pluginId}:`,
        refreshErr instanceof Error ? refreshErr.message : refreshErr
      );
    }
    // Raw SQL / Community Structure seeds skip kernel StructureNode CRUD, so
    // emit once so the web sidebar reloads without a hard refresh (#657).
    emitKernelStructureChanged({
      entity: "plugin",
      action: "installed",
      id: pluginId,
      tenantId,
    });
  } catch (error) {
    try {
      removePluginKnowledge(getTenantDb(tenantId), pluginId);
      await pluginRuntime.uninstallPluginForTenant(pluginId, tenantId);
    } catch {
      // Restart reconciliation retries compensation from the failed durable state.
    }
    core
      .prepare(
        `UPDATE tenant_plugins SET state='failed', last_error=?,
         updated_at=datetime('now') WHERE tenant_id=? AND plugin_id=?`
      )
      .run(error instanceof Error ? error.message : String(error), tenantId, pluginId);
    throw error;
  }
}


/**
 * Policy (#653): on last-tenant uninstall, delete coding-root plugins/<id>
 * when the install root sits under that coding root. Plugin SQLite under
 * plugin-data/ is retained for reinstall recovery.
 */
export function deleteCodingRootPluginSource(opts: {
  tenantId: string;
  pluginId: string;
  pluginRoot: string;
  /** Test-only override so unit tests need not resolve a live coding root. */
  codingRootOverride?: string;
}): { deleted: boolean; path?: string } {
  const root = opts.pluginRoot.trim();
  if (!root) return { deleted: false };
  let codingRoot: string;
  if (opts.codingRootOverride?.trim()) {
    codingRoot = path.resolve(opts.codingRootOverride.trim());
  } else {
    try {
      codingRoot = resolveCodingRoot({ tenantId: opts.tenantId });
    } catch {
      return { deleted: false };
    }
  }
  const expected = path.resolve(codingRoot, "plugins", opts.pluginId);
  const resolved = path.resolve(root);
  const underExpected =
    resolved === expected ||
    resolved.startsWith(expected + path.sep);
  if (!underExpected) return { deleted: false };
  if (!fs.existsSync(expected)) return { deleted: false, path: expected };
  fs.rmSync(expected, { recursive: true, force: true });
  return { deleted: true, path: expected };
}
export async function uninstallPluginForTenant(
  core: CoreDatabase,
  tenantId: string,
  pluginId: string,
  opts?: { authorityExempt?: boolean }
): Promise<void> {
  if (!opts?.authorityExempt) {
    assertDeleteAllowed({
      tenantId,
      action: "uninstall_plugin",
    });
  }
  const existing = core
    .prepare(
      `SELECT plugin_root FROM tenant_plugins WHERE tenant_id=? AND plugin_id=?`
    )
    .get(tenantId, pluginId) as { plugin_root: string | null } | undefined;
  if (!existing) throw Object.assign(new Error("Plugin installation not found"), { status: 404 });
  const pluginRoot =
    existing.plugin_root?.trim() ||
    pluginRuntime.getPlugin(pluginId)?.pluginRoot ||
    "";
  const departmentIds =
    pluginRuntime.getPlugin(pluginId)?.manifest.departments ?? null;
  core
    .prepare(
      `UPDATE tenant_plugins SET state='uninstalling', desired_state='absent', last_error=NULL,
       updated_at=datetime('now') WHERE tenant_id=? AND plugin_id=?`
    )
    .run(tenantId, pluginId);
  try {
    removePluginKnowledge(getTenantDb(tenantId), pluginId);
    try {
      prunePluginStructureNodes(getTenantDb(tenantId), {
        pluginId,
        departmentIds,
      });
    } catch (pruneErr) {
      console.warn(
        `[plugins] Structure prune on uninstall failed for ${pluginId}:`,
        pruneErr instanceof Error ? pruneErr.message : pruneErr
      );
    }
    removePluginContributionsForPlugin(getTenantDb(tenantId), pluginId);
    await pluginRuntime.uninstallPluginForTenant(pluginId, tenantId);
    core.prepare(`DELETE FROM tenant_plugins WHERE tenant_id=? AND plugin_id=?`).run(
      tenantId,
      pluginId
    );
    // Retain plugin-data/{tenant}/{plugin}.sqlite on disk (reinstall recovery).
    // Close parent and Community-child handles so the next openPluginDb is clean.
    const child = getPluginChild(pluginId);
    if (child) {
      try {
        await child.call("pluginDb.close", { tenantId });
      } catch (err) {
        console.warn(
          "[plugin-lifecycle] community pluginDb.close failed",
          pluginId,
          tenantId,
          err
        );
      }
    }
    closePluginSqlite(pluginId, tenantId);
  } catch (error) {
    core
      .prepare(
        `UPDATE tenant_plugins SET state='failed', last_error=?,
         updated_at=datetime('now') WHERE tenant_id=? AND plugin_id=?`
      )
      .run(error instanceof Error ? error.message : String(error), tenantId, pluginId);
    throw error;
  }
  if (!core.prepare(`SELECT 1 FROM tenant_plugins WHERE plugin_id=? LIMIT 1`).get(pluginId)) {
    const toolNames = pluginRuntime
      .allTools()
      .filter((t) => t.pluginId === pluginId)
      .map((t) => t.name);
    try {
      const tenantDb = getTenantDb(tenantId);
      stripIntelligenceToolsAfterPluginUninstall(tenantDb, toolNames);
      scheduleCapabilityRebuild(tenantDb, "intelligence");
    } catch (stripErr) {
      console.warn(
        `[plugins] post-uninstall toolAllow strip failed for ${pluginId}:`,
        stripErr instanceof Error ? stripErr.message : stripErr
      );
    }
    unregisterObjectTypesByPlugin(pluginId);
    pluginRuntime.unregister(pluginId);
    if (pluginRoot) {
      try {
        revokeCapabilityGrants(pluginRoot);
      } catch {
        /* grants file may already be gone with the install tree */
      }
    }
    try {
      deleteCodingRootPluginSource({ tenantId, pluginId, pluginRoot });
    } catch (delErr) {
      console.warn(
        `[plugins] coding-root source delete failed for ${pluginId}:`,
        delErr instanceof Error ? delErr.message : delErr
      );
    }
  }
  // Sidebar refresh (#657); Structure rows pruned above (#658).
  emitKernelStructureChanged({
    entity: "plugin",
    action: "uninstalled",
    id: pluginId,
    tenantId,
  });
}

export async function activatePluginForTenant(
  core: CoreDatabase,
  tenantId: string,
  pluginRoot: string,
  opts: { buildIfNeeded?: boolean; installForTenant?: boolean; reload?: boolean } = {}
): Promise<ActivatePluginResult> {
  assertDeployAllowed({
    tenantId,
    action: "activate_plugin",
  });
  const resolved = assertLivePluginRoot(pluginRoot);
  try {
    assertPluginDataPlane(readGodmodePluginManifest(resolved));
  } catch (err) {
    throw isPluginLoopError(err)
      ? err
      : new PluginLoopError(
          "manifest",
          err instanceof Error ? err.message : String(err)
        );
  }
  let built = false;
  try {
    built =
      opts.buildIfNeeded === false
        ? false
        : await ensurePluginBuilt(resolved, {
            tenantId,
            action: "activate_plugin",
          });
  } catch (err) {
    if (isPluginLoopError(err)) throw err;
    throw new PluginLoopError(
      "build",
      err instanceof Error ? err.message : String(err)
    );
  }
  try {
    prepareHostPackageLinks(resolved);
    const load = await loadPluginFromRoot(resolved, { reload: opts.reload });
    persistPluginPath(core, resolved);
    if (opts.installForTenant !== false) {
      await installPluginForTenant(core, tenantId, load.pluginId, resolved);
    }
    return {
      pluginId: load.pluginId,
      pluginRoot: resolved,
      installed: opts.installForTenant !== false,
      built,
      reloaded: load.reloaded,
    };
  } catch (err) {
    throw toPluginLoopError(err);
  }
}

export async function loadPluginsForBoot(): Promise<LoadPluginsResult> {
  const loaded: string[] = [];
  const errors: Array<{ path: string; error: string }> = [];
  for (const pluginRoot of discoverPluginRoots()) {
    try {
      prepareHostPackageLinks(pluginRoot);
      const result = await loadPluginFromRoot(pluginRoot, { reload: false });
      loaded.push(result.pluginId);
    } catch (error) {
      errors.push({
        path: pluginRoot,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { loaded, errors };
}

export async function reconcilePluginLifecycle(
  core: CoreDatabase,
  operatorTenantId: string,
  operatorDb: AppDatabase
): Promise<void> {
  ensureTenantPluginsStorage(core);

  if (shouldAutoInstallLoadedPluginsOntoOperator()) {
    for (const plugin of pluginRuntime.loaded) {
      try {
        const row = core
          .prepare(
            `SELECT state, desired_state FROM tenant_plugins WHERE tenant_id=? AND plugin_id=?`
          )
          .get(operatorTenantId, plugin.manifest.id) as
          | { state: string; desired_state: string }
          | undefined;
        if (!row) {
          const hasExistingStructure = (plugin.manifest.departments ?? []).some(
            (departmentId) =>
              Boolean(
                operatorDb
                  .prepare(`SELECT 1 FROM structure_nodes WHERE id=?`)
                  .get(departmentId)
              )
          );
          if (hasExistingStructure) {
            core
              .prepare(
                `INSERT INTO tenant_plugins
                 (tenant_id, plugin_id, version, plugin_root, state, desired_state, updated_at)
                 VALUES (?, ?, ?, ?, 'active', 'active', datetime('now'))`
              )
              .run(
                operatorTenantId,
                plugin.manifest.id,
                plugin.manifest.version,
                plugin.pluginRoot
              );
          } else {
            await installPluginForTenant(
              core,
              operatorTenantId,
              plugin.manifest.id,
              plugin.pluginRoot
            );
          }
        } else if (row.state !== "active" && row.desired_state !== "absent") {
          await installPluginForTenant(
            core,
            operatorTenantId,
            plugin.manifest.id,
            plugin.pluginRoot
          );
        }
      } catch (error) {
        console.warn(
          `[plugins] operator lifecycle reconcile failed for ${plugin.manifest.id}:`,
          error instanceof Error ? error.message : error
        );
      }
    }
  } else {
    console.log(
      "[plugins] SaaS: skipping operator auto-install of host-wide loaded plugins (control plane)"
    );
  }

  // Installs created before the contribution registry existed still need their
  // declared departments attributed to the plugin, or their pages merge into
  // the owner's personal Directory tree.
  const allPluginIds = (
    core
      .prepare(`SELECT plugin_id FROM tenant_plugins WHERE state='active'`)
      .all() as Array<{ plugin_id: string }>
  ).map((r) => r.plugin_id);
  const activeInstalls = core
    .prepare(
      `SELECT tenant_id, plugin_id FROM tenant_plugins WHERE state='active'`
    )
    .all() as Array<{ tenant_id: string; plugin_id: string }>;
  for (const row of activeInstalls) {
    const loaded = pluginRuntime.getPlugin(row.plugin_id);
    if (!loaded?.manifest.departments?.length) continue;
    try {
      cleanupWrongPluginContributions(
        getTenantDb(row.tenant_id),
        row.plugin_id,
        []
      );
      syncPluginStructureContributions(
        getTenantDb(row.tenant_id),
        row.plugin_id,
        loaded.manifest.departments
      );
    } catch (error) {
      console.warn(
        `[plugins] contribution sync failed for ${row.tenant_id}/${row.plugin_id}:`,
        error instanceof Error ? error.message : error
      );
    }
  }

  const interrupted = core
    .prepare(
      `SELECT tenant_id, plugin_id, desired_state FROM tenant_plugins
       WHERE state<>'active' ORDER BY tenant_id, plugin_id`
    )
    .all() as Array<{
      tenant_id: string;
      plugin_id: string;
      desired_state: "active" | "absent";
    }>;
  for (const row of interrupted) {
    try {
      if (row.desired_state === "absent") {
        await uninstallPluginForTenant(core, row.tenant_id, row.plugin_id, {
          authorityExempt: true,
        });
      } else if (pluginRuntime.hasPlugin(row.plugin_id)) {
        await installPluginForTenant(core, row.tenant_id, row.plugin_id);
      }
    } catch (error) {
      console.warn(
        `[plugins] lifecycle reconciliation failed for ${row.tenant_id}/${row.plugin_id}:`,
        error instanceof Error ? error.message : error
      );
    }
  }

  const rows = core
    .prepare(
      `SELECT tenant_id, plugin_id, plugin_root FROM tenant_plugins
       WHERE state='active' ORDER BY tenant_id, plugin_id`
    )
    .all() as Array<{ tenant_id: string; plugin_id: string; plugin_root: string | null }>;
  for (const row of rows) {
    const loaded = pluginRuntime.getPlugin(row.plugin_id);
    if (!loaded) continue;
    try {
      registerPluginObjectTypes(loaded.manifest);
      applyPluginObjectTypeSeeds(getTenantDb(row.tenant_id), loaded.manifest);
      syncPluginKnowledgeForTenant(
        row.tenant_id,
        row.plugin_id,
        row.plugin_root ?? loaded.pluginRoot
      );
    } catch (error) {
      // Fail closed for new activate/build; never take down Bridge boot for one plugin.
      console.warn(
        `[plugins] ObjectType seed/reconcile failed for ${row.tenant_id}/${row.plugin_id}:`,
        error instanceof Error ? error.message : error
      );
      try {
        core
          .prepare(
            `UPDATE tenant_plugins SET state='failed', last_error=?,
             updated_at=datetime('now') WHERE tenant_id=? AND plugin_id=?`
          )
          .run(
            error instanceof Error ? error.message : String(error),
            row.tenant_id,
            row.plugin_id
          );
      } catch {
        /* durable state update best-effort */
      }
    }
  }

  await pruneSaasOperatorTenantPluginResidueOnce(core, operatorTenantId);
}

export function syncInstalledPluginKnowledge(core: CoreDatabase, tenantId: string): void {
  for (const row of listInstalledPlugins(core, tenantId)) {
    const root = row.plugin_root ?? pluginRuntime.getPlugin(row.plugin_id)?.pluginRoot;
    if (root) syncPluginKnowledgeForTenant(tenantId, row.plugin_id, root);
  }
}
