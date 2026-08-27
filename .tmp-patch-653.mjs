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
// 1) Cursor Cloud same-chat catalog refresh
// ---------------------------------------------------------------------------
{
  const rel = "apps/bridge/src/services/agents/cursor-cloud-backend.ts";
  let s = load(rel);
  const nl = s.includes("\r\n") ? "\r\n" : "\n";

  if (!s.includes("CATALOG_CHANGING_TOOL_NAMES")) {
    mustInclude(s, `function buildCustomTools(${nl}`, "buildCustomTools");
    s = s.replace(
      `function buildCustomTools(${nl}`,
      `/** Tools that mutate the live tool catalog mid-chat (#653 / #645). */${nl}` +
        `export const CATALOG_CHANGING_TOOL_NAMES = new Set([${nl}` +
        `  "install_plugin",${nl}` +
        `  "scaffold_plugin",${nl}` +
        `  "build_plugin",${nl}` +
        `]);${nl}${nl}` +
        `const CATALOG_REFRESH_CONTINUE_PROMPT =${nl}` +
        `  "Plugin tools were just installed and are now available in this chat. Continue the user's task using the new tools (prove create + list if that was the goal).";${nl}${nl}` +
        `function buildCustomTools(${nl}`
    );
  }

  if (!s.includes("onCatalogChanged?: () => void")) {
    const oldSig =
      `function buildCustomTools(${nl}` +
      `  req: AgentRunRequest,${nl}` +
      `  db: AppDatabase,${nl}` +
      `  toolCtx: ToolExecContext,${nl}` +
      `  chatMode?: IntelligenceChatMode${nl}` +
      `)`;
    const newSig =
      `function buildCustomTools(${nl}` +
      `  req: AgentRunRequest,${nl}` +
      `  db: AppDatabase,${nl}` +
      `  toolCtx: ToolExecContext,${nl}` +
      `  chatMode?: IntelligenceChatMode,${nl}` +
      `  onCatalogChanged?: () => void${nl}` +
      `)`;
    mustInclude(s, oldSig, "buildCustomTools signature");
    s = s.replace(oldSig, newSig);
  }

  if (!s.includes("CATALOG_CHANGING_TOOL_NAMES.has(name)")) {
    const marker =
      `req.onToolResult?.(name, scrubbedResult, context.toolCallId, false);${nl}` +
      `          return scrubbed;`;
    const hook =
      `req.onToolResult?.(name, scrubbedResult, context.toolCallId, false);${nl}` +
      `          if (CATALOG_CHANGING_TOOL_NAMES.has(name)) {${nl}` +
      `            onCatalogChanged?.();${nl}` +
      `            if (req.refreshToolSchemas) {${nl}` +
      `              const nextSchemas = req.refreshToolSchemas();${nl}` +
      `              const extras = buildCustomTools(${nl}` +
      `                { ...req, toolSchemas: nextSchemas },${nl}` +
      `                db,${nl}` +
      `                toolCtx,${nl}` +
      `                chatMode${nl}` +
      `              );${nl}` +
      `              for (const [extraName, tool] of Object.entries(extras)) {${nl}` +
      `                if (!(extraName in tools)) tools[extraName] = tool;${nl}` +
      `              }${nl}` +
      `            }${nl}` +
      `          }${nl}` +
      `          return scrubbed;`;
    mustInclude(s, marker, "success onToolResult marker");
    s = s.replace(marker, hook);
  }

  if (!s.includes("let catalogDirty = false")) {
    const old =
      `const customTools = buildCustomTools(req, this.db, toolCtx, chatMode);`;
    const neu =
      `let catalogDirty = false;${nl}` +
      `    let customTools = buildCustomTools(req, this.db, toolCtx, chatMode, () => {${nl}` +
      `      catalogDirty = true;${nl}` +
      `    });`;
    mustInclude(s, old, "customTools init");
    s = s.replace(old, neu);
  }

  if (!s.includes("const toolsFingerprint =")) {
    const oldFp =
      `const fingerprint = cursorCloudCacheFingerprint(${nl}` +
      `      modelId,${nl}` +
      `      systemHash(sys),${nl}` +
      `      paramsHash,${nl}` +
      `      cursorSettingSourcesFingerprint(effectiveSettingSources),${nl}` +
      `      sdkMode,${nl}` +
      `      mcpKey,${nl}` +
      `      cursorSdkSandboxFingerprint(sandboxEnabled),${nl}` +
      `      cursorToolSchemasFingerprint(req.toolSchemas ?? Object.keys(customTools).map((name) => ({${nl}` +
      `        function: { name },${nl}` +
      `      })))${nl}` +
      `    );`;
    const newFp =
      `const toolsFingerprint = (tools: typeof customTools) =>${nl}` +
      `      cursorToolSchemasFingerprint(${nl}` +
      `        Object.keys(tools).map((name) => ({ function: { name } }))${nl}` +
      `      );${nl}` +
      `    let fingerprint = cursorCloudCacheFingerprint(${nl}` +
      `      modelId,${nl}` +
      `      systemHash(sys),${nl}` +
      `      paramsHash,${nl}` +
      `      cursorSettingSourcesFingerprint(effectiveSettingSources),${nl}` +
      `      sdkMode,${nl}` +
      `      mcpKey,${nl}` +
      `      cursorSdkSandboxFingerprint(sandboxEnabled),${nl}` +
      `      toolsFingerprint(customTools)${nl}` +
      `    );`;
    mustInclude(s, oldFp, "fingerprint block");
    s = s.replace(oldFp, newFp);
  }

  if (!s.includes("catalogDirty && req.refreshToolSchemas")) {
    const oldTry =
      `try {${nl}` +
      `      return await runOnce(false);${nl}` +
      `    } catch (err) {`;
    const newTry =
      `try {${nl}` +
      `      let answer = await runOnce(false);${nl}` +
      `      if (catalogDirty && req.refreshToolSchemas && !req.abortSignal?.aborted) {${nl}` +
      `        const nextSchemas = req.refreshToolSchemas();${nl}` +
      `        customTools = buildCustomTools(${nl}` +
      `          { ...req, toolSchemas: nextSchemas },${nl}` +
      `          this.db,${nl}` +
      `          toolCtx,${nl}` +
      `          chatMode,${nl}` +
      `          () => {${nl}` +
      `            catalogDirty = true;${nl}` +
      `          }${nl}` +
      `        );${nl}` +
      `        fingerprint = cursorCloudCacheFingerprint(${nl}` +
      `          modelId,${nl}` +
      `          systemHash(sys),${nl}` +
      `          paramsHash,${nl}` +
      `          cursorSettingSourcesFingerprint(effectiveSettingSources),${nl}` +
      `          sdkMode,${nl}` +
      `          mcpKey,${nl}` +
      `          cursorSdkSandboxFingerprint(sandboxEnabled),${nl}` +
      `          toolsFingerprint(customTools)${nl}` +
      `        );${nl}` +
      `        evictCursorSdkAgent(chatKey);${nl}` +
      `        const priorMessages = req.messages;${nl}` +
      `        req.messages = [${nl}` +
      `          ...priorMessages,${nl}` +
      `          { role: "user", content: CATALOG_REFRESH_CONTINUE_PROMPT },${nl}` +
      `        ];${nl}` +
      `        try {${nl}` +
      `          const cont = await runOnce(true);${nl}` +
      `          if (cont?.trim()) {${nl}` +
      `            answer = [answer, cont].filter((p) => p?.trim()).join("\\n\\n");${nl}` +
      `          }${nl}` +
      `        } finally {${nl}` +
      `          req.messages = priorMessages;${nl}` +
      `        }${nl}` +
      `      }${nl}` +
      `      return answer;${nl}` +
      `    } catch (err) {`;
    mustInclude(s, oldTry, "try/runOnce(false)");
    s = s.replace(oldTry, newTry);
  }

  save(rel, s);
}

// ---------------------------------------------------------------------------
// 2) backend comment
// ---------------------------------------------------------------------------
{
  const rel = "apps/bridge/src/services/agents/backend.ts";
  let s = load(rel);
  s = s.replace(
    `Recompute advertised tools mid-run (e.g. after install_plugin merges
   * new plugin tools into toolAllow). Provider backends call this before the
   * next model iteration; Cursor Cloud relies on the next user turn + fingerprint.`,
    `Recompute advertised tools mid-run (e.g. after install_plugin merges
   * new plugin tools into toolAllow). Provider backends call this before the
   * next model iteration; Cursor Cloud also refreshes mid-chat after catalog
   * tools and continues the same turn with a rebuilt fingerprint.`
  );
  save(rel, s);
}

// ---------------------------------------------------------------------------
// 3) workflow timeoutMs
// ---------------------------------------------------------------------------
{
  const rel = "apps/bridge/src/services/ai-workflows.ts";
  let s = load(rel);
  const nl = s.includes("\r\n") ? "\r\n" : "\n";
  if (!s.includes("timeoutMs:")) {
    const old =
      `runBoundedSubagentDelegation({${nl}` +
      `    agentId,${nl}` +
      `    run: () =>${nl}` +
      `      runSubagent({`;
    const neu =
      `runBoundedSubagentDelegation({${nl}` +
      `    agentId,${nl}` +
      `    timeoutMs:${nl}` +
      `      cfg.timeoutMs != null && Number.isFinite(Number(cfg.timeoutMs))${nl}` +
      `        ? Number(cfg.timeoutMs)${nl}` +
      `        : undefined,${nl}` +
      `    run: () =>${nl}` +
      `      runSubagent({`;
    mustInclude(s, old, "workflow delegation call");
    s = s.replace(old, neu);
    save(rel, s);
  } else {
    console.log("ai-workflows already has timeoutMs");
  }
}

// ---------------------------------------------------------------------------
// 4) db scaffold dogfood hardening + v28
// ---------------------------------------------------------------------------
{
  const rel = "apps/bridge/src/db.ts";
  let s = load(rel);
  const nl = s.includes("\r\n") ? "\r\n" : "\n";

  const oldImpl =
    `        autoApproveTools: [${nl}` +
    `          "read_file",${nl}` +
    `          "edit_file",${nl}` +
    `          "write_file",${nl}` +
    `          "grep",${nl}` +
    `          "glob",${nl}` +
    `          "list_dir",${nl}` +
    `        ],${nl}` +
    `        maxIterations: 16,${nl}` +
    `      },`;
  const neuImpl =
    `        autoApproveTools: [${nl}` +
    `          "read_file",${nl}` +
    `          "edit_file",${nl}` +
    `          "write_file",${nl}` +
    `          "grep",${nl}` +
    `          "glob",${nl}` +
    `          "list_dir",${nl}` +
    `        ],${nl}` +
    `        maxIterations: 12,${nl}` +
    `        timeoutMs: 300_000,${nl}` +
    `      },`;
  if (s.includes(oldImpl)) s = s.replace(oldImpl, neuImpl);
  else if (!s.includes("timeoutMs: 300_000")) {
    mustInclude(s, oldImpl, "implement autoApprove/maxIterations");
  }

  const oldSys =
    '"Follow the plugin-authoring skill already loaded via use_skill. Keep all plugin business data on host.openPluginDb. Register an ObjectType with a RecordAdapter over openPluginDb (domain scaffold helper). Never set dataPlane core-records or native workspace ObjectTypes to bypass gates. Do not hand-register primary CRUD tools.",';
  const neuSys =
    '"Follow the plugin-authoring skill already loaded via use_skill. Keep all plugin business data on host.openPluginDb. Register an ObjectType with a RecordAdapter over openPluginDb (domain scaffold helper). Never set dataPlane core-records or native workspace ObjectTypes to bypass gates. Do not hand-register primary CRUD tools. Finish the ObjectType + adapter edits and stop. If blocked, report the blocker clearly instead of looping.",';
  if (s.includes(oldSys)) s = s.replace(oldSys, neuSys);

  s = s.replace(
    "If MCP tool catalog has not refreshed, tell the user to re-run those tools after a moment.",
    "Prefer generated ObjectType tools in this same chat; the host refreshes the catalog after install_plugin."
  );

  if (!s.includes("scaffold_domain_plugin_workflow_dogfood_v3")) {
    const oldMig =
      `  {${nl}` +
      `    version: 27,${nl}` +
      `    name: "scaffold_domain_plugin_workflow_ot_v2",${nl}` +
      `    up: migrateScaffoldDomainPluginWorkflowOtV2,${nl}` +
      `  },${nl}` +
      `] as const;`;
    const neuMig =
      `  {${nl}` +
      `    version: 27,${nl}` +
      `    name: "scaffold_domain_plugin_workflow_ot_v2",${nl}` +
      `    up: migrateScaffoldDomainPluginWorkflowOtV2,${nl}` +
      `  },${nl}` +
      `  {${nl}` +
      `    version: 28,${nl}` +
      `    name: "scaffold_domain_plugin_workflow_dogfood_v3",${nl}` +
      `    up: migrateScaffoldDomainPluginWorkflowDogfoodV3,${nl}` +
      `  },${nl}` +
      `] as const;`;
    mustInclude(s, oldMig, "migration v27 tail");
    s = s.replace(oldMig, neuMig);

    const oldFn =
      `/** Refresh scaffold-domain-plugin graph for ObjectType + openPluginDb prove path (#654). */${nl}` +
      `function migrateScaffoldDomainPluginWorkflowOtV2(db: Database.Database): void {${nl}` +
      `  ensureScaffoldDomainPluginWorkflow(db);${nl}` +
      `}`;
    const neuFn =
      oldFn +
      `${nl}${nl}` +
      `/** Harden implement timeout / fail-loud copy for domain dogfood (#653). */${nl}` +
      `function migrateScaffoldDomainPluginWorkflowDogfoodV3(db: Database.Database): void {${nl}` +
      `  ensureScaffoldDomainPluginWorkflow(db);${nl}` +
      `}`;
    mustInclude(s, oldFn, "ot v2 migrate fn");
    s = s.replace(oldFn, neuFn);
  }

  save(rel, s);
}

console.log("phase A complete");
