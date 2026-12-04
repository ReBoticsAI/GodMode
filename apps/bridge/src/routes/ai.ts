import { Router, type Request, type Response } from "express";
import { v4 as uuidv4 } from "uuid";
import {
  resolveOpencodeConsoleApiKey,
  setOpencodeConsoleModelCache,
} from "../services/opencode-console-platform.js";
import type { EventEmitter } from "node:events";
import { config } from "../config.js";
import { requireEditorForMutation, getReqTenantDb } from "../services/auth/middleware.js";
import {
  assertChannelAgentWriteAllowed,
  channelAgentWriteForbiddenMessage,
} from "../services/channel-agent-acl.js";
import { DmError } from "../services/dm-service.js";
import {
  assertSpendAllowed,
  isSpendAuthorityError,
} from "../services/authority/spend-authority.js";
import {
  assertAgentExecutionAllowed,
  isAgentPauseAuthorityError,
} from "../services/authority/agent-pause-authority.js";
import type { AppDatabase } from "../db.js";
import type { LlmManager } from "../services/llm-manager.js";
import { AI_CHAT_COMMANDS } from "../services/ai-commands-registry.js";
import {
  loadPromptFlowConfig,
  savePromptFlowConfig,
  assemblePrompt,
  getSemanticMemoriesText,
  type PromptFlowConfig,
} from "../services/prompt-assembler.js";
import { getCapabilitiesText } from "../services/capability-rag.js";
import {
  indexMemory,
  removeMemoryFromIndex,
} from "../services/embeddings/memory-embeddings.js";
import { getEmbedQueueMetrics } from "../services/embeddings/embed-queue.js";
import {
  countCapabilityIndex,
  rebuildAllAgentCapabilityIndexes,
} from "../services/capability-index.js";
import {
  listAiRules,
  updateAiRuleState,
  setAiRuleStatus,
  deleteRuleFile,
} from "../services/ai-rules.js";
import {
  listAiSkills,
  loadSkillBody,
  updateAiSkillState,
  setAiSkillStatus,
  deleteSkillFile,
} from "../services/ai-skills.js";
import {
  listArtifacts,
  getArtifact,
  readArtifact,
  saveArtifact,
  deleteArtifact,
} from "../services/ai-artifacts.js";
import { AI_TOOL_REGISTRY, listVisibleTools } from "../services/ai-tools-registry.js";
import { normalizeTodoItems } from "../services/ai-tool-executor.js";
import { reconcileParentProgress } from "../services/card-progress.js";
import { NEVER_AUTO_APPROVE } from "../services/confirm-policy.js";
import {
  runAgentChat,
  resolveToolConfirmation,
  waitForToolConfirmation,
  type AgentContentPart,
  type AgentMessage,
} from "../services/ai-agent.js";
import {
  historyToAgentMessages,
  type HistoryTurn,
} from "../services/chat-history.js";
import {
  applyCompactionSummary,
  fallbackCharCompact,
  prepareCompactedHistory,
  runCompactionSummary,
} from "../services/session-compaction.js";
import {
  readChatCompactionBoundary,
  writeChatCompactionBoundary,
} from "../services/chat-compaction-store.js";
import {
  createSchedule,
  deleteSchedule,
  listSchedules,
  updateSchedule,
  type AiScheduler,
} from "../services/ai-scheduler.js";
import {
  createWorkflow,
  listWorkflows,
  updateWorkflow,
  type AiWorkflow,
} from "../services/ai-workflows.js";
import type { AiQueueWorker } from "../services/ai-queue-worker.js";
import { AUTONOMOUS_RUNNER_ID } from "../services/ai-queue-worker.js";
import {
  getAiTrainingManager,
  type AiTrainingManager,
} from "../services/ai-training-manager.js";
import {
  getResearchRun,
  listResearchRuns,
} from "../services/ai-research-runs.js";
import type { EmbeddingManager } from "../services/embeddings/embedding-manager.js";
import type { ReflectionService } from "../services/reflection-service.js";
import type { MemoryMaintenanceService } from "../services/memory-maintenance.js";
import { getHybridWikiText } from "../services/wiki-rag.js";
import {
  bindNotebookChatSession,
  getNotebook,
  getNotebookWikiOverride,
  updateNotebook,
} from "../services/notebook-service.js";
import {
  getReflectionConfig,
  patchReflectionConfig,
} from "../services/reflection-config.js";
import {
  approveReflectionProposal,
  listReflectionProposals,
  rejectReflectionProposal,
} from "../services/reflection-proposals.js";
import {
  getRsiAutonomy,
  listRsiCapabilityGaps,
  listRsiRuns,
  patchRsiAutonomy,
  recordRsiCapabilityGap,
  rollbackRsiRun,
  runRsiCycle,
} from "../services/rsi-autonomy.js";
import {
  listHarnessComponents,
  proposeHarnessEdit,
  readHarnessComponent,
  type HarnessComponentId,
} from "../services/harness-components.js";
import {
  AiDatasetBuilder,
  type DatasetSource,
} from "../services/ai-dataset-builder.js";
import {
  listAgents,
  getAgent,
  createAgent,
  updateAgent,
  deleteAgent,
  listSecrets,
  createSecret,
  deleteSecret,
  resolveVaultOwnerInput,
  resolveSecretByName,
} from "../services/agents/agents-db.js";
import { migrateGithubConnectToUserVault } from "../services/github-integration.js";
import {
  listAgentAccounts,
  createAgentApiKeyAccount,
  revokeAgentAccount,
} from "../services/agents/agent-accounts.js";
import { resolveAgent, getBackend } from "../services/agents/registry.js";
import {
  agentCanRunWithoutLocalLlm,
  clearCursorCloudAgentCache,
  cursorSdkSandboxEnabled,
} from "../services/agents/cursor-cloud-backend.js";
import {
  getCursorAuthStatus,
  upsertCursorApiKey,
  removeCursorApiKey,
  listCursorSubscriptionModels,
  peekCachedCursorCliAuth,
  refreshCursorCliAuthInBackground,
  startCursorCliLoginUrl,
  normalizeCursorVaultSecret,
  invalidateCursorModelsCache,
  resolveCursorApiKey,
} from "../services/cursor-subscription.js";
import { listCliHarnesses } from "../services/agents/cli-harness-catalog.js";
import {
  peekCachedCliHarnessProbe,
  probeCliHarness,
} from "../services/agents/cli-harness-auth.js";
import { markLlmReady } from "../services/onboarding.js";
import { listModelCatalog, selectIntelligenceModel } from "../services/model-catalog.js";
import {
  GODMODE_AUTO_TRANSPORT,
  isGodModeAutoModelId,
  isGodModeAutoSecretId,
  isGodModeInferenceSupplySecretId,
  resolveGodModeInferenceSupplyKey,
} from "../services/godmode-inference-supply.js";
import {
  isUserAutoModelId,
  isUserAutoSecretId,
  isUserAutoTransport,
  resolveUserVaultSupplyKey,
  userHasInferenceSupply,
} from "../services/user-inference-supply.js";
import { inheritWorkspaceChatInference } from "../services/workspace-chat-inference.js";
import {
  getPublicChatEntitlement,
  isVisitorChatToolAllowed,
  pinAgentToVisitorModel,
  resolveChatAgentIdForEntitlement,
  visitorChatAgentAllowed,
} from "../services/public-channels.js";
import {
  resolveAutoRoute,
  recordQuotaAttempt,
  initialAdvertisedToolNames,
  expandToolNames,
  isToolishUserText,
  isToolSet,
  toolPolicyFromToolSet,
  MAX_TOOL_EXPAND_PER_TURN,
  REQUEST_TOOLS_NAME,
  type AutoRouteResult,
} from "../services/inference-router/index.js";
import {
  applyForcedRosterToAgent,
  resolveForcedRosterEntry,
} from "../services/inference-router/force-roster.js";
import {
  findActiveGodModeInferenceGrant,
  godModeInferenceRetailUsd,
  isGrantSpendable,
  parseGodModeInferenceUsage,
  recordGodModeInferenceSpend,
  turnCostUsd,
} from "../services/godmode-inference-grants.js";
import {
  interestModelGuide,
  pathModelGuide,
  isSignupGuideModeEnabled,
  FIRST_KEY_GUIDE_HARNESS_DELTA,
  SIGNUP_GUIDE_HARNESS_DELTA,
  signupGuideVisualChatDelta,
  TRIAL_PAY_GODMODE_PATH,
} from "../services/trial-inference.js";
import { getPassengerModeHarnessBlock } from "../services/harness-prompt.js";
import {
  applyProfileSampling,
  filterSchemasForProfile,
  resolveProfileForAgent,
} from "../services/model-profiles/index.js";
import { getToolSchemasForLlm } from "../services/ai-tools-registry.js";
import {
  filterSchemasForSignupGuide,
  resolveGuideChoice,
  resolvePublicResource,
} from "../services/guide-ui-tools.js";
import {
  inferVisitorGuideIntent,
  listVisitorGuideAttempts,
  recordVisitorGuideAttempt,
  visitorIntentHarnessHint,
} from "../services/visitor-guide-attempts.js";
import {
  filterSchemasOutsideSignupGuide,
  resolveSupportIntakeGuide,
  shouldBypassSignupGuideForSupport,
  supportPathModelGuide,
} from "../services/support-intake.js";
import { globFiles, listDir, resolveCodingRoot } from "../services/coding/fs-tools.js";
import { codingUiAllowed } from "../services/coding/coding-ui-access.js";
import { enrichPlatformContextWithGit } from "../services/coding/git-workspace.js";
import { createCodingWorkspaceRouter } from "./coding-workspace.js";
import { createBrowserStageRouter } from "./browser-stage.js";
import { createComputerStageRouter } from "./computer-stage.js";
import {
  collectCursorMcpDiscovery,
  enrichPlatformContextWithMcp,
  isValidMcpServerName,
  loadCursorMcpServersForSdk,
  MAX_SDK_MCP_SERVERS,
  parseMcpServerConfig,
  resolveMcpDiscoveryExecution,
  resolveMcpFromWorkspace,
  type CursorSdkMcpServerConfig,
} from "../services/coding/cursor-mcp-config.js";
import {
  ensureBridgeMcpHost,
  getBridgeMcpStatusesForAgent,
  parseVaultSecretRef,
  resolveBridgeMcpHostEnabled,
} from "../services/coding/mcp-host.js";
import {
  getWorkspaceMcpOverlay,
  setWorkspaceMcpServers,
} from "../services/coding/mcp-workspace-store.js";
import { resolveCursorSettingSources } from "../services/agents/cursor-cloud-backend.js";
import {
  syncCursorWorkspaceKnowledge,
} from "../services/knowledge-store.js";
import type { AiAgent } from "../services/agents/types.js";
import type { IntelligenceChatMode } from "../services/chat-mode.js";
import type { CodeAutonomyLevel } from "../services/agents/agents-db.js";
import {
  listAssignments,
  setAssignment,
  resolveAgentForPage,
  isAssignmentScopeType,
  AssignmentError,
} from "../services/ai-agent-assignments.js";
import { listPlatformActions } from "../services/platform-scope.js";
import {
  getCloudDb,
  getSharedChatSession,
  listSharedChatSessionsForUser,
  type CoreSharedChatSession,
  type ShareGrantRole,
} from "../core-db.js";
import { resolveShareAccess } from "../services/share-service.js";
import { refreshScheduler } from "../services/scheduler.js";
import { getTenantDb, pinTenantDb, unpinTenantDb } from "../tenant-registry.js";
import { getShareBroker, broadcastCardActivity } from "../ws-broker.js";
import { createRecord, KernelError } from "../kernel/record-api.js";
import type { OperationContext } from "../kernel/adapter-registry.js";
import { ensureAgentProject } from "../services/user-productivity.js";
import { summarizeRunCardTitle } from "../services/run-card-title.js";
import {
  beginActiveWorkRunCard,
  completeActiveWorkRunCard,
  shouldBeginActiveWorkRunCard,
  formatActiveWorkHostContext,
} from "../services/active-work-run-card.js";
import {
  appendChatTurnCheckpoint,
  checkpointFromToolResult,
  markChatTurnIdle,
  markChatTurnRunning,
  shouldKeepInterruptedTurnRunning,
  readChatTurnState,
} from "../services/chat-turn-state.js";
import {
  setAiChatTurnHandlers,
} from "../services/ai-chat-turn.js";

export type { PlatformContext } from "../types/platform-context.js";
import type { PlatformContext } from "../types/platform-context.js";

function maybeSyncCursorWorkspaceKnowledge(
  db: AppDatabase,
  agent: AiAgent | null | undefined,
  tenantId: string | null | undefined,
  workspace?: string
): void {
  if (!agent || agent.backend === "cursor_cloud") return;
  const root = resolveCodingRoot({
    tenantId,
    root: workspace?.trim() || undefined,
  });
  syncCursorWorkspaceKnowledge(db, root);
}

function mcpExecutionForAgent(
  agent: AiAgent | null | undefined,
  opts?: { tenantId?: string | null; workspace?: string }
) {
  const cwd = resolveCodingRoot({
    tenantId: opts?.tenantId,
    root: opts?.workspace?.trim() || undefined,
  });
  const mcpFromWorkspace = resolveMcpFromWorkspace(
    agent?.config as { mcpFromWorkspace?: unknown },
    { isSaas: config.isSaas }
  );
  const sdkSandbox = cursorSdkSandboxEnabled();
  const bridgeHost = resolveBridgeMcpHostEnabled({
    backend: agent?.backend,
    mcpFromWorkspace: (agent?.config as { mcpFromWorkspace?: unknown })
      ?.mcpFromWorkspace,
    isSaas: config.isSaas,
    sdkSandboxEnabled: sdkSandbox,
  });
  // cursor_cloud: Bridge host on sandboxed SaaS; else SDK inline when MCP on.
  // Other backends: Bridge host gate only.
  const forDiscovery =
    agent?.backend === "cursor_cloud" ? mcpFromWorkspace : bridgeHost;
  return resolveMcpDiscoveryExecution({
    backend: agent?.backend,
    mcpFromWorkspace: forDiscovery,
    hasProjectSettingSources:
      resolveCursorSettingSources(cwd).includes("project"),
    bridgeHostForCursorCloud:
      agent?.backend === "cursor_cloud" && bridgeHost,
  });
}

async function ensureMcpHostBeforeRun(opts: {
  agent: AiAgent;
  tenantId?: string | null;
  db: AppDatabase;
}): Promise<void> {
  const cfg = (opts.agent.config ?? {}) as {
    workspace?: unknown;
    mcpFromWorkspace?: unknown;
    mcpDisabledServers?: unknown;
  };
  const enabled = resolveBridgeMcpHostEnabled({
    backend: opts.agent.backend,
    mcpFromWorkspace: cfg.mcpFromWorkspace,
    isSaas: config.isSaas,
    sdkSandboxEnabled: cursorSdkSandboxEnabled(),
  });
  const agentWorkspace =
    typeof cfg.workspace === "string" ? cfg.workspace : undefined;
  const root = resolveCodingRoot({
    tenantId: opts.tenantId,
    root: agentWorkspace?.trim() || undefined,
  });
  const disabled = Array.isArray(cfg.mcpDisabledServers)
    ? cfg.mcpDisabledServers.filter((n): n is string => typeof n === "string")
    : [];
  await ensureBridgeMcpHost({
    tenantId: opts.tenantId,
    agentId: opts.agent.id,
    codingRoot: root,
    enabled,
    disabled,
    workspace: getWorkspaceMcpOverlay(opts.db),
    resolveVaultSecret: (name) =>
      resolveSecretByName(opts.db, name, opts.agent.id),
  });
}

interface ChatMessagePart {
  type: "text" | "image_url";
  text?: string;
  image_url?: { url: string };
}

interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | ChatMessagePart[];
  tool_calls?: AgentMessage["tool_calls"];
  tool_call_id?: string;
  name?: string;
}

function parseThinking(content: string): { thinking: string | null; answer: string } {
  let working = content;

  // Gemma 4 native thought channel: <|channel>thought\n...\n<channel|>
  const channelRe = /<\|channel>thought\n([\s\S]*?)<channel\|>/g;
  const channelThoughts: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = channelRe.exec(content)) !== null) {
    channelThoughts.push(m[1].trim());
  }
  if (channelThoughts.length > 0) {
    working = working.replace(channelRe, "").trim();
    return { thinking: channelThoughts.join("\n\n"), answer: working };
  }

  // Strip Gemma think token prefix if present in output
  working = working.replace(/^<\|think\>\s*/i, "").trim();

  const thinkMatch = working.match(/<think(?:ing)?>([\s\S]*?)<\/think(?:ing)?>/i);
  const redactedMatch = working.match(/([\s\S]*?)<\/redacted_thinking>/i);
  const match = thinkMatch ?? redactedMatch;
  if (match) {
    const thinking = match[1].trim();
    const answer = working.replace(match[0], "").trim();
    return { thinking, answer };
  }
  return { thinking: null, answer: working };
}

function isPlainStringRecord(raw: unknown): raw is Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  return Object.values(raw).every((v) => typeof v === "string");
}

function redactSecretRecord(
  record?: Record<string, string>
): Record<string, string> | undefined {
  if (!record) return undefined;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(record)) {
    out[key] = parseVaultSecretRef(value) ? value : "***";
  }
  return Object.keys(out).length ? out : undefined;
}

function redactMcpDefinition(cfg: CursorSdkMcpServerConfig): Record<string, unknown> {
  if ("command" in cfg && cfg.command) {
    const env = redactSecretRecord(cfg.env);
    return {
      type: "stdio",
      command: cfg.command,
      ...(cfg.args?.length ? { args: cfg.args } : {}),
      ...(cfg.cwd ? { cwd: cfg.cwd } : {}),
      ...(env ? { env } : {}),
    };
  }
  if ("url" in cfg && cfg.url) {
    const headers = redactSecretRecord(cfg.headers);
    return {
      type: cfg.type ?? "http",
      url: cfg.url,
      ...(headers ? { headers } : {}),
    };
  }
  return {};
}

function parseMcpServersPut(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("Expected { mcpServers: { ... } }");
  }
  const raw = (body as { mcpServers?: unknown }).mcpServers;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("mcpServers must be an object");
  }
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > MAX_SDK_MCP_SERVERS) {
    throw new Error(`At most ${MAX_SDK_MCP_SERVERS} MCP servers`);
  }
  const servers: Record<string, unknown> = {};
  for (const [name, cfg] of entries) {
    if (!isValidMcpServerName(name)) {
      throw new Error(`Invalid MCP server name: ${name}`);
    }
    const parsed = parseMcpServerConfig(name, cfg);
    if (!parsed) {
      throw new Error(`Invalid MCP server config: ${name}`);
    }
    servers[name] = parsed;
  }
  return servers;
}

export interface AiRouterDeps {
  queue: AiQueueWorker;
  training: AiTrainingManager;
  scheduler: AiScheduler;
  bridgePort: number;
  embeddings?: EmbeddingManager;
  reflection?: ReflectionService;
  memoryMaintenance?: MemoryMaintenanceService;
  bus?: EventEmitter;
}

export function createAiRouter(
  operatorDb: AppDatabase,
  llm: LlmManager,
  deps: AiRouterDeps
): Router {
  const router = Router();
  const tdb = (req: Request): AppDatabase => {
    if (req.tenantDb) return req.tenantDb;
    if (!config.isProduction) return operatorDb;
    throw new Error("Tenant context required");
  };
  router.use(requireEditorForMutation);
  router.use("/coding", createCodingWorkspaceRouter(tdb));
  router.use("/browser", createBrowserStageRouter());
  router.use("/computer", createComputerStageRouter());
  const { training, scheduler, bridgePort, queue, embeddings, reflection, memoryMaintenance, bus } =
    deps;
  const datasetBuilderFor = (req: Request) => new AiDatasetBuilder(tdb(req));

  type AgentScope = {
    db: AppDatabase;
    tenantId: string;
    owned: boolean;
    role: ShareGrantRole;
  };

  function resolveAgentScope(
    req: Request,
    agentId: string,
    minRole: ShareGrantRole = "viewer"
  ): AgentScope | null {
    const own = tdb(req);
    if (getAgent(own, agentId)) {
      return { db: own, tenantId: req.tenantId!, owned: true, role: "owner" };
    }
    const userId = req.user?.id;
    const tenantId = req.tenantId;
    if (!userId || !tenantId) return null;
    const access = resolveShareAccess(getCloudDb(), {
      userId,
      tenantId,
      resourceKind: "agent",
      resourceId: agentId,
      minRole,
    });
    if (!access) return null;
    return {
      db: access.db,
      tenantId: access.ownerTenantId,
      owned: false,
      role: access.role,
    };
  }

  function agentDbFromRequest(
    req: Request,
    res: Response,
    agentId: string,
    minRole: ShareGrantRole = "viewer"
  ): AppDatabase | null {
    if (minRole === "editor" || minRole === "owner") {
      try {
        assertChannelAgentWriteAllowed(req.user?.id, agentId);
      } catch (err) {
        const msg = channelAgentWriteForbiddenMessage(err);
        if (msg) {
          res
            .status(err instanceof DmError ? err.status : 403)
            .json({ error: msg });
          return null;
        }
        throw err;
      }
    }
    const scope = resolveAgentScope(req, agentId, minRole);
    if (!scope) {
      res.status(404).json({ error: "Agent not found" });
      return null;
    }
    return scope.db;
  }

  function agentIdFromRequest(req: Request): string {
    const body = req.body as { agentId?: string } | undefined;
    return String(req.query.agentId ?? body?.agentId ?? "intelligence");
  }

  /**
   * Where a chat's messages/artifacts physically live ("Engine vs Work").
   * Chats are the ACTOR's work, so by default they live in the actor's own
   * tenant DB. A chat promoted to a collaborative "shared session" instead lives
   * in the INITIATOR's tenant DB (the session's home), and every participant
   * routes there. `shared` is the cross-tenant access flag for share grants on
   * the agent itself (used purely for broadcast metadata).
   */
  type ChatWorkScope = {
    db: AppDatabase;
    tenantId: string;
    session: CoreSharedChatSession | null;
  };

  function canAccessSharedSession(
    req: Request,
    session: CoreSharedChatSession
  ): boolean {
    // The initiator / any member of the home tenant can always route there.
    if (req.tenantId === session.home_tenant_id) return true;
    const userId = req.user?.id;
    const tenantId = req.tenantId;
    if (!userId || !tenantId) return false;
    // The agent owner (agent lives in their own tenant DB) may join.
    if (getAgent(tdb(req), session.agent_id)) return true;
    // Any grantee with at least viewer access on the agent may join.
    return Boolean(
      resolveShareAccess(getCloudDb(), {
        userId,
        tenantId,
        resourceKind: "agent",
        resourceId: session.agent_id,
        minRole: "viewer",
      })
    );
  }

  /**
   * Resolve the work DB for a chat: the shared-session home DB when the chat is
   * a shared session the caller may access, else the actor's own tenant DB.
   */
  function resolveChatWorkScope(req: Request, chatId?: string | null): ChatWorkScope {
    const ownDb = tdb(req);
    const ownTenant = req.tenantId!;
    if (chatId) {
      const session = getSharedChatSession(getCloudDb(), chatId);
      if (session && canAccessSharedSession(req, session)) {
        return {
          db: getTenantDb(session.home_tenant_id),
          tenantId: session.home_tenant_id,
          session,
        };
      }
    }
    return { db: ownDb, tenantId: ownTenant, session: null };
  }

  // Broadcast a chat/agent event to the agent's shared room (cross-tenant
  // collaborators) AND to the originating tenant's room so the acting user's
  // OTHER devices in the same workspace get near-real-time updates.
  function broadcastAgentEvent(
    agentId: string,
    type: string,
    data: unknown,
    tenantId?: string
  ): void {
    const payload = { type, data, timestamp: Date.now() };
    getShareBroker().broadcastResource("agent", agentId, payload);
    if (tenantId) {
      getShareBroker().broadcastTenant(tenantId, payload);
    }
  }

  // --- Embedding engine (CPU embedder llama-server powering semantic RAG) ---
  router.get("/embeddings/status", (req, res) => {
    if (!embeddings) {
      res.json({ enabled: false, enabledOverride: null, embedder: null, profiles: [] });
      return;
    }
    res.json(embeddings.getStatus());
  });

  router.get("/capabilities/status", (req, res) => {
    try {
      res.json({ indexRows: countCapabilityIndex(tdb(req)) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // OpenCode Console: live model list for the connected vault key. Mirrors the
  // workspace's enabled models so the Vault card offers what the key can use.
  router.get("/opencode-console/models", async (req, res) => {
    try {
      // Prefer Admin GodMode Inference bag, then Vault ProviderCredential.
      // They share the OpenCode provider id but are separate stores; a stale
      // Vault row was returning Invalid credential while Admin Probe worked.
      const apiKey =
        resolveGodModeInferenceSupplyKey("opencode_console") ||
        resolveOpencodeConsoleApiKey(tdb(req), null);
      if (!apiKey) {
        res.status(400).json({ error: "Connect OpenCode Console in Vault first" });
        return;
      }
      const upstream = await fetch("https://opencode.ai/inference/v1/models", {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!upstream.ok) {
        const text = await upstream.text();
        res.status(upstream.status).json({ error: text.slice(0, 300) });
        return;
      }
      const json = (await upstream.json()) as { data?: Array<{ id?: string }> };
      const models = (json.data ?? [])
        .map((m) => (typeof m.id === "string" ? m.id : ""))
        .filter((id) => id.length > 0);
      setOpencodeConsoleModelCache(models);
      res.json({ models });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Oversight summary: pending review queue + how ready RAG is. Every query is
  // wrapped defensively and defaults to zeros so a partial schema never 500s.
  router.get("/embeddings/activity", (req, res) => {
    const count = (sql: string, ...params: unknown[]): number => {
      try {
        const row = tdb(req).prepare(sql).get(...params) as { n: number } | undefined;
        return row?.n ?? 0;
      } catch {
        return 0;
      }
    };
    const pendingSkills = count(
      `SELECT COUNT(*) AS n FROM ai_agent_skill_state WHERE status = 'pending'`
    );
    const pendingRules = count(
      `SELECT COUNT(*) AS n FROM ai_agent_rule_state WHERE status = 'pending'`
    );
    const pendingMemories = count(
      `SELECT COUNT(*) AS n FROM ai_memories WHERE status = 'pending'`
    );
    const activeMemories = count(
      `SELECT COUNT(*) AS n FROM ai_memories WHERE status = 'active'`
    );
    const embeddedMemories = count(
      `SELECT COUNT(*) AS n FROM ai_memories WHERE status = 'active' AND embedding IS NOT NULL`
    );
    const ftsIndexed = count(
      `SELECT COUNT(*) AS n FROM ai_memories_fts`
    );
    const pendingEpisodes = count(
      `SELECT COUNT(*) AS n FROM ai_memories WHERE status = 'pending' AND source = 'distill'`
    );
    let pendingWikiProposals = 0;
    try {
      const wikiDb = getReqTenantDb(req);
      const row = wikiDb
        .prepare(
          `SELECT COUNT(*) AS n FROM wiki_page_proposals WHERE status = 'pending'`
        )
        .get() as { n: number } | undefined;
      pendingWikiProposals = row?.n ?? 0;
    } catch {
      pendingWikiProposals = 0;
    }

    const embeddingStatus = embeddings?.getStatus() ?? null;
    let codeChunks = 0;
    let codeEmbedded = 0;
    try {
      const row = tdb(req)
        .prepare(
          `SELECT COUNT(*) AS n,
                  SUM(CASE WHEN embedding IS NOT NULL THEN 1 ELSE 0 END) AS e
           FROM code_chunks`
        )
        .get() as { n: number; e: number } | undefined;
      codeChunks = row?.n ?? 0;
      codeEmbedded = row?.e ?? 0;
    } catch {
      /* schema may not exist yet */
    }

    res.json({
      enabled: embeddingStatus?.enabled ?? false,
      pending: {
        skills: pendingSkills,
        rules: pendingRules,
        memories: pendingMemories,
        episodes: pendingEpisodes,
        wikiProposals: pendingWikiProposals,
      },
      embeddingCoverage: {
        total: activeMemories,
        embedded: embeddedMemories,
      },
      codeCoverage: {
        chunks: codeChunks,
        embedded: codeEmbedded,
      },
      ftsCoverage: {
        total: activeMemories,
        indexed: ftsIndexed,
      },
      ragTopK: config.embeddings.ragTopK,
      wikiRagTopK: config.embeddings.wikiRagTopK,
      codeRagTopK: config.embeddings.codeRagTopK,
      profiles: (embeddingStatus?.profiles ?? []).map((p) => ({
        id: p.id,
        label: p.label,
        ready: p.ready,
        dim: p.dim,
      })),
      queue: getEmbedQueueMetrics(),
      embedderLogTail: embeddingStatus?.embedder.logs.slice(-20) ?? [],
    });
  });

  router.get("/models", (req, res) => {
    res.json({ models: llm.scanModels() });
  });

  router.get("/coding/mention-paths", (req, res) => {
    if (!codingUiAllowed()) {
      res.json({ paths: [], codingDisabled: true });
      return;
    }
    const q = String(req.query.q ?? "")
      .trim()
      .toLowerCase()
      .replace(/\\/g, "/");
    const limit = Math.min(Number(req.query.limit ?? 40), 80);
    const agentId = String(req.query.agentId ?? "intelligence");
    const agent = getAgent(tdb(req), agentId);
    const agentWorkspace =
      agent?.config &&
      typeof (agent.config as { workspace?: unknown }).workspace === "string"
        ? String((agent.config as { workspace: string }).workspace).trim()
        : "";
    const fsRoot = {
      tenantId: req.tenantId,
      root: agentWorkspace || undefined,
    };
    const matches: Array<{ path: string; type: "file" | "dir" }> = [];
    if (!q) {
      const root = listDir({ path: ".", recursive: false, ...fsRoot });
      for (const e of root.entries.slice(0, limit)) {
        matches.push({
          path: e.name,
          type: e.type === "dir" ? "dir" : "file",
        });
      }
      res.json({ paths: matches });
      return;
    }
    const glob = globFiles({ pattern: `**/*${q}*`, ...fsRoot });
    for (const p of glob.matches) {
      matches.push({ path: p, type: "file" });
      if (matches.length >= limit) break;
    }
    res.json({ paths: matches });
  });

  router.get("/status", (req, res) => {
    res.json(llm.getStatus());
  });

  router.get("/settings", (req, res) => {
    res.json(llm.getSettings());
  });

  // Everything that goes to the model: resolved system prompt template, the
  // sampling params, the launch command, the (empty) tool set, and a snapshot
  // of the last actual request. Lets the UI show "what is sent to the LLM".
  router.get("/inspect", (req, res) => {
    const settings = llm.getSettings();
    const pathname = (req.query.pathname as string) || undefined;
    const agentId = String(req.query.agentId ?? "intelligence");
    const agent = getAgent(tdb(req), agentId);
    const agentWorkspace =
      agent?.config &&
      typeof (agent.config as { workspace?: unknown }).workspace === "string"
        ? String((agent.config as { workspace?: string }).workspace)
        : undefined;
    maybeSyncCursorWorkspaceKnowledge(
      tdb(req),
      agent,
      req.tenantId,
      agentWorkspace
    );
    const previewCtx = enrichPlatformContextWithMcp(
      enrichPlatformContextWithGit(
        pathname ? { pathname, breadcrumb: [] } : undefined,
        { tenantId: req.tenantId, workspace: agentWorkspace }
      ),
      {
        tenantId: req.tenantId,
        workspace: agentWorkspace,
        execution: mcpExecutionForAgent(agent, {
          tenantId: req.tenantId,
          workspace: agentWorkspace,
        }),
        mcpWorkspace: getWorkspaceMcpOverlay(tdb(req)),
      }
    );
    const assembled = assemblePrompt(tdb(req), {
      basePrompt: agent?.systemPrompt ?? settings.systemPrompt,
      platformContext: previewCtx,
      enableThinking: agent?.thinking.enableThinking ?? settings.enableThinking,
      thinkingEfficiency: agent?.thinking.thinkingEfficiency ?? settings.thinkingEfficiency,
      nativeTools: agent?.thinking.nativeTools ?? settings.nativeTools,
      agentId,
      tenantId: req.tenantId,
      agent,
    });
    res.json({
      systemPrompt: assembled.systemPrompt,
      defaultSystemPrompt: llm.getDefaultSystemPrompt(),
      sampling: llm.getSamplingParams(),
      launch: llm.previewLaunchCommand(),
      tools: listVisibleTools(tdb(req), agentId).map((t) => ({
        name: t.name,
        description: t.description,
        mode: t.mode,
      })),
      toolsNote:
        "Read-only tools run automatically; action tools require user confirmation in chat.",
      sections: assembled.sections,
      omitted: assembled.omitted,
      estimatedChars: assembled.estimatedChars,
      lastRequest: llm.getLastRequest(),
    });
  });

  router.get("/prompt-flow", (req, res) => {
    const config = loadPromptFlowConfig(tdb(req));
    const settings = llm.getSettings();
    const agentId = String(req.query.agentId ?? "intelligence");
    const agent = getAgent(tdb(req), agentId);
    const assembled = assemblePrompt(tdb(req), {
      basePrompt: agent?.systemPrompt ?? settings.systemPrompt,
      flowConfig: config,
      enableThinking: agent?.thinking.enableThinking ?? settings.enableThinking,
      thinkingEfficiency: agent?.thinking.thinkingEfficiency ?? settings.thinkingEfficiency,
      nativeTools: agent?.thinking.nativeTools ?? settings.nativeTools,
      agentId,
      tenantId: req.tenantId,
      agent,
    });
    res.json({ config, assembled });
  });

  router.get("/memories", (req, res) => {
    const chatId = req.query.chatId as string | undefined;
    const status = req.query.status as string | undefined;
    const agentId = agentIdFromRequest(req);
    const agentDb = agentDbFromRequest(req, res, agentId, "viewer");
    if (!agentDb) return;
    // Legacy rows have agent_id NULL → treated as the root 'intelligence' agent.
    const agentClause =
      agentId === "intelligence"
        ? `(agent_id = ? OR agent_id IS NULL)`
        : `agent_id = ?`;
    let sql = `SELECT id, scope, chat_id, agent_id, text, category, source, enabled, status,
               created_at, updated_at, embedding_model, embedding_dim, valid_from, valid_until,
               CASE WHEN embedding IS NOT NULL THEN 1 ELSE 0 END AS has_embedding
               FROM ai_memories WHERE ${agentClause}`;
    const params: string[] = [agentId];
    if (chatId) {
      sql += ` AND (scope = 'global' OR (scope = 'chat' AND chat_id = ?))`;
      params.push(chatId);
    }
    if (status === "active" || status === "pending") {
      sql += ` AND status = ?`;
      params.push(status);
    }
    sql += ` ORDER BY updated_at DESC`;
    const rows = agentDb.prepare(sql).all(...params);
    res.json(rows);
  });

  router.get("/rules", (req, res) => {
    const agentId = agentIdFromRequest(req);
    const agentDb = agentDbFromRequest(req, res, agentId, "viewer");
    if (!agentDb) return;
    res.json({ rules: listAiRules(agentDb, agentId) });
  });

  router.get("/skills", (req, res) => {
    const includeBody = req.query.body === "1";
    const agentId = agentIdFromRequest(req);
    const agentDb = agentDbFromRequest(req, res, agentId, "viewer");
    if (!agentDb) return;
    res.json({ skills: listAiSkills(agentDb, includeBody, agentId) });
  });

  router.post("/workspace-knowledge/import", (req, res) => {
    const agentId = agentIdFromRequest(req);
    const agentDb = agentDbFromRequest(req, res, agentId, "editor");
    if (!agentDb) return;
    const agent = getAgent(tdb(req), agentId);
    if (agent?.backend === "cursor_cloud") {
      res.json({
        rules: 0,
        skills: 0,
        synced: false,
        message:
          "Workspace knowledge import is not available for Cursor Cloud agents; project instructions load via SDK settingSources.",
      });
      return;
    }
    const agentWorkspace =
      agent?.config &&
      typeof (agent.config as { workspace?: unknown }).workspace === "string"
        ? String((agent.config as { workspace: string }).workspace)
        : undefined;
    const root = resolveCodingRoot({
      tenantId: req.tenantId,
      root: agentWorkspace?.trim() || undefined,
    });
    const result = syncCursorWorkspaceKnowledge(agentDb, root, { force: true });
    res.json(result);
  });


  router.get("/mcp", async (req, res) => {
    const agentId = agentIdFromRequest(req);
    const agent = getAgent(tdb(req), agentId);
    const cfg = (agent?.config ?? {}) as {
      workspace?: unknown;
      mcpFromWorkspace?: unknown;
      mcpDisabledServers?: unknown;
    };
    const agentWorkspace =
      typeof cfg.workspace === "string" ? cfg.workspace : undefined;
    const root = resolveCodingRoot({
      tenantId: req.tenantId,
      root: agentWorkspace?.trim() || undefined,
    });
    const sdkSandbox = cursorSdkSandboxEnabled();
    const mcpFromWorkspace =
      agent?.backend === "cursor_cloud"
        ? resolveMcpFromWorkspace(
            { mcpFromWorkspace: cfg.mcpFromWorkspace },
            { isSaas: config.isSaas }
          )
        : resolveBridgeMcpHostEnabled({
            backend: agent?.backend,
            mcpFromWorkspace: cfg.mcpFromWorkspace,
            isSaas: config.isSaas,
            sdkSandboxEnabled: sdkSandbox,
          });
    const disabled = Array.isArray(cfg.mcpDisabledServers)
      ? cfg.mcpDisabledServers.filter((n): n is string => typeof n === "string")
      : [];
    const disabledSet = new Set(disabled);
    if (agent && resolveBridgeMcpHostEnabled({
      backend: agent.backend,
      mcpFromWorkspace: cfg.mcpFromWorkspace,
      isSaas: config.isSaas,
      sdkSandboxEnabled: sdkSandbox,
    })) {
      await ensureBridgeMcpHost({
        tenantId: req.tenantId,
        agentId: agent.id,
        codingRoot: root,
        enabled: true,
        disabled,
        workspace: getWorkspaceMcpOverlay(tdb(req)),
        resolveVaultSecret: (name) =>
          resolveSecretByName(tdb(req), name, agent.id),
      });
    }
    const mcpWorkspace = getWorkspaceMcpOverlay(tdb(req));
    const discovery = collectCursorMcpDiscovery(root, {
      execution: mcpExecutionForAgent(agent, {
        tenantId: req.tenantId,
        workspace: agentWorkspace,
      }),
      workspace: mcpWorkspace,
    });
    const definitions = loadCursorMcpServersForSdk(root, {
      workspace: mcpWorkspace,
    });
    const fileServers = loadCursorMcpServersForSdk(root, {
      workspace: { present: false, servers: {} },
    });
    const settingSources = resolveCursorSettingSources(root);
    const hostStatuses = agent
      ? getBridgeMcpStatusesForAgent(agent.id)
      : [];
    const hostByName = new Map(hostStatuses.map((s) => [s.name, s]));
    const execution = mcpExecutionForAgent(agent, {
      tenantId: req.tenantId,
      workspace: agentWorkspace,
    });
    res.json({
      workspace: root,
      sourcePath: discovery?.sourcePath ?? null,
      sourceKind: discovery?.sourceKind ?? null,
      summary: discovery?.summary ?? null,
      mcpFromWorkspace,
      execution,
      host:
        agent?.backend === "cursor_cloud" &&
        !resolveBridgeMcpHostEnabled({
          backend: agent.backend,
          mcpFromWorkspace: cfg.mcpFromWorkspace,
          isSaas: config.isSaas,
          sdkSandboxEnabled: sdkSandbox,
        })
          ? "sdk"
          : "bridge",
      backend: agent?.backend ?? null,
      settingSources,
      workspaceConfigured: mcpWorkspace.present,
      fileImportAvailable: Boolean(fileServers && Object.keys(fileServers).length),
      projectInstructions:
        agent?.backend === "cursor_cloud"
          ? settingSources.includes("project")
            ? "sdk"
            : "none"
          : "knowledge",
      servers: (discovery?.servers ?? []).map((s) => {
        const host = hostByName.get(s.name);
        return {
          ...s,
          enabled: !disabledSet.has(s.name),
          hostOk: host?.ok ?? null,
          hostToolCount: host?.toolCount ?? null,
          hostError: host?.error ?? null,
        };
      }),
      definitions: Object.fromEntries(
        Object.entries(definitions ?? {}).map(([name, cfg]) => [
          name,
          redactMcpDefinition(cfg),
        ])
      ),
    });
  });

  router.put("/mcp/servers", (req, res) => {
    try {
      const incoming = parseMcpServersPut(req.body);
      const current = getWorkspaceMcpOverlay(tdb(req)).servers;
      const merged: Record<string, unknown> = {};
      for (const [name, cfg] of Object.entries(incoming)) {
        const parsed = parseMcpServerConfig(name, cfg);
        if (!parsed) throw new Error(`Invalid MCP server config: ${name}`);
        const prev = current[name];
        const prevObj =
          prev && typeof prev === "object" && !Array.isArray(prev)
            ? (prev as Record<string, unknown>)
            : null;
        if ("command" in parsed && parsed.command) {
          const env =
            parsed.env && Object.keys(parsed.env).length
              ? parsed.env
              : prevObj && isPlainStringRecord(prevObj.env)
                ? prevObj.env
                : parsed.env;
          merged[name] = { ...parsed, ...(env ? { env } : {}) };
        } else if ("url" in parsed && parsed.url) {
          const headers =
            parsed.headers && Object.keys(parsed.headers).length
              ? parsed.headers
              : prevObj && isPlainStringRecord(prevObj.headers)
                ? prevObj.headers
                : parsed.headers;
          merged[name] = { ...parsed, ...(headers ? { headers } : {}) };
        } else {
          merged[name] = parsed;
        }
      }
      setWorkspaceMcpServers(tdb(req), merged);
      res.json({ ok: true, count: Object.keys(merged).length });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Invalid MCP servers",
      });
    }
  });

  router.post("/mcp/servers/import", (req, res) => {
    const agentId = agentIdFromRequest(req);
    const agent = getAgent(tdb(req), agentId);
    const cfg = (agent?.config ?? {}) as { workspace?: unknown };
    const agentWorkspace =
      typeof cfg.workspace === "string" ? cfg.workspace : undefined;
    const root = resolveCodingRoot({
      tenantId: req.tenantId,
      root: agentWorkspace?.trim() || undefined,
    });
    const fileServers = loadCursorMcpServersForSdk(root, {
      workspace: { present: false, servers: {} },
    });
    if (!fileServers || Object.keys(fileServers).length === 0) {
      res.status(400).json({
        error: "No coding-root MCP file to import",
      });
      return;
    }
    setWorkspaceMcpServers(tdb(req), fileServers);
    res.json({ ok: true, count: Object.keys(fileServers).length });
  });

  router.get("/skills/:id", (req, res) => {
    const agentId = agentIdFromRequest(req);
    const agentDb = agentDbFromRequest(req, res, agentId, "viewer");
    if (!agentDb) return;
    const body = loadSkillBody(agentDb, req.params.id, agentId);
    if (!body) {
      res.status(404).json({ error: "Skill not found or disabled" });
      return;
    }
    res.json({ id: req.params.id, body });
  });

  router.get("/artifacts", (req, res) => {
    const agentId = agentIdFromRequest(req);
    const agentDb = agentDbFromRequest(req, res, agentId, "viewer");
    if (!agentDb) return;
    const limit = req.query.limit != null ? Number(req.query.limit) : undefined;
    res.json({ artifacts: listArtifacts(agentDb, agentId, limit) });
  });

  router.get("/artifacts/:id", (req, res) => {
    const agentId = agentIdFromRequest(req);
    const agentDb = agentDbFromRequest(req, res, agentId, "viewer");
    if (!agentDb) return;
    const wantContent = req.query.content === "1";
    if (wantContent) {
      try {
        const { artifact, content } = readArtifact(agentDb, agentId, req.params.id);
        res.json({ ...artifact, content });
        return;
      } catch {
        res.status(404).json({ error: "Artifact not found" });
        return;
      }
    }
    const artifact = getArtifact(agentDb, agentId, req.params.id);
    if (!artifact) {
      res.status(404).json({ error: "Artifact not found" });
      return;
    }
    res.json(artifact);
  });

  router.get("/commands", (req, res) => {
    res.json({ commands: AI_CHAT_COMMANDS });
  });

  router.get("/tools", (req, res) => {
    const agentId = String(req.query.agentId ?? "intelligence");
    res.json({ tools: listVisibleTools(tdb(req), agentId) });
  });

  router.get("/agents", (req, res) => {
    res.json({ agents: listAgents(tdb(req)) });
  });

  // An agent is "active" (currently performing work) if any of:
  //  (a) a workflow run for one of its workflows is running/awaiting,
  //  (b) a queued prompt job for one of its workflows is pending/running, or
  //  (c) a card assigned to it sits in the In Progress column (status working).
  router.get("/agents/active", (req, res) => {
    const ids = new Set<string>();
    const collect = (rows: Array<{ agent_id?: string | null }>) => {
      for (const r of rows) {
        if (r.agent_id) ids.add(r.agent_id);
      }
    };
    try {
      collect(
        tdb(req)
          .prepare(
            `SELECT DISTINCT w.agent_id AS agent_id
             FROM ai_workflow_runs r
             JOIN ai_workflows w ON w.id = r.workflow_id
             WHERE r.status IN ('running','awaiting','awaiting_input')`
          )
          .all() as Array<{ agent_id: string | null }>
      );
      collect(
        tdb(req)
          .prepare(
            `SELECT DISTINCT w.agent_id AS agent_id
             FROM ai_prompt_queue q
             JOIN ai_workflows w ON w.id = q.workflow_id
             WHERE q.status IN ('pending','running')`
          )
          .all() as Array<{ agent_id: string | null }>
      );
      collect(
        tdb(req)
          .prepare(
            `SELECT DISTINCT assigned_agent_id AS agent_id
             FROM ai_project_cards
             WHERE assigned_agent_id IS NOT NULL
               AND column_id = 'in_progress'
               AND (status IS NULL OR status NOT IN ('accepted','done'))`
          )
          .all() as Array<{ agent_id: string | null }>
      );
    } catch {
      /* tolerate partial schema */
    }
    res.json({ activeAgentIds: Array.from(ids) });
  });

  router.get("/agents/assignments", (req, res) => {
    res.json({ assignments: listAssignments(tdb(req)) });
  });

  router.get("/platform/actions", (req, res) => {
    const limit = req.query.limit != null ? Number(req.query.limit) : 50;
    res.json({ actions: listPlatformActions(tdb(req), limit) });
  });

  router.get("/agents/resolve", (req, res) => {
    const departmentId = String(req.query.departmentId ?? "").trim();
    if (!departmentId) {
      res.status(400).json({ error: "departmentId required" });
      return;
    }
    const divisionId = req.query.divisionId
      ? String(req.query.divisionId).trim()
      : null;
    const pageId = req.query.pageId ? String(req.query.pageId).trim() : null;
    res.json(resolveAgentForPage(tdb(req), { departmentId, divisionId, pageId }));
  });

  router.get("/agents/:id", (req, res) => {
    const scope = resolveAgentScope(req, req.params.id, "viewer");
    if (!scope) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const agent = getAgent(scope.db, req.params.id);
    if (!agent) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json({ ...agent, shared: !scope.owned, shareRole: scope.role });
  });

  router.get("/agents/:id/accounts", (req, res) => {
    const scope = resolveAgentScope(req, req.params.id, "viewer");
    if (!scope) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json({ accounts: listAgentAccounts(scope.db, req.params.id) });
  });

  router.get("/agents/:id/reflection", (req, res) => {
    const scope = resolveAgentScope(req, req.params.id, "viewer");
    if (!scope) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json({ reflection: getReflectionConfig(scope.db, req.params.id) });
  });

  router.get("/agents/:id/reflection/proposals", (req, res) => {
    const scope = resolveAgentScope(req, req.params.id, "viewer");
    if (!scope) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const status = String(req.query.status ?? "pending") as
      | "pending"
      | "approved"
      | "rejected"
      | "all";
    res.json({ proposals: listReflectionProposals(scope.db, req.params.id, status) });
  });

  /** Workspace RSI autonomy policy and audit. */
  router.get("/rsi/autonomy", (req, res) => {
    res.json({ autonomy: getRsiAutonomy(tdb(req)) });
  });

  router.patch("/rsi/autonomy", (req, res) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const autonomy = patchRsiAutonomy(tdb(req), body);
    reflection?.reload();
    res.json({ autonomy });
  });

  router.get("/rsi/runs", (req, res) => {
    res.json({ runs: listRsiRuns(tdb(req), Number(req.query.limit ?? 20)) });
  });

  router.post("/rsi/run", async (req, res) => {
    try {
      const result = await runRsiCycle(
        {
          db: tdb(req),
          llm,
          tenantId: req.tenantId ?? null,
          bus,
          agentId:
            typeof req.body?.agentId === "string" && req.body.agentId.trim()
              ? req.body.agentId.trim()
              : "intelligence",
          userId: req.user?.id,
          isAdmin: Boolean(req.user?.isAdmin),
        },
        "manual"
      );
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[rsi] run failed:", message);
      res.status(500).json({ error: message });
    }
  });

  router.post("/rsi/runs/:id/rollback", (req, res) => {
    res.json(rollbackRsiRun(tdb(req), req.params.id));
  });

  router.get("/rsi/capability-gaps", (req, res) => {
    res.json({
      gaps: listRsiCapabilityGaps(tdb(req), Number(req.query.limit ?? 50)),
    });
  });

  router.post("/rsi/capability-gaps", async (req, res) => {
    const feature = String(req.body?.feature ?? "").trim();
    const action = String(req.body?.action ?? "").trim();
    if (!feature || !action) {
      res.status(400).json({ error: "feature and action required" });
      return;
    }
    res.json({
      gap: await recordRsiCapabilityGap(tdb(req), {
        feature,
        action,
        detail:
          typeof req.body?.detail === "string" ? req.body.detail : undefined,
      }),
    });
  });

  /** Harness2 editable components catalog (#863). */
  router.get("/agents/:id/harness-components", (req, res) => {
    const scope = resolveAgentScope(req, req.params.id, "viewer");
    if (!scope) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json({
      components: listHarnessComponents(scope.db, req.params.id, {
        tenantId: scope.tenantId,
      }),
    });
  });

  router.get("/agents/:id/harness-components/:componentId", (req, res) => {
    const scope = resolveAgentScope(req, req.params.id, "viewer");
    if (!scope) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const detail = readHarnessComponent(
      scope.db,
      req.params.id,
      req.params.componentId,
      { tenantId: scope.tenantId }
    );
    if (!detail) {
      res.status(404).json({ error: "Unknown harness component" });
      return;
    }
    res.json({ component: detail });
  });

  router.post("/agents/:id/harness-components/:componentId/propose", (req, res) => {
    const scope = resolveAgentScope(req, req.params.id, "editor");
    if (!scope) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const componentId = req.params.componentId as HarnessComponentId;
    const body = (req.body ?? {}) as {
      content?: string;
      title?: string;
      description?: string;
      targetId?: string;
    };
    const result = proposeHarnessEdit(scope.db, {
      agentId: req.params.id,
      componentId,
      content: body.content,
      title: body.title,
      description: body.description,
      targetId: body.targetId,
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  router.get("/secrets", (req, res) => {
    // Managed Connect-card keys are hidden from the generic list.
    const agentIdRaw = req.query.agentId;
    const ownerKindRaw = req.query.ownerKind;
    let owner;
    try {
      owner = resolveVaultOwnerInput({
        ownerKind: typeof ownerKindRaw === "string" ? ownerKindRaw : undefined,
        agentId:
          typeof agentIdRaw === "string" && agentIdRaw.trim()
            ? agentIdRaw.trim()
            : null,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : String(err),
      });
      return;
    }
    if (owner.kind === "user" && req.user?.id) {
      migrateGithubConnectToUserVault(req.user.id);
    }
    const secrets = listSecrets(tdb(req), owner, req.user?.id).filter(
      (s) =>
        s.id !== "cursor-api-key" &&
        !s.id.startsWith("cursor-api-key__agent__") &&
        s.name !== "cursor_api_key" &&
        s.name !== "CURSOR_API_KEY" &&
        s.id !== "openai-api-key" &&
        !s.id.startsWith("openai-api-key__agent__") &&
        s.name !== "openai_api_key" &&
        s.id !== "anthropic-api-key" &&
        !s.id.startsWith("anthropic-api-key__agent__") &&
        s.name !== "anthropic_api_key" &&
        s.id !== "openrouter-api-key" &&
        !s.id.startsWith("openrouter-api-key__agent__") &&
        s.name !== "openrouter_api_key" &&
        s.id !== "groq-api-key" &&
        !s.id.startsWith("groq-api-key__agent__") &&
        s.name !== "groq_api_key" &&
        s.id !== "together-api-key" &&
        !s.id.startsWith("together-api-key__agent__") &&
        s.name !== "together_api_key" &&
        s.id !== "fireworks-api-key" &&
        !s.id.startsWith("fireworks-api-key__agent__") &&
        s.name !== "fireworks_api_key" &&
        s.id !== "deepseek-api-key" &&
        !s.id.startsWith("deepseek-api-key__agent__") &&
        s.name !== "deepseek_api_key" &&
        s.id !== "dashscope-api-key" &&
        !s.id.startsWith("dashscope-api-key__agent__") &&
        s.name !== "dashscope_api_key" &&
        s.id !== "google-ai-api-key" &&
        !s.id.startsWith("google-ai-api-key__agent__") &&
        s.name !== "google_ai_api_key" &&
        s.id !== "xai-api-key" &&
        !s.id.startsWith("xai-api-key__agent__") &&
        s.name !== "xai_api_key" &&
        s.id !== "zai-api-key" &&
        !s.id.startsWith("zai-api-key__agent__") &&
        s.name !== "zai_api_key" &&
        s.id !== "minimax-api-key" &&
        !s.id.startsWith("minimax-api-key__agent__") &&
        s.name !== "minimax_api_key" &&
        s.id !== "custom-openai-api-key" &&
        !s.id.startsWith("custom-openai-api-key__agent__") &&
        s.name !== "custom_openai_api_key" &&
        s.id !== "custom-openai-base-url" &&
        !s.id.startsWith("custom-openai-base-url__agent__") &&
        s.name !== "custom_openai_base_url" &&
        s.id !== "zai-coding-api-key" &&
        !s.id.startsWith("zai-coding-api-key__agent__") &&
        s.name !== "zai_coding_api_key" &&
        s.id !== "opencode-go-api-key" &&
        !s.id.startsWith("opencode-go-api-key__agent__") &&
        s.name !== "opencode_go_api_key" &&
        s.id !== "opencode-console-api-key" &&
        !s.id.startsWith("opencode-console-api-key__agent__") &&
        s.name !== "opencode_console_api_key" &&
        s.id !== "digitalocean-inference-api-key" &&
        !s.id.startsWith("digitalocean-inference-api-key__agent__") &&
        s.name !== "digitalocean_inference_api_key" &&
        s.id !== "snowflake-cortex-api-key" &&
        !s.id.startsWith("snowflake-cortex-api-key__agent__") &&
        s.name !== "snowflake_cortex_api_key" &&
        s.id !== "snowflake-cortex-base-url" &&
        !s.id.startsWith("snowflake-cortex-base-url__agent__") &&
        s.name !== "snowflake_cortex_base_url" &&
        s.id !== "minimax-token-api-key" &&
        !s.id.startsWith("minimax-token-api-key__agent__") &&
        s.name !== "minimax_token_api_key" &&
        s.id !== "kimi-code-api-key" &&
        !s.id.startsWith("kimi-code-api-key__agent__") &&
        s.name !== "kimi_code_api_key" &&
        s.id !== "poe-api-key" &&
        !s.id.startsWith("poe-api-key__agent__") &&
        s.name !== "poe_api_key" &&
        s.id !== "opencode-zen-api-key" &&
        !s.id.startsWith("opencode-zen-api-key__agent__") &&
        s.name !== "opencode_zen_api_key"
    );
    res.json({ secrets });
  });

  router.get("/cursor/status", async (req, res) => {
    const db = tdb(req);
    const agentIdRaw = req.query.agentId;
    const agentId =
      typeof agentIdRaw === "string" && agentIdRaw.trim()
        ? agentIdRaw.trim()
        : null;
    normalizeCursorVaultSecret(db);
    const status = getCursorAuthStatus(db, agentId);
    const cachedCli = peekCachedCursorCliAuth();
    if (!cachedCli) {
      refreshCursorCliAuthInBackground();
    }
    res.json({
      ...status,
      cliAuthenticated: cachedCli?.ok ?? false,
      cliDetail: cachedCli?.detail ?? "checking…",
    });
  });

  router.get("/cli-harnesses", (_req, res) => {
    res.json({
      harnesses: listCliHarnesses().map((h) => ({
        id: h.id,
        label: h.label,
        description: h.description,
        backend: h.backend,
        command: h.command,
        defaultModel: h.defaultModel ?? null,
        vaultSecretName: h.vaultSecretName,
        agentId: h.agentId,
        agentName: h.agentName,
        docsUrl: h.docsUrl ?? null,
      })),
    });
  });

  router.get("/cli-harnesses/:id/probe", async (req, res) => {
    try {
      const harnessId = String(req.params.id ?? "").trim();
      const agentIdRaw = req.query.agentId;
      const agentId =
        typeof agentIdRaw === "string" && agentIdRaw.trim()
          ? agentIdRaw.trim()
          : null;
      const force = req.query.refresh === "1" || req.query.refresh === "true";
      if (!force) {
        const cached = peekCachedCliHarnessProbe(harnessId, agentId);
        if (cached) {
          res.json(cached);
          return;
        }
      }
      const result = await probeCliHarness(tdb(req), harnessId, agentId);
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  router.get("/cursor/models", async (req, res) => {
    try {
      const agentIdRaw = req.query.agentId;
      const agentId =
        typeof agentIdRaw === "string" && agentIdRaw.trim()
          ? agentIdRaw.trim()
          : null;
      const models = await listCursorSubscriptionModels(tdb(req), agentId);
      res.json({ models });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  /**
   * Drop in-memory Cursor SDK agent handles and re-probe models with the
   * existing Vault key. Does not rotate or require a new API key.
   */
  router.post("/cursor/refresh", async (req, res) => {
    try {
      const db = tdb(req);
      const agentIdRaw = req.query.agentId ?? req.body?.agentId;
      const agentId =
        typeof agentIdRaw === "string" && agentIdRaw.trim()
          ? agentIdRaw.trim()
          : null;
      normalizeCursorVaultSecret(db);
      const key = resolveCursorApiKey(db, agentId);
      if (!key) {
        res.status(400).json({
          error:
            "Cursor is not connected. Paste your API key in Vault → Inference → Subscriptions.",
        });
        return;
      }
      clearCursorCloudAgentCache();
      invalidateCursorModelsCache(key);
      const models = await listCursorSubscriptionModels(db, agentId);
      const status = getCursorAuthStatus(db, agentId);
      res.json({
        ok: true,
        status,
        modelCount: models.length,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  router.get("/model-catalog", async (req, res) => {
    try {
      const catalog = await listModelCatalog(
        tdb(req),
        llm,
        getCloudDb(),
        req.user?.id
      );
      res.json(catalog);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  router.get("/chats", (req, res) => {
    const userId = req.user!.id;
    const ownDb = tdb(req);
    const agentIdRaw =
      typeof req.query.agentId === "string" ? req.query.agentId.trim() : "";
    const agentId = agentIdRaw || null;
    // Filter by agent when requested (continuous resume). Legacy rows with
    // NULL agent_id count as Intelligence.
    const agentClause = agentId
      ? agentId === "intelligence"
        ? `AND (agent_id = ? OR agent_id IS NULL)`
        : `AND agent_id = ?`
      : "";
    const ownRows = ownDb
      .prepare(
        `SELECT id, title, created_at, updated_at, user_id, agent_id
         FROM ai_chats
         WHERE (user_id IS NULL OR user_id = ?)
         ${agentClause}
         ORDER BY updated_at DESC LIMIT 50`
      )
      .all(...(agentId ? [userId, agentId] : [userId])) as Array<{
      id: string;
      title: string;
      created_at: string;
      updated_at: string;
      user_id: string | null;
      agent_id?: string | null;
    }>;

    const merged = new Map<
      string,
      Record<string, unknown> & { shared?: boolean; homeTenantId?: string }
    >();
    for (const row of ownRows) {
      merged.set(row.id, { ...row, shared: false });
    }

    const core = getCloudDb();
    for (const session of listSharedChatSessionsForUser(core, userId)) {
      if (!canAccessSharedSession(req, session)) continue;
      if (merged.has(session.chat_id)) {
        merged.get(session.chat_id)!.shared = true;
        merged.get(session.chat_id)!.homeTenantId = session.home_tenant_id;
        continue;
      }
      try {
        const homeDb = getTenantDb(session.home_tenant_id);
        const row = homeDb
          .prepare(
            `SELECT id, title, created_at, updated_at, user_id
             FROM ai_chats WHERE id = ?`
          )
          .get(session.chat_id) as
          | {
              id: string;
              title: string;
              created_at: string;
              updated_at: string;
              user_id: string | null;
            }
          | undefined;
        if (row) {
          merged.set(row.id, {
            ...row,
            shared: true,
            homeTenantId: session.home_tenant_id,
          });
        }
      } catch {
        /* skip unreachable home tenant */
      }
    }

    const chats = [...merged.values()].sort(
      (a, b) =>
        String(b.updated_at).localeCompare(String(a.updated_at))
    );
    res.json(chats);
  });

  router.get("/chats/:id", (req, res) => {
    // Chats are the actor's work: read from the actor's own DB, or the shared
    // session's home DB when this chat was promoted to a collaborative session.
    const { db: chatDb } = resolveChatWorkScope(req, req.params.id);
    const row = chatDb
      .prepare(
        `SELECT id, title, created_at, updated_at, turn_state_json FROM ai_chats WHERE id = ?`
      )
      .get(req.params.id) as {
      id: string;
      title: string;
      created_at: string;
      updated_at: string;
      turn_state_json?: string | null;
    } | undefined;
    if (!row) {
      res.status(404).json({ error: "Chat not found" });
      return;
    }
    res.json({
      id: row.id,
      title: row.title,
      created_at: row.created_at,
      updated_at: row.updated_at,
      turn_state: readChatTurnState(chatDb, row.id),
    });
  });

  router.get("/chats/:id/messages", (req, res) => {
    const { db: chatDb } = resolveChatWorkScope(req, req.params.id);
    const rows = chatDb
      .prepare(
        `SELECT id, chat_id, role, content_json, created_at FROM ai_messages
         WHERE chat_id = ? ORDER BY created_at ASC`
      )
      .all(req.params.id) as Array<{
      id: string;
      chat_id: string;
      role: string;
      content_json: string;
      created_at: string;
    }>;
    res.json(
      rows.map((r) => ({
        ...r,
        content: JSON.parse(r.content_json),
      }))
    );
  });

  // Resolve a chat's shared-session status (its cross-tenant home), if any.
  router.get("/chats/:id/session", (req, res) => {
    const session = getSharedChatSession(getCloudDb(), req.params.id);
    if (!session || !canAccessSharedSession(req, session)) {
      res.json({ shared: false, session: null });
      return;
    }
    res.json({
      shared: true,
      session: {
        id: session.id,
        chatId: session.chat_id,
        agentId: session.agent_id,
        homeTenantId: session.home_tenant_id,
        createdByUserId: session.created_by_user_id,
        createdAt: session.created_at,
        isHome: req.tenantId === session.home_tenant_id,
      },
    });
  });

  function reqFromAuth(auth: import("../services/ai-chat-turn.js").AiChatAuthContext): Request {
    return {
      user: {
        id: auth.user.id,
        email: "",
        displayName: "",
        avatarUrl: null,
        isAdmin: auth.user.isAdmin,
        emailVerified: true,
        mfaEnabled: false,
      },
      tenantId: auth.tenantId,
      tenantRole: auth.tenantRole as import("../core-db.js").MembershipRole,
      tenantDb: auth.tenantDb,
    } as Request;
  }

  async function prepareAiChatTurn(
    auth: import("../services/ai-chat-turn.js").AiChatAuthContext,
    body: import("../services/ai-chat-turn.js").AiChatTurnBody
  ): Promise<import("../services/ai-chat-turn.js").PrepareAiChatTurnResult> {
    const {
      chatId,
      message,
      history = [],
      platformContext,
      images = [],
      agentId,
      contributeMemory = false,
      autoAcceptTools = false,
      chatMode: rawChatMode,
      toolAutonomy: rawToolAutonomy,
      passengerMode: rawPassengerMode = false,
      interestId: rawInterestId,
      pathId: rawPathId,
      clientOs: rawClientOs,
      forceRosterId: rawForceRosterId,
      forceToolSet: rawForceToolSet,
      forceInferencePlane: rawForceInferencePlane,
      forceAutoRoute: rawForceAutoRoute,
      forceHarnessProfileId: rawForceHarnessProfileId,
      forceSystemDelta: rawForceSystemDelta,
      benchRunId: rawBenchRunId,
      notebookId: rawNotebookId,
    } = body as {
      chatId?: string;
      message: string;
      history?: HistoryTurn[];
      platformContext?: PlatformContext;
      images?: string[];
      agentId?: string;
      contributeMemory?: boolean;
      autoAcceptTools?: boolean;
      chatMode?: IntelligenceChatMode;
      toolAutonomy?: CodeAutonomyLevel;
      passengerMode?: boolean;
      interestId?: string;
      pathId?: string;
      clientOs?: string;
      forceRosterId?: string;
      forceToolSet?: string;
      forceInferencePlane?: "platform" | "user";
      forceAutoRoute?: boolean;
      forceHarnessProfileId?: string;
      forceSystemDelta?: string;
      benchRunId?: string;
      notebookId?: string;
    };
    const notebookId =
      typeof rawNotebookId === "string" && rawNotebookId.trim()
        ? rawNotebookId.trim()
        : undefined;

    const forceRosterId =
      typeof rawForceRosterId === "string" && rawForceRosterId.trim()
        ? rawForceRosterId.trim()
        : undefined;
    const forceToolSet =
      typeof rawForceToolSet === "string" && rawForceToolSet.trim()
        ? rawForceToolSet.trim()
        : notebookId
          ? "notebook"
          : undefined;
    const forceInferencePlane =
      rawForceInferencePlane === "user" ? "user" : "platform";
    const forceAutoRoute = rawForceAutoRoute === true;
    const forceHarnessProfileId =
      typeof rawForceHarnessProfileId === "string" &&
      rawForceHarnessProfileId.trim()
        ? rawForceHarnessProfileId.trim()
        : undefined;
    const chatEntitlement = getPublicChatEntitlement(auth.user.id);
    const intelligenceOnly = chatEntitlement.intelligenceOnly;
    const effectiveForceRosterId = intelligenceOnly ? undefined : forceRosterId;
    const effectiveForceToolSet = intelligenceOnly ? undefined : forceToolSet;
    const effectiveForceInferencePlane = intelligenceOnly
      ? "platform"
      : forceInferencePlane;
    const effectiveForceAutoRoute = intelligenceOnly ? false : forceAutoRoute;
    const effectiveForceHarnessProfileId = intelligenceOnly
      ? undefined
      : forceHarnessProfileId;
    const forceSystemDelta =
      typeof rawForceSystemDelta === "string" && rawForceSystemDelta.trim()
        ? rawForceSystemDelta.trim()
        : undefined;
    const benchRunId =
      typeof rawBenchRunId === "string" && rawBenchRunId.trim()
        ? rawBenchRunId.trim()
        : undefined;

    if (effectiveForceRosterId || effectiveForceAutoRoute) {
      if (effectiveForceInferencePlane === "platform" && !auth.user.isAdmin) {
        return {
          ok: false,
          status: 403,
          body: {
            error:
              "GodMode Inference dogfood is Admin only. Use User Inference benches for Vault keys.",
          },
        };
      }
      if (effectiveForceInferencePlane === "user" && !auth.user.id?.trim()) {
        return {
          ok: false,
          status: 401,
          body: { error: "User Inference dogfood requires sign-in" },
        };
      }
    }

    const interestId =
      typeof rawInterestId === "string" && interestModelGuide(rawInterestId)
        ? rawInterestId
        : undefined;
    const pathId =
      typeof rawPathId === "string" &&
      (pathModelGuide(rawPathId) || supportPathModelGuide(rawPathId))
        ? rawPathId
        : undefined;
    const clientOs =
      typeof rawClientOs === "string" ? rawClientOs : undefined;

    const chatMode: IntelligenceChatMode =
      rawChatMode === "plan" || rawChatMode === "ask" ? rawChatMode : "agent";
    const passengerMode = rawPassengerMode === true;
    const sessionAutonomy: CodeAutonomyLevel = intelligenceOnly
      ? "off"
      : passengerMode
        ? "full"
        : rawToolAutonomy === "writes" || rawToolAutonomy === "full"
          ? rawToolAutonomy
          : autoAcceptTools
            ? "full"
            : "off";

    const req = reqFromAuth(auth);

    const requestedAgentId = agentId ?? "intelligence";
    if (!visitorChatAgentAllowed(requestedAgentId, chatEntitlement)) {
      return {
        ok: false,
        status: 403,
        body: { error: "Visitors can chat only with the Intelligence agent." },
      };
    }
    const resolvedAgentId = resolveChatAgentIdForEntitlement(
      requestedAgentId,
      chatEntitlement
    );
    const scope = resolveAgentScope(req, resolvedAgentId, "viewer");
    if (!scope) {
      return { ok: false, status: 404, body: { error: "Agent not found" } };
    }

    try {
      assertSpendAllowed({
        tenantId: req.tenantId ?? scope.tenantId,
        userId: req.user?.id,
        agentId: resolvedAgentId,
        action: "ai_chat",
      });
    } catch (err) {
      if (isSpendAuthorityError(err)) {
        return { ok: false, status: err.status, body: {
          error: err.message,
          code: err.code,
          spendDisabled: true,
        } };
      }
      throw err;
    }

    try {
      assertAgentExecutionAllowed({
        tenantId: req.tenantId ?? scope.tenantId,
        userId: req.user?.id,
        agentId: resolvedAgentId,
        action: "ai_chat",
      });
    } catch (err) {
      if (isAgentPauseAuthorityError(err)) {
        return { ok: false, status: err.status, body: {
          error: err.message,
          code: err.code,
          agentPaused: true,
        } };
      }
      throw err;
    }

    let agent;
    try {
      agent = resolveAgent(scope.db, resolvedAgentId, {
        tenantId: req.tenantId ?? scope.tenantId,
        userId: req.user?.id,
        action: "ai_chat",
      });
    } catch (err) {
      return { ok: false, status: 404, body: { error: err instanceof Error ? err.message : "Agent not found" } };
    }

    // Catalog picker writes Inference to Intelligence only. Persona / channel
    // agents stay local; inherit the workspace selection for this turn.
    agent = inheritWorkspaceChatInference(
      agent,
      getAgent(scope.db, "intelligence")
    );
    if (intelligenceOnly) {
      agent = pinAgentToVisitorModel(agent);
    }

    if (!llm.isReady() && !agentCanRunWithoutLocalLlm(agent.backend, scope.db, agent.id)) {
      return { ok: false, status: 503, body: {
        error:
          "LLM server not running. Start a local model, or connect Cursor subscription in Vault.",
      } };
    }

    if (!message?.trim() && images.length === 0) {
      return { ok: false, status: 400, body: { error: "Message or image required" } };
    }

    // ENGINE vs WORK split. The engine DB (agent owner's, or own when owned)
    // provides agent config, system prompt, tool definitions, and memory READS.
    // The work DB (always the actor's own tenant, or a shared session's home)
    // owns produced work: chats, messages, artifacts, and memory WRITES. For an
    // owned agent engineDb === workDb so behavior is byte-for-byte unchanged.
    const work = resolveChatWorkScope(req, chatId);
    const pinnedTenantIds = [
      ...new Set(
        [work.tenantId, scope.tenantId].filter(
          (id): id is string => Boolean(id && String(id).trim())
        )
      ),
    ];
    for (const id of pinnedTenantIds) pinTenantDb(id);

    const releaseTurnPins = () => {
      for (const id of pinnedTenantIds) unpinTenantDb(id);
    };

    // Live handles after pin (do not keep closed snapshots from req/auth).
    const engineDb = getTenantDb(scope.tenantId);
    const workDb = getTenantDb(work.tenantId);
    const scopeLive = { ...scope, db: engineDb };
    const workLive = { ...work, db: workDb };
    const chatKernelContext: OperationContext = {
      tenantId: workLive.tenantId,
      userId: auth.user.id,
      isAdmin: auth.user.isAdmin,
      role: (auth.tenantRole as OperationContext["role"]) ?? "editor",
      agentId: resolvedAgentId,
      source: "http",
      bus,
    };
    // Contribute-back: mirror new memories into the owner's engine DB only when
    // the caller opts in AND the agent is shared (no-op for owned agents).
    const contributeTenantId =
      contributeMemory && !scopeLive.owned ? scopeLive.tenantId : undefined;
    const contributeDb = contributeTenantId
      ? getTenantDb(contributeTenantId)
      : undefined;

    let activeChatId = chatId;
    let userMsgId: string;
    try {
      if (body.resumeInterrupted) {
        if (!activeChatId) {
          releaseTurnPins();
          return { ok: false, status: 400, body: { error: "chatId required to resume" } };
        }
        const turn = readChatTurnState(workDb, activeChatId);
        if (!turn?.userMessageId) {
          releaseTurnPins();
          return { ok: false, status: 409, body: { error: "No interrupted turn to resume" } };
        }
        userMsgId = turn.userMessageId;
      } else {
        if (!activeChatId) {
          const title = effectiveForceRosterId
            ? `bench:${effectiveForceRosterId}${
                benchRunId ? `:${benchRunId.replace(/^dogfood-/, "").slice(-24)}` : ""
              }`.slice(0, 96)
            : effectiveForceAutoRoute
              ? `bench:auto${
                  benchRunId
                    ? `:${benchRunId.replace(/^dogfood-/, "").slice(-24)}`
                    : ""
                }`.slice(0, 96)
            : summarizeRunCardTitle(message.trim()) ||
              message.trim().slice(0, 72) ||
              "New chat";
          activeChatId = createRecord(
            workDb,
            "ChatSession",
            { title, agent_id: resolvedAgentId },
            chatKernelContext
          ).id;
        }

        if (notebookId && auth.tenantId) {
          try {
            getNotebook(workDb, notebookId, {
              tenantId: auth.tenantId,
              userId: auth.user.id,
            });
            updateNotebook(workDb, notebookId, {
              tenantId: auth.tenantId,
              userId: auth.user.id,
              chatSessionId: activeChatId,
            });
            bindNotebookChatSession(workDb, notebookId, activeChatId);
          } catch (bindErr) {
            console.warn("[ai/chat] notebook bind failed", bindErr);
          }
        }

        userMsgId = createRecord(
          workDb,
          "ChatMessage",
          {
            chat_id: activeChatId,
            role: "user",
            content: { text: message, images },
          },
          chatKernelContext
        ).id;
      }
      markChatTurnRunning(workDb, {
        chatId: activeChatId,
        userMessageId: userMsgId,
        agentId: resolvedAgentId,
        userId: auth.user.id,
      });
    } catch (err) {
      releaseTurnPins();
      if (err instanceof KernelError) {
        return { ok: false, status: err.status, body: { error: err.message } };
      }
      throw err;
    }

    if (!body.resumeInterrupted) {
      broadcastAgentEvent(
        resolvedAgentId,
        "chat_message",
        {
          chatId: activeChatId,
          messageId: userMsgId,
          role: "user",
          agentId: resolvedAgentId,
          shared: !scopeLive.owned,
          sharedSession: Boolean(workLive.session),
        },
        workLive.tenantId
      );
    }

    return {
      ok: true,
      prepared: {
        auth,
        chatMode,
        sessionAutonomy,
        passengerMode,
        resolvedAgentId,
        agent,
        scope: scopeLive,
        engineDb,
        work: workLive,
        workDb,
        contributeDb,
        pinnedTenantIds,
        contributeTenantId,
        activeChatId: activeChatId!,
        userMsgId,
        chatKernelContext,
        images,
        history,
        platformContext,
        message: message ?? "",
        interestId,
        pathId,
        clientOs,
        forceRosterId: effectiveForceRosterId,
        forceToolSet: effectiveForceToolSet,
        forceInferencePlane: effectiveForceInferencePlane,
        forceAutoRoute: effectiveForceAutoRoute,
        forceHarnessProfileId: effectiveForceHarnessProfileId,
        forceSystemDelta,
        benchRunId,
        notebookId,
      },
    };

  }

  async function runAiChatTurn(
    prepared: import("../services/ai-chat-turn.js").PreparedAiChatTurn,
    transport: import("../services/ai-chat-turn.js").AiChatTurnTransport
  ): Promise<void> {
    const {
      auth,
      chatMode,
      sessionAutonomy,
      passengerMode,
      resolvedAgentId,
      agent,
      scope,
      engineDb,
      work,
      workDb,
      contributeDb,
      pinnedTenantIds,
      contributeTenantId,
      activeChatId,
      chatKernelContext,
      images,
      history,
      platformContext,
      message,
      interestId,
      pathId,
      clientOs,
      forceRosterId,
      forceToolSet,
      forceInferencePlane,
      forceAutoRoute,
      forceHarnessProfileId,
      forceSystemDelta,
      benchRunId,
      notebookId,
    } = prepared;

    /** Latency baseline for visitor guide telemetry (RSI capture). */
    const visitorTurnStartedAt = Date.now();

    const workTenantId = work.tenantId;
    const engineTenantId = scope.tenantId;
    const intelligenceOnly = getPublicChatEntitlement(auth.user.id).intelligenceOnly;

    try {
    const userParts: ChatMessagePart[] = [];
    if (message?.trim()) userParts.push({ type: "text", text: message.trim() });
    for (const img of images) {
      const url = img.startsWith("data:") ? img : `data:image/png;base64,${img}`;
      userParts.push({ type: "image_url", image_url: { url } });
    }
    const userContent =
      userParts.length === 1 && userParts[0].type === "text"
        ? userParts[0].text!
        : userParts;

    let lastSseWriteAt = Date.now();
    const send = (event: string, data: unknown) => {
      if (transport.isClosed()) return;
      transport.send(event, data);
      lastSseWriteAt = Date.now();
    };
    const sendSsePing = () => {
      if (transport.isClosed()) return;
      transport.sendPing?.();
      lastSseWriteAt = Date.now();
    };

    send("chat_id", { chatId: activeChatId });
    send("status", {
      phase: "preparing",
      message:
        agent.backend === "cursor_cloud" || agent.backend === "cursor"
          ? "Preparing Cursor…"
          : "Preparing…",
    });

    const abortController = { signal: transport.abortSignal };

    const statusHeartbeat = setInterval(() => {
      if (transport.abortSignal.aborted || transport.isClosed()) {
        return;
      }
      if (Date.now() - lastSseWriteAt < 2500) return;
      sendSsePing();
      send("status", {
        phase: "waiting",
        message:
          agent.backend === "cursor_cloud" || agent.backend === "cursor"
            ? "Waiting on Cursor…"
            : "Waiting on model…",
      });
    }, 3000);
    transport.abortSignal.addEventListener("abort", () => {
      clearInterval(statusHeartbeat);
    });

    // Host Active-work card is opened after Auto route (toolPolicy known).
    let activeWorkCardId: string | null = null;
    let activeWorkSkipped = false;

    const flowConfig = loadPromptFlowConfig(engineDb);
    const managedSupplyKeyRef =
      typeof (agent.config as { apiKeyRef?: unknown } | undefined)?.apiKeyRef ===
      "string"
        ? String((agent.config as { apiKeyRef?: string }).apiKeyRef)
        : "";
    const agentModel =
      typeof (agent.config as { model?: unknown } | undefined)?.model === "string"
        ? String((agent.config as { model?: string }).model)
        : "";
    const agentTransport =
      typeof (agent.config as { transport?: unknown } | undefined)?.transport ===
      "string"
        ? String((agent.config as { transport?: string }).transport)
        : "";
    const wantsPlatformAuto =
      isGodModeAutoSecretId(managedSupplyKeyRef) ||
      isGodModeAutoModelId(agentModel) ||
      agentTransport === GODMODE_AUTO_TRANSPORT;
    const wantsUserAuto =
      isUserAutoSecretId(managedSupplyKeyRef) ||
      isUserAutoModelId(agentModel) ||
      isUserAutoTransport(agentTransport);
    const dogfoodPlane =
      forceInferencePlane === "user" ? "user" : "platform";
    // CLI / ACP / Cursor Agents own their harness; do not rewrite them to
    // GodMode Inference Auto even if stale apiKeyRef/transport residue remains.
    const harnessOwnedBackend =
      agent.backend === "cli" ||
      agent.backend === "acp" ||
      agent.backend === "cursor";
    const wantsAuto =
      !harnessOwnedBackend &&
      (Boolean(forceAutoRoute) || wantsPlatformAuto || wantsUserAuto);
    const autoPlane = forceAutoRoute
      ? dogfoodPlane
      : wantsUserAuto
        ? "user"
        : "platform";
    let runAgent = agent;
    let autoRoute: AutoRouteResult | null = null;

    // Dogfood: pin roster for this turn only (no Auto, no picker write).
    if (forceRosterId) {
      if (dogfoodPlane === "platform" && !auth.user.isAdmin) {
        send("error", {
          error:
            "GodMode Inference dogfood is Admin only. Use User Inference benches for Vault keys.",
        });
        clearInterval(statusHeartbeat);
        markChatTurnIdle(workDb, activeChatId);
        return;
      }
      const entry = resolveForcedRosterEntry(forceRosterId, {
        plane: dogfoodPlane,
        userId: auth.user.id,
      });
      if (!entry) {
        send("error", { error: `Unknown roster id: ${forceRosterId}` });
        clearInterval(statusHeartbeat);
        markChatTurnIdle(workDb, activeChatId);
        return;
      }
      try {
        const forced = applyForcedRosterToAgent(agent, entry, forceToolSet, {
          plane: dogfoodPlane,
          userId: auth.user.id,
        });
        runAgent = forced.runAgent;
        autoRoute = forced.autoRoute;
        recordQuotaAttempt(entry.provider);
        send("status", {
          phase: "preparing",
          message: `Dogfood pin → ${entry.provider} ${entry.model}`,
          autoRoute: {
            band: autoRoute.band,
            provider: autoRoute.provider,
            model: autoRoute.modelId,
            rosterId: autoRoute.rosterId,
            toolSet: autoRoute.toolSet,
            plane: autoRoute.plane,
            source: "forceRosterId",
            benchRunId: benchRunId ?? null,
          },
        });
      } catch (err) {
        send("error", {
          error: err instanceof Error ? err.message : "forceRosterId failed",
        });
        clearInterval(statusHeartbeat);
        markChatTurnIdle(workDb, activeChatId);
        return;
      }
    } else if (wantsAuto) {
      const historyChars = history.reduce(
        (n, h) => n + (typeof h.content === "string" ? h.content.length : 0),
        0
      );
      const hasImages = Array.isArray(message)
        ? false
        : typeof message === "object" && message != null
          ? false
          : false;
      const userMessageText = typeof message === "string" ? message : "";
      // The visitor welcome guide must keep tool access even when the text is
      // not obviously tool-ish; otherwise Auto hides play_graph_tour.
      const visitorGuideTurn =
        agent.id === "intelligence" &&
        (auth.user.temporary === true ||
          !userHasInferenceSupply(auth.user.id));
      // Chat-first defaults chatMode to agent; do not treat that as tool intent.
      // Message text (and planLlmKnobs) decide toolPolicy none/light/full.
      const route = await resolveAutoRoute({
        userMessage: userMessageText,
        chatMode,
        hasTools: isToolishUserText(userMessageText) || visitorGuideTurn,
        hasImages,
        historyChars,
        preference: "auto",
        userId: auth.user.id,
        plane: autoPlane,
        agentId: agent.id,
        freeOnly: auth.user.temporary === true,
      });
      if (!route) {
        send("error", {
          error:
            autoPlane === "user"
              ? "User Inference · Auto has no healthy keys right now. Add Free Inference or paid keys in Vault, or attach a local GGUF (LLAMA_EXTERNAL)."
              : "GodMode Inference · Auto has no healthy platform supply right now. Wait for onboarding supply, or switch to User Inference · Auto after you add your own keys.",
          payPath: TRIAL_PAY_GODMODE_PATH,
        });
        clearInterval(statusHeartbeat);
        markChatTurnIdle(workDb, activeChatId);
        return;
      }
      if (
        forceToolSet &&
        isToolSet(forceToolSet) &&
        forceToolSet !== route.toolSet
      ) {
        route.toolSet = forceToolSet;
        route.toolPolicy = toolPolicyFromToolSet(forceToolSet);
        route.reasons = [
          ...(route.reasons ?? []),
          `dogfood forceToolSet=${forceToolSet}`,
        ];
      }
      autoRoute = route;
      recordQuotaAttempt(route.provider);
      // Systems‑1 toolSet pack (request_tools included when not none).
      const packNames = initialAdvertisedToolNames(route.toolSet ?? "none");
      const toolAllow =
        packNames == null
          ? agent.toolAllow
          : packNames.length === 0
            ? []
            : agent.toolAllow == null
              ? packNames
              : packNames.filter(
                  (n) =>
                    agent.toolAllow!.includes(n) || n === REQUEST_TOOLS_NAME
                );
      // Local roster uses openai_compatible against LLAMA_EXTERNAL (same as
      // cloud Auto). LocalLlamaBackend needs a scanned on-disk GGUF path, which
      // the hub attach may not have when the weights live on another host.
      runAgent = {
        ...agent,
        backend: "provider",
        thinking: {
          ...agent.thinking,
          enableThinking: route.enableThinking,
        },
        sampling: {
          ...agent.sampling,
          maxTokens:
            route.maxTokens > 0 ? route.maxTokens : agent.sampling.maxTokens,
        },
        toolAllow,
        config: {
          ...(agent.config ?? {}),
          provider: "openai_compatible",
          model: route.modelId,
          ...(auth.user.temporary ? { visitorReadOnly: true } : {}),
          transport: route.transport,
          baseUrl: route.baseUrl,
          apiKeyRef: route.apiKeyRef,
          godmodeAuto: autoPlane === "platform",
          userAuto: autoPlane === "user",
          godmodeAutoBand: route.band,
          godmodeAutoRosterId: route.rosterId,
          openrouter: route.transport === "openrouter" ? true : undefined,
          groq: route.transport === "groq" ? true : undefined,
        },
      };
      send("status", {
        phase: "preparing",
        message: `Auto → ${route.provider} ${route.modelId} (${route.band})`,
        autoRoute: {
          band: route.band,
          provider: route.provider,
          model: route.modelId,
          rosterId: route.rosterId,
          classify: route.classify,
          complexityScore: route.complexityScore,
          enableThinking: route.enableThinking,
          maxTokens: route.maxTokens,
          toolPolicy: route.toolPolicy,
          toolSet: route.toolSet,
          source: route.source,
          confidence: route.confidence,
        },
      });
    }

    const chatModeForActiveWork = chatMode ?? "agent";
    if (
      shouldBeginActiveWorkRunCard({
        userMessage: message?.trim() ?? "",
        chatMode: chatModeForActiveWork,
        toolPolicy: autoRoute?.toolPolicy ?? null,
      })
    ) {
      try {
        const runCard = beginActiveWorkRunCard({
          db: workDb,
          agentId: agent.id,
          chatId: activeChatId!,
          userMessage: message?.trim() ?? "",
          tenantId: work.tenantId,
        });
        activeWorkCardId = runCard.cardId;
        send("status", {
          phase: "preparing",
          message: "Active Work host card ready",
          hostCardId: runCard.cardId,
        });
      } catch (err) {
        console.error("[active-work] begin run card failed", err);
        send("status", {
          phase: "preparing",
          message:
            "Active Work host card unavailable; prefer todo_write still, avoid inventing a second plan parent",
          hostCardId: null,
        });
      }
    } else {
      activeWorkSkipped = true;
    }

    // Harness dialect after Auto roster model is on runAgent.config.
    // Dogfood experiment=harness can pin a profile id / model hint.
    const harnessAgent = forceHarnessProfileId
      ? {
          ...runAgent,
          config: {
            ...(runAgent.config ?? {}),
            model: forceHarnessProfileId,
          },
        }
      : runAgent;
    const harnessProfile = resolveProfileForAgent(
      harnessAgent,
      forceHarnessProfileId ??
        llm.getStatus().modelPath ??
        (typeof runAgent.config?.model === "string"
          ? runAgent.config.model
          : null)
    );
    const usingManagedSupply = Boolean(
      autoPlane === "platform" &&
        wantsPlatformAuto &&
        managedSupplyKeyRef &&
        isGodModeInferenceSupplySecretId(managedSupplyKeyRef) &&
        // Local Auto (LLAMA_EXTERNAL) is free compute; do not burn / require grant.
        autoRoute?.provider !== "local" &&
        // User Inference · Auto never burns platform grants.
        !autoRoute?.userVaultSupply
    );
    const activeInferenceGrant = usingManagedSupply
      ? findActiveGodModeInferenceGrant({ userId: auth.user.id })
      : null;
    // Platform Admin: unlimited GodMode Inference (Admin supply keys, no grant).
    const adminUnlimitedInference = Boolean(auth.user.isAdmin);
    const freeAutoRoute =
      autoRoute != null &&
      Number(autoRoute.costPer1kIn) === 0 &&
      Number(autoRoute.costPer1kOut) === 0;
    if (
      usingManagedSupply &&
      !adminUnlimitedInference &&
      !freeAutoRoute &&
      !isGrantSpendable(activeInferenceGrant)
    ) {
      send("error", {
        error: config.isSaas
          ? "GodMode Inference allowance exhausted. Keep a Cloud seat, buy Inference in Vault, or connect Supported BYOK."
          : "GodMode Inference allowance exhausted. Buy Inference in Vault for this Local install, or connect Supported BYOK / a local model.",
        payPath: TRIAL_PAY_GODMODE_PATH,
        convertHint: config.isSaas
          ? "On GodMode Cloud: seat plus Inference (or BYOK)."
          : "On GodMode Local: Inference or BYOK / local models.",
        cloudSeatPath: config.isSaas ? "/settings?tab=account" : "",
        cloudSeatCtaLabel: config.isSaas ? "Cloud seat" : "",
        deploymentSurface: config.isSaas ? "saas" : "local",
      });
      clearInterval(statusHeartbeat);
      markChatTurnIdle(workDb, activeChatId);
      return;
    }
    // Trial welcome-guide RBAC is only for managed Inference provider turns.
    // Cursor / local / remote must keep the full agent tool surface even if a
    // stale apiKeyRef was left on agent.config from a prior provider selection.
    // Support Bug pill / Log-Handoff must keep filing tools on trial credit
    // (Cloud dogfood: trial RBAC stripped report_platform_issue → ask_guide_choice).
    const supportBypassSignupGuide = shouldBypassSignupGuideForSupport({
      pathId: pathId ?? null,
      userMessage: typeof message === "string" ? message : null,
      historyTexts: history.map((h) =>
        typeof h.content === "string" ? h.content : null
      ),
    });
    const trialSignupGuideActive =
      agent.backend === "provider" &&
      usingManagedSupply &&
      isSignupGuideModeEnabled() &&
      activeInferenceGrant?.kind === "trial" &&
      !supportBypassSignupGuide;
    // Until the user has Vault Auto supply (or local Auto), Intelligence stays
    // on first-key / Inference fill guidance (platform supply may power turns).
    const firstKeyGuideActive =
      agent.id === "intelligence" &&
      (auth.user.temporary === true ||
        !userHasInferenceSupply(auth.user.id)) &&
      !supportBypassSignupGuide;
    const signupGuideActive = trialSignupGuideActive || firstKeyGuideActive;
    // Welcome-guide turns should spend tokens on the answer and tool calls, not
    // a long private reasoning trace that can exhaust a small free-model budget.
    if (signupGuideActive) {
      runAgent = {
        ...runAgent,
        thinking: { ...runAgent.thinking, enableThinking: false },
        sampling: {
          ...runAgent.sampling,
          maxTokens: Math.max(runAgent.sampling.maxTokens, 1024),
        },
      };
    }
    // Semantic (RAG) memory READS come from the engine DB (the agent owner's
    // accumulated knowledge powers the engine). Falls back to recency inside the
    // helper when the embedder is down, so chat never blocks on embeddings.
    // Runs after SSE is open so Cloudflare sees heartbeats during slow prep.
    let memoryOverride: string | undefined;
    let capabilitiesOverride: string | undefined;
    let wikiOverride = "";
    try {
      if (embeddings) {
        void embeddings.ensureTenantBackfill(scope.tenantId);
      }
      memoryOverride = embeddings
        ? await getSemanticMemoriesText(
            engineDb,
            embeddings.getEmbeddingClient(),
            message?.trim() ?? "",
            { chatId: activeChatId, agentId: agent.id, topK: config.embeddings.ragTopK }
          )
        : undefined;
      capabilitiesOverride = embeddings
        ? await getCapabilitiesText(
            engineDb,
            embeddings.getEmbeddingClient(),
            message?.trim() ?? "",
            { agentId: agent.id, topK: config.embeddings.ragTopK }
          )
        : undefined;
      const wikiTenantIds = [
        ...new Set(
          [auth.tenantId, scope.tenantId, work.tenantId].filter(
            (id): id is string => Boolean(id)
          )
        ),
      ];
      const wikiTenantId =
        auth.tenantId ?? wikiTenantIds[0] ?? scope.tenantId ?? null;
      if (notebookId && wikiTenantId) {
        // Hard filter: notebook sessions only inject granted wiki sources.
        // Global memory and hybrid wiki are skipped to prevent grant leakage.
        memoryOverride = "";
        capabilitiesOverride = undefined;
        wikiOverride = getNotebookWikiOverride(
          getTenantDb(wikiTenantId),
          notebookId,
          message?.trim() ?? "",
          { topK: config.embeddings.wikiRagTopK }
        );
      } else {
        wikiOverride = wikiTenantId
          ? await getHybridWikiText(
              getTenantDb(wikiTenantId),
              embeddings?.isEmbedderReady()
                ? embeddings.getEmbeddingClient()
                : undefined,
              message?.trim() ?? "",
              {
                tenantIds: wikiTenantIds.length
                  ? wikiTenantIds
                  : [wikiTenantId],
                topK: config.embeddings.wikiRagTopK,
              }
            )
          : "";
      }
    } catch (prepErr) {
      const prepMessage =
        prepErr instanceof Error ? prepErr.message : String(prepErr);
      console.error("[ai/chat] prompt prep failed", prepErr);
      send("error", {
        error: prepMessage || "Chat prep failed before the model started.",
      });
      markChatTurnIdle(workDb, activeChatId);
      if (activeWorkCardId) {
        try {
          completeActiveWorkRunCard({
            db: workDb,
            cardId: activeWorkCardId,
            tenantId: work.tenantId,
            outcome: "error",
            summary: prepMessage,
          });
        } catch (completeErr) {
          console.error("[active-work] complete run card failed", completeErr);
        }
      }
      clearInterval(statusHeartbeat);
      return;
    }
    const agentWorkspace =
      typeof (agent.config as { workspace?: unknown } | undefined)?.workspace ===
      "string"
        ? String((agent.config as { workspace?: string }).workspace)
        : undefined;
    maybeSyncCursorWorkspaceKnowledge(
      engineDb,
      agent,
      auth.tenantId,
      agentWorkspace
    );
    const platformContextEnriched = enrichPlatformContextWithMcp(
      enrichPlatformContextWithGit(platformContext, {
        tenantId: auth.tenantId,
        workspace: agentWorkspace,
      }),
      {
        tenantId: auth.tenantId,
        workspace: agentWorkspace,
        execution: mcpExecutionForAgent(agent, {
          tenantId: auth.tenantId,
          workspace: agentWorkspace,
        }),
        mcpWorkspace: getWorkspaceMcpOverlay(engineDb),
      }
    );
    const compactAuto =
      autoRoute?.toolPolicy === "light" || autoRoute?.toolPolicy === "none";
    const assembled = assemblePrompt(engineDb, {
      basePrompt: runAgent.systemPrompt,
      platformContext: platformContextEnriched,
      chatId: activeChatId,
      historyCount: history.length,
      userPreview: message?.trim(),
      flowConfig,
      enableThinking: runAgent.thinking.enableThinking,
      thinkingEfficiency: runAgent.thinking.thinkingEfficiency,
      nativeTools: runAgent.thinking.nativeTools,
      agentId: runAgent.id,
      tenantId: auth.tenantId,
      agent: runAgent,
      memoryOverride: compactAuto ? undefined : memoryOverride,
      wikiOverride: compactAuto ? undefined : wikiOverride || undefined,
      capabilitiesOverride: compactAuto ? undefined : capabilitiesOverride,
      chatMode,
      toolPolicy: autoRoute?.toolPolicy,
      // Compact Auto turns skip profile/signup harness deltas (often 1k+ tokens).
      // Passenger still injects so the Agent knows to drive the shell.
      harnessDelta: (() => {
        const parts: string[] = [];
        if (signupGuideActive) {
          parts.push(
            harnessProfile.harnessDelta,
            firstKeyGuideActive
              ? FIRST_KEY_GUIDE_HARNESS_DELTA
              : SIGNUP_GUIDE_HARNESS_DELTA,
            signupGuideVisualChatDelta(platformContext?.visualChat !== false)
          );
        } else if (!compactAuto && harnessProfile.harnessDelta) {
          parts.push(harnessProfile.harnessDelta);
        }
        if (passengerMode) parts.push(getPassengerModeHarnessBlock());
        return parts.length > 0 ? parts.filter(Boolean).join("\n\n") : undefined;
      })(),
    });
    const systemPromptBase = `${assembled.systemPrompt}\n\n${formatActiveWorkHostContext(
      activeWorkCardId,
      { skipped: activeWorkSkipped }
    )}`;
    // Put the inferred visitor intent at the very end so small guide models
    // still see the required page tool call after the long harness prompt.
    const visitorIntent = signupGuideActive
      ? inferVisitorGuideIntent(message ?? "")
      : null;
    const visitorIntentHint = visitorIntent
      ? visitorIntentHarnessHint(message ?? "")
      : "";
    const systemPrompt = forceSystemDelta
      ? `${systemPromptBase}\n\n# Bench scaffold\n${forceSystemDelta}`
      : visitorIntentHint
        ? `${systemPromptBase}\n\n${visitorIntentHint}`
        : systemPromptBase;

    const historyAgentMessages = historyToAgentMessages(history, {
      stripThinking: harnessProfile.stripThinkingFromHistory,
    });
    const ctxSize = llm.getStatus().ctxSize;
    const modelContextHint =
      typeof (runAgent as { config?: { contextLength?: number } }).config
        ?.contextLength === "number"
        ? (runAgent as { config?: { contextLength?: number } }).config!
            .contextLength
        : null;
    const existingBoundary = activeChatId
      ? readChatCompactionBoundary(workDb, activeChatId)
      : null;
    let compactResult = prepareCompactedHistory({
      messages: historyAgentMessages,
      ctxSize,
      modelContextHint,
      existingBoundary,
    });
    if (compactResult.needsSummary) {
      let summaryText: string | null = null;
      if (llm.isReady()) {
        summaryText = await runCompactionSummary({
          baseUrl: llm.getServerBaseUrl(),
          apiKey: null,
          model: "default",
          head: compactResult.headForSummary,
        });
      } else if (autoRoute) {
        const apiKey =
          autoRoute.plane === "user" || autoRoute.userVaultSupply
            ? resolveUserVaultSupplyKey(autoRoute.provider, auth.user.id)
            : resolveGodModeInferenceSupplyKey(autoRoute.provider);
        summaryText = await runCompactionSummary({
          baseUrl: autoRoute.baseUrl,
          apiKey,
          model: autoRoute.modelId,
          head: compactResult.headForSummary,
        });
      }
      if (summaryText) {
        compactResult = applyCompactionSummary({
          summary: summaryText,
          head: compactResult.headForSummary,
          tail: compactResult.tail,
          prunedCount: compactResult.prunedCount,
        });
      } else {
        compactResult = fallbackCharCompact(historyAgentMessages, {
          ctxSize,
          modelContextHint,
        });
      }
    }
    if (
      compactResult.boundary &&
      activeChatId &&
      compactResult.summarized
    ) {
      writeChatCompactionBoundary(workDb, activeChatId, compactResult.boundary);
    }
    const compactedHistory = compactResult.messages;
    const droppedTurns = compactResult.droppedTurns;
    const scratchpad = compactResult.scratchpad;
    if (droppedTurns > 0 && activeChatId && memoryMaintenance) {
      // Compaction erased turns — enqueue distill so episodic knowledge survives.
      memoryMaintenance.enqueueDistill({
        chatId: activeChatId,
        agentId: agent.id,
        tenantId: work.tenantId,
      });
    }

    const systemPromptWithScratchpad = scratchpad
      ? `${systemPrompt}\n\n${scratchpad}`
      : systemPrompt;

    const paidInferenceGrant =
      adminUnlimitedInference ||
      activeInferenceGrant?.kind === "pack" ||
      activeInferenceGrant?.kind === "subscription";
    const interestGuideText =
      usingManagedSupply && !paidInferenceGrant
        ? pathModelGuide(pathId ?? "", clientOs) ??
          interestModelGuide(interestId ?? "", clientOs)
        : null;
    const supportIntakeGuide = resolveSupportIntakeGuide({
      pathId: pathId ?? null,
      userMessage: typeof message === "string" ? message : null,
    });
    const guideInjectText = [interestGuideText, supportIntakeGuide]
      .filter((s): s is string => Boolean(s && String(s).trim()))
      .join("\n\n");
    const guidedUserContent =
      typeof userContent === "string" && guideInjectText
        ? `${userContent}\n\n${guideInjectText}`
        : Array.isArray(userContent) && guideInjectText
          ? [{ type: "text" as const, text: guideInjectText }, ...userContent]
          : userContent;

    const messages: ChatMessage[] = [
      { role: "system", content: systemPromptWithScratchpad },
      ...compactedHistory.map((h) => ({
        role: h.role as "user" | "assistant",
        content: h.content,
        ...(h.tool_calls ? { tool_calls: h.tool_calls } : {}),
        ...(h.tool_call_id ? { tool_call_id: h.tool_call_id, name: h.name } : {}),
      })),
      { role: "user", content: guidedUserContent },
    ];

    const sampling = applyProfileSampling(
      {
        temperature: runAgent.sampling.temperature,
        topP: runAgent.sampling.topP,
        topK: runAgent.sampling.topK,
        minP: runAgent.sampling.minP,
        repeatPenalty: runAgent.sampling.repeatPenalty,
        presencePenalty: runAgent.sampling.presencePenalty,
        frequencyPenalty: runAgent.sampling.frequencyPenalty,
        maxTokens: runAgent.sampling.maxTokens,
        seed: runAgent.sampling.seed,
      },
      harnessProfile
    );

    // Snapshot what we send so the AI Settings inspector can show it. Image
    // payloads are huge base64 blobs, so we only record their count.
    llm.recordLastRequest({
      at: new Date().toISOString(),
      systemPrompt: systemPromptWithScratchpad,
      sampling,
      endpoint: `${llm.getServerBaseUrl()}/v1/chat/completions`,
      sections: assembled.sections,
      omitted: assembled.omitted,
      messages: messages.map((m) => {
        const parts = Array.isArray(m.content) ? m.content : [m.content];
        const text = parts
          .map((p) => (typeof p === "string" ? p : p.text ?? ""))
          .join(" ");
        const images = Array.isArray(m.content)
          ? m.content.filter((p) => typeof p !== "string" && p.type === "image_url").length
          : 0;
        return {
          role: m.role,
          preview: text.length > 500 ? `${text.slice(0, 500)}…` : text,
          images,
        };
      }),
    });

    let fullContent = "";
    let reasoningRaw = "";
    let usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
    const markStreamActivity = () => {
      lastSseWriteAt = Date.now();
    };

    // Server-side accumulation of Cursor-style parts (thinking / tool / todos /
    // text) so a reloaded chat replays tool cards and reasoning faithfully.
    type ServerPart = Record<string, unknown> & { kind: string };
    const parts: ServerPart[] = [];
    let segRaw = "";
    const isTodoTool = (n: string) =>
      n === "todo_write" || n === "update_todos" || n === "write_todos";
    const commitSeg = () => {
      if (!segRaw.trim()) {
        segRaw = "";
        return;
      }
      const { thinking: th, answer: ans } = parseThinking(segRaw);
      if (th) parts.push({ kind: "thinking", text: th, startedAt: 0, endedAt: 0 });
      if (ans) parts.push({ kind: "text", text: ans });
      segRaw = "";
    };
    const partReasoning = (chunk: string) => {
      reasoningRaw += chunk;
      const last = parts[parts.length - 1];
      if (last?.kind === "thinking") {
        last.text = (last.text as string) + chunk;
      } else {
        parts.push({ kind: "thinking", text: chunk, startedAt: 0, endedAt: 0 });
      }
    };
    const partToolCall = (
      name: string,
      args: Record<string, unknown>,
      id?: string
    ) => {
      commitSeg();
      if (isTodoTool(name)) {
        // Normalize the same way the executor does so the in-chat checklist
        // mirrors the persisted Kanban cards even when the model emits the list
        // under aliases (tasks/items) or items with text/columnId fields.
        const items = normalizeTodoItems(args);
        const existing = parts.find((p) => p.kind === "todos");
        if (existing) existing.items = items;
        else parts.push({ kind: "todos", items });
        return;
      }
      if (id) {
        for (let i = parts.length - 1; i >= 0; i--) {
          if (parts[i].kind === "tool" && parts[i].id === id) {
            parts[i].name = name;
            parts[i].args = args;
            return;
          }
        }
      }
      parts.push({
        kind: "tool",
        id: id ?? `t-${parts.length}`,
        name,
        args,
        status: "running",
        startedAt: 0,
      });
    };
    const partToolResult = (result: unknown, id?: string, isError?: boolean) => {
      for (let i = parts.length - 1; i >= 0; i--) {
        if (parts[i].kind === "tool" && parts[i].id === id) {
          parts[i].result = result;
          parts[i].status = isError ? "error" : "done";
          parts[i].endedAt = 0;
          break;
        }
      }
    };

    try {
      send("status", {
        phase: "starting",
        message:
          agent.backend === "cursor_cloud" || agent.backend === "cursor"
            ? "Starting Cursor…"
            : "Starting model…",
      });
      const baseUrl = llm.getServerBaseUrl();
      const agentMessages: AgentMessage[] = messages.map((m) => {
        const toolFields = {
          ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}),
          ...(m.tool_call_id ? { tool_call_id: m.tool_call_id, name: m.name } : {}),
        };
        if (typeof m.content === "string") {
          return {
            role: m.role as AgentMessage["role"],
            content: m.content,
            ...toolFields,
          };
        }
        const parts: AgentContentPart[] = [];
        for (const part of m.content) {
          if (part.type === "image_url" && part.image_url?.url) {
            parts.push({
              type: "image_url",
              image_url: { url: part.image_url.url },
            });
          } else if (part.text) {
            parts.push({ type: "text", text: part.text });
          }
        }
        const text = parts
          .filter((part) => part.type === "text")
          .map((part) => part.text)
          .join("\n");
        return {
          role: m.role as AgentMessage["role"],
          content: text,
          ...(parts.some((part) => part.type === "image_url") ? { parts } : {}),
          ...toolFields,
        };
      });

      if (agent.thinking.nativeTools || agent.backend !== "local") {
        let streamed = "";
        // Backend (LoRA/config) and advertised tool definitions come from the
        // engine DB; tool execution writes (artifacts, memory) land in the work
        // DB. Memory contribute-back (if enabled) mirrors into the engine DB.
        const backend = getBackend(runAgent, engineDb, llm);
        await ensureMcpHostBeforeRun({
          agent: runAgent,
          tenantId: auth.tenantId,
          db: engineDb,
        });
        const rawSchemas = getToolSchemasForLlm(engineDb, runAgent.id, chatMode);
        const profileFilterOpts = {
          userMessage: message?.trim(),
          pathname: platformContext?.pathname,
          mentionIds: platformContext?.mentionedSources?.map((s) => s.id) ?? [],
        };
        const profileSchemas = filterSchemasForProfile(
          rawSchemas,
          harnessProfile,
          profileFilterOpts
        );
        const applyVisitorToolCeiling = <
          T extends { function: { name: string } },
        >(
          schemas: T[]
        ): T[] =>
          intelligenceOnly
            ? schemas.filter((s) => isVisitorChatToolAllowed(s.function.name))
            : schemas;
        // Trial welcome-guide: hard RBAC to orientation tools only.
        // Normal chat: drop signup-only ask_guide_choice so Support cannot
        // mis-route into Explore/buy buttons. Visitors keep a narrower ceiling
        // with no filesystem, terminal, git, records, memory, or artifact writes.
        const guidedSchemas = signupGuideActive
          ? filterSchemasForSignupGuide(profileSchemas)
          : filterSchemasOutsideSignupGuide(profileSchemas);
        const guideSchemas = applyVisitorToolCeiling(guidedSchemas);
        const toolSet = autoRoute?.toolSet ?? "full";
        // Ceiling = agent-visible schemas (profile + signup). Pack is the start set.
        const ceilingSchemas = guideSchemas;
        const ceilingNames = ceilingSchemas.map((s) => s.function.name);
        // Signup-guide turns must expose the guide tools regardless of the Auto
        // pack, otherwise a compact/free-model route hides play_graph_tour.
        const guidePackBypass = signupGuideActive;
        const initialPack =
          autoRoute && !guidePackBypass
            ? initialAdvertisedToolNames(toolSet)
            : null;
        let expandedNameSet = new Set(
          initialPack == null
            ? ceilingNames
            : initialPack.filter(
                (n) =>
                  ceilingNames.includes(n) ||
                  (!intelligenceOnly && n === REQUEST_TOOLS_NAME)
              )
        );
        let expansionsUsed = 0;
        let toolSchemas =
          autoRoute && !guidePackBypass
            ? ceilingSchemas.filter((s) => expandedNameSet.has(s.function.name))
            : guideSchemas;
        if (
          autoRoute &&
          !intelligenceOnly &&
          initialPack?.includes(REQUEST_TOOLS_NAME) &&
          !toolSchemas.some((s) => s.function.name === REQUEST_TOOLS_NAME)
        ) {
          const fromRaw = rawSchemas.find(
            (s) => s.function.name === REQUEST_TOOLS_NAME
          );
          if (fromRaw) {
            toolSchemas = [...toolSchemas, fromRaw];
            expandedNameSet.add(REQUEST_TOOLS_NAME);
          }
        }
        if (autoRoute) {
          const schemaChars = JSON.stringify(toolSchemas).length;
          console.info(
            `[auto-tpm] toolSet=${toolSet} policy=${autoRoute.toolPolicy} band=${autoRoute.band} maxTokens=${autoRoute.maxTokens} schemas=${toolSchemas.length} schemaChars=${schemaChars} systemChars=${systemPrompt.length} harness=${harnessProfile.id}`
          );
        }
        const expandAdvertisedTools = (opts: {
          packs?: string[];
          names?: string[];
        }) => {
          if (expansionsUsed >= MAX_TOOL_EXPAND_PER_TURN) {
            return {
              added: [] as string[],
              available: [...expandedNameSet],
              remainingExpansions: 0,
              tools: toolSchemas,
            };
          }
          const { next, added } = expandToolNames({
            current: [...expandedNameSet],
            ceiling: ceilingNames,
            packs: opts.packs,
            names: opts.names,
          });
          if (added.length === 0) {
            return {
              added,
              available: [...expandedNameSet],
              remainingExpansions: MAX_TOOL_EXPAND_PER_TURN - expansionsUsed,
              tools: toolSchemas,
            };
          }
          expansionsUsed += 1;
          expandedNameSet = new Set(next);
          toolSchemas = [
            ...ceilingSchemas.filter((s) => expandedNameSet.has(s.function.name)),
          ];
          const fromRaw = rawSchemas.find(
            (s) => s.function.name === REQUEST_TOOLS_NAME
          );
          if (
            expandedNameSet.has(REQUEST_TOOLS_NAME) &&
            fromRaw &&
            !toolSchemas.some((s) => s.function.name === REQUEST_TOOLS_NAME)
          ) {
            toolSchemas = [...toolSchemas, fromRaw];
          }
          return {
            added,
            available: [...expandedNameSet],
            remainingExpansions: MAX_TOOL_EXPAND_PER_TURN - expansionsUsed,
            tools: toolSchemas,
          };
        };
        const refreshGuideSchemas = () => {
          const next = filterSchemasForProfile(
            getToolSchemasForLlm(engineDb, runAgent.id, chatMode),
            harnessProfile,
            profileFilterOpts
          );
          const filteredGuide = signupGuideActive
            ? filterSchemasForSignupGuide(next)
            : filterSchemasOutsideSignupGuide(next);
          const guided = applyVisitorToolCeiling(filteredGuide);
          if (!autoRoute) return guided;
          // Plugin install may add tools: raise ceiling, keep expanded set.
          for (const s of guided) {
            if (!ceilingNames.includes(s.function.name)) {
              ceilingNames.push(s.function.name);
              expandedNameSet.add(s.function.name);
            }
          }
          toolSchemas = guided.filter((s) => expandedNameSet.has(s.function.name));
          return toolSchemas;
        };
        const thinkingFromAuto = signupGuideActive
          ? false
          : autoRoute
            ? autoRoute.enableThinking
            : harnessProfile.enableThinkingDefault;
        const answer = await backend.run({
          agent: runAgent,
          messages: agentMessages,
          chatMode,
          toolSchemas,
          refreshToolSchemas: refreshGuideSchemas,
          expandAdvertisedTools: autoRoute
            ? expandAdvertisedTools
            : undefined,
          toolExpandCeilingNames: autoRoute ? ceilingNames : undefined,
          forceFirstTool:
            signupGuideActive && visitorIntent && autoRoute?.provider !== "local"
              ? "open_public_resource"
              : undefined,
          toolMode:
            harnessProfile.toolMode === "grammar" ? "grammar" : "native",
          samplingOverlay: {
            temperature: harnessProfile.sampling.temperature,
            topP: harnessProfile.sampling.topP,
            topK: harnessProfile.sampling.topK,
          },
          providerExtras: (() => {
            const wantExtras =
              harnessProfile.reasoningEffort ||
              harnessProfile.clearThinking != null ||
              thinkingFromAuto != null;
            if (!wantExtras) return undefined;
            // Signup-guide / harness Z.AI thinking body is Z.AI-only.
            // Auto → Groq (and other non-Z.AI hosts) reject `thinking`.
            const zaiRoute =
              (autoRoute?.transport ?? "").toLowerCase() === "zai";
            if (!zaiRoute) {
              return { thinkingEnabled: thinkingFromAuto };
            }
            return {
              thinkingEnabled: thinkingFromAuto,
              reasoningEffort: signupGuideActive
                ? "low"
                : harnessProfile.reasoningEffort,
              clearThinking: signupGuideActive
                ? true
                : harnessProfile.clearThinking,
            };
          })(),
          toolCtx: {
            get db() {
              return getTenantDb(workTenantId);
            },
            get contributeDb() {
              return contributeTenantId
                ? getTenantDb(contributeTenantId)
                : undefined;
            },
            chatId: activeChatId,
            notebookId,
            bridgePort,
            llm,
            queue,
            embedder: embeddings?.isEmbedderReady("code")
              ? embeddings.getEmbeddingClient("code")
              : embeddings?.isEmbedderReady("memory")
                ? embeddings.getEmbeddingClient("memory")
                : undefined,
            activeAgentId: agent.id,
            activeTaskCardId: activeWorkCardId ?? undefined,
            userId: auth.user.id,
            isAdmin: Boolean(auth.user.isAdmin),
            temporary: auth.user.temporary === true,
            tenantId: workTenantId,
            sessionAutonomy,
            turnImages: images,
            abortSignal: abortController.signal,
            onTerminalOutput: (chunk) => {
              send("terminal_output", {
                toolCallId: chunk.toolCallId,
                stream: chunk.stream,
                text: chunk.text,
              });
            },
            onTerminalMonitor: (chunk) => {
              send("terminal_monitor", {
                toolCallId: chunk.toolCallId,
                sessionId: chunk.sessionId,
                text: chunk.text,
              });
            },
          },
          abortSignal: abortController.signal,
          maxIterations: harnessProfile.maxChatIterations,
          onToken: (chunk) => {
            markStreamActivity();
            streamed += chunk;
            segRaw += chunk;
            send("token", { content: chunk });
          },
          onReasoning: (chunk) => {
            markStreamActivity();
            partReasoning(chunk);
            send("reasoning", { content: chunk });
          },
          onToolCall: (name, args, toolCallId) => {
            markStreamActivity();
            partToolCall(name, args, toolCallId);
            send("tool_call", { toolCallId, name, args });
          },
          onToolCallDelta: (toolCallId, name, args) => {
            let found = false;
            for (let i = parts.length - 1; i >= 0; i--) {
              if (parts[i].kind === "tool" && parts[i].id === toolCallId) {
                parts[i].args = args;
                parts[i].name = name;
                found = true;
                break;
              }
            }
            if (!found) {
              partToolCall(name, args, toolCallId);
            }
            send("tool_call_delta", { toolCallId, name, args });
          },
          onToolResult: (name, result, toolCallId, isError) => {
            partToolResult(result, toolCallId, isError);
            send("tool_result", { toolCallId, name, result, isError });
            try {
              appendChatTurnCheckpoint(
                workDb,
                activeChatId,
                checkpointFromToolResult(name, result, isError)
              );
            } catch {
              /* checkpoint is best-effort */
            }
          },
          onTerminalOutput: (toolCallId, chunk) => {
            send("terminal_output", { toolCallId, ...chunk });
          },
          onTerminalMonitor: (toolCallId, chunk) => {
            send("terminal_monitor", { toolCallId, ...chunk });
          },
          onUsage: (u) => {
            usage = u;
          },
          onConfirmRequired: async ({ toolCallId, name, args }) => {
            const auto = await import("../services/confirm-policy.js").then((m) =>
              m.shouldAutoApproveTool(
                agent,
                name,
                undefined,
                { toolCallId, name, args },
                sessionAutonomy
              )
            );
            if (auto) return true;
            const { previewWriteToolDiff } = await import(
              "../services/coding/fs-tools.js"
            );
            const { previewGitToolDiff } = await import(
              "../services/coding/git-tools.js"
            );
            const preview = {
              ...previewWriteToolDiff(name, args, {
                tenantId: work.tenantId,
              }),
              ...previewGitToolDiff(name, args, {
                tenantId: work.tenantId,
              }),
            };
            send("tool_confirm_required", {
              toolCallId,
              name,
              args,
              ...preview,
            });
            return waitForToolConfirmation(toolCallId);
          },
        });
        fullContent = answer || streamed;
        // Metered debit from provider usage before any char-based estimate.
        // Missing / zero retail falls back so managed turns are never free.
        // Platform Admin is unlimited: do not burn trial/pack grants.
        if (
          usingManagedSupply &&
          activeInferenceGrant &&
          !adminUnlimitedInference
        ) {
          const parsedUsage = parseGodModeInferenceUsage(usage);
          const retailUsd = parsedUsage
            ? godModeInferenceRetailUsd(parsedUsage)
            : 0;
          recordGodModeInferenceSpend({
            grantId: activeInferenceGrant.id,
            usd: retailUsd > 0 ? retailUsd : turnCostUsd(),
          });
        }
        // Estimate token usage for backends that don't report it, so the
        // context meter works for native-tools / provider / cursor agents.
        if (!usage.total_tokens) {
          const promptChars = agentMessages.reduce(
            (a, m) => a + (m.content?.length ?? 0),
            0
          );
          const pt = Math.ceil(promptChars / 4);
          const ct = Math.ceil(fullContent.length / 4);
          usage = {
            prompt_tokens: pt,
            completion_tokens: ct,
            total_tokens: pt + ct,
          };
        }
      } else {
        const upstream = await fetch(`${baseUrl}/v1/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "default",
            messages,
            stream: true,
            stream_options: { include_usage: true },
            temperature: sampling.temperature,
            top_p: sampling.topP,
            top_k: sampling.topK,
            min_p: sampling.minP,
            repeat_penalty: sampling.repeatPenalty,
            presence_penalty: sampling.presencePenalty,
            frequency_penalty: sampling.frequencyPenalty,
            max_tokens: sampling.maxTokens > 0 ? sampling.maxTokens : undefined,
            seed: sampling.seed >= 0 ? sampling.seed : undefined,
          }),
        });

        if (!upstream.ok) {
          const errText = await upstream.text();
          throw new Error(errText || `Upstream chat failed (${upstream.status})`);
        }

        const reader = upstream.body?.getReader();
        if (!reader) {
          throw new Error("No response body");
        }

        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            const payload = line.slice(6).trim();
            if (payload === "[DONE]") continue;

            try {
              const parsed = JSON.parse(payload) as {
                choices?: Array<{ delta?: { content?: string } }>;
                usage?: typeof usage;
              };
              const delta = parsed.choices?.[0]?.delta?.content ?? "";
              if (delta) {
                fullContent += delta;
                segRaw += delta;
                send("token", { content: delta });
              }
              if (parsed.usage) usage = parsed.usage;
            } catch {
              /* skip malformed chunks */
            }
          }
        }
      }

      const { thinking, answer } = parseThinking(fullContent);
      // Finalize the parts stream: flush trailing text and close running tools.
      commitSeg();
      for (const p of parts) {
        if (p.kind === "tool" && p.status === "running") {
          p.status = "done";
          p.endedAt = 0;
        }
      }

      // Visitor guide telemetry: capture inferred-intent attempts before any
      // fallback so RSI learns from the model's real miss.
      if (auth.user.temporary) {
        try {
          recordVisitorGuideAttempt(workDb, {
            chatId: activeChatId,
            message,
            model: autoRoute?.modelId ?? String(runAgent.config?.model ?? ""),
            provider: autoRoute?.provider ?? runAgent.backend,
            parts,
            assistantText: answer || fullContent,
            latencyMs: Date.now() - visitorTurnStartedAt,
          });
        } catch {
          /* telemetry is best-effort */
        }
      }

      // Weak free models sometimes answer a product question without opening
      // the page they inferred. Keep the visitor UX correct without hiding the
      // miss: the attempt above already recorded it for RSI.
      if (
        signupGuideActive &&
        visitorIntent &&
        !parts.some((p) => p.kind === "tool" && p.name === "open_public_resource")
      ) {
        const resolved = resolvePublicResource(visitorIntent.resourceId);
        if (resolved.ok) {
          send("tool_result", {
            toolCallId: "guide-intent-open",
            name: "open_public_resource",
            result: resolved,
            isError: false,
          });
        }
      }
      if (
        signupGuideActive &&
        visitorIntent &&
        !parts.some((p) => p.kind === "tool" && p.name === "ask_guide_choice")
      ) {
        send("tool_result", {
          toolCallId: "guide-intent-choice",
          name: "ask_guide_choice",
          result: resolveGuideChoice(),
          isError: false,
        });
      }

      const assistantMsgId = createRecord(
        workDb,
        "ChatMessage",
        {
          chat_id: activeChatId,
          role: "assistant",
          content: { content: fullContent, thinking, answer, parts },
        },
        chatKernelContext
      ).id;

      broadcastAgentEvent(
        resolvedAgentId,
        "chat_message",
        {
          chatId: activeChatId,
          messageId: assistantMsgId,
          role: "assistant",
          agentId: resolvedAgentId,
          shared: !scope.owned,
          sharedSession: Boolean(work.session),
        },
        work.tenantId
      );

      send("done", {
        content: fullContent,
        thinking,
        answer,
        usage,
        contextWindow: llm.getStatus().ctxSize,
        messageId: assistantMsgId,
      });
      markChatTurnIdle(workDb, activeChatId);

      if (activeWorkCardId) {
        try {
          completeActiveWorkRunCard({
            db: workDb,
            cardId: activeWorkCardId,
            tenantId: work.tenantId,
            outcome: "success",
          });
        } catch (err) {
          console.error("[active-work] complete run card failed", err);
        }
      }
    } catch (err) {
      const aborted = (err as Error).name === "AbortError";
      if (auth.user.temporary && !aborted) {
        try {
          recordVisitorGuideAttempt(workDb, {
            chatId: activeChatId,
            message,
            model: String(agent.config?.model ?? ""),
            provider: agent.backend,
            parts: [],
            latencyMs: Date.now() - visitorTurnStartedAt,
            error: err instanceof Error ? err.message : String(err),
          });
        } catch {
          /* telemetry is best-effort */
        }
      }
      const keepRunning = shouldKeepInterruptedTurnRunning({
        aborted,
        transportClosed: transport.isClosed(),
      });
      if (!aborted) {
        send("error", {
          error: err instanceof Error ? err.message : String(err),
        });
      } else if (!transport.isClosed()) {
        // Client still connected but the turn was aborted (Stop).
        send("error", {
          error: "Chat turn was cancelled before it finished.",
        });
      }
      if (!keepRunning) {
        markChatTurnIdle(workDb, activeChatId);
      }
      if (activeWorkCardId && !keepRunning) {
        try {
          completeActiveWorkRunCard({
            db: workDb,
            cardId: activeWorkCardId,
            tenantId: work.tenantId,
            outcome: aborted ? "aborted" : "error",
            summary: aborted
              ? undefined
              : err instanceof Error
                ? err.message
                : String(err),
          });
        } catch (completeErr) {
          console.error("[active-work] complete run card failed", completeErr);
        }
      }
    } finally {
      clearInterval(statusHeartbeat);
    }

    // Signal listeners (e.g. the Reflection engine) that a chat turn finished,
    // so they can schedule best-effort post-chat knowledge maintenance. The work
    // tenant + contribute-back intent are carried so a tenant-aware memory
    // engine can route writes to the actor's work DB (and optionally mirror to
    // the owner's engine DB).
    bus?.emit("chat_completed", {
      chatId: activeChatId,
      agentId: agent.id,
      workTenantId,
      engineTenantId,
      contributeMemory: Boolean(contributeTenantId ?? contributeDb),
      owned: scope.owned,
    });

    } finally {
      for (const id of pinnedTenantIds) unpinTenantDb(id);
    }

  }

  setAiChatTurnHandlers({
    prepare: prepareAiChatTurn,
    run: runAiChatTurn,
  });

  router.post("/chat", async (req, res) => {
    if (!req.user?.id || !req.tenantId) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    const auth: import("../services/ai-chat-turn.js").AiChatAuthContext = {
      user: {
        id: req.user.id,
        isAdmin: Boolean(req.user.isAdmin),
        temporary: Boolean(req.user.temporary),
      },
      tenantId: req.tenantId,
      tenantRole: req.tenantRole ?? "editor",
      tenantDb: tdb(req),
    };

    const preparedResult = await prepareAiChatTurn(
      auth,
      (req.body ?? {}) as import("../services/ai-chat-turn.js").AiChatTurnBody
    );
    if (!preparedResult.ok) {
      res.status(preparedResult.status).json(preparedResult.body);
      return;
    }

    // Open SSE before RAG / prompt assembly. Cloudflare proxy-read (~100–125s)
    // kills quiet origins before the first response byte. WS /ws/chat is preferred
    // for Cloud; SSE remains as a thin adapter over the same core turn.
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const abortController = new AbortController();
    const onClientClose = () => {
      if (req.socket && !req.socket.destroyed) return;
      abortController.abort();
    };
    req.on("close", onClientClose);

    const transport: import("../services/ai-chat-turn.js").AiChatTurnTransport = {
      send: (event, data) => {
        if (res.writableEnded || res.destroyed) return;
        res.write("event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n");
        (res as { flush?: () => void }).flush?.();
      },
      sendPing: () => {
        if (res.writableEnded || res.destroyed) return;
        res.write(": ping " + Date.now() + "\n\n");
        (res as { flush?: () => void }).flush?.();
      },
      abortSignal: abortController.signal,
      isClosed: () =>
        res.writableEnded || res.destroyed || Boolean(req.socket?.destroyed),
    };

    try {
      await runAiChatTurn(preparedResult.prepared, transport);
    } finally {
      req.off("close", onClientClose);
      if (!res.writableEnded) res.end();
    }
  });

  router.get("/lora-adapters", async (req, res) => {
    try {
      if (!llm.isReady()) {
        res.json([]);
        return;
      }
      res.json(await llm.proxyLoraAdapters("GET"));
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  router.get("/adapters", (req, res) => {
    const rows = tdb(req).prepare(`SELECT * FROM ai_adapters ORDER BY name ASC`).all();
    res.json({ adapters: rows });
  });

  router.get("/visitor-guide-attempts", async (req, res) => {
    if (req.user?.temporary) {
      res.status(403).json({ error: "Not available in visitor mode" });
      return;
    }
    const outcomeRaw = String(req.query.outcome ?? "").trim();
    const allowed = [
      "guided",
      "partial",
      "missed",
      "wrong_page",
      "failed",
      "no_intent",
      "miss",
    ];
    const outcome = allowed.includes(outcomeRaw)
      ? (outcomeRaw as
          | "guided"
          | "partial"
          | "missed"
          | "wrong_page"
          | "failed"
          | "no_intent"
          | "miss")
      : undefined;
    const limit = Number(req.query.limit ?? 50);
    res.json({
      attempts: listVisitorGuideAttempts(tdb(req), {
        limit: Number.isFinite(limit) ? limit : 50,
        outcome,
      }),
    });
  });

  router.get("/queue", (req, res) => {
    const rows = tdb(req)
      .prepare(
        `SELECT * FROM ai_prompt_queue ORDER BY
         CASE status WHEN 'running' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END,
         priority DESC, created_at ASC LIMIT 100`
      )
      .all();
    res.json({ jobs: rows });
  });

  const workflowApiRow = (workflow: AiWorkflow) => ({
    id: workflow.id,
    agent_id: workflow.agent_id,
    name: workflow.name,
    config_json: JSON.stringify(workflow.config),
    enabled: workflow.enabled,
    created_at: workflow.created_at,
    updated_at: workflow.updated_at,
  });

  router.get("/workflows", (req, res) => {
    const agentId = String(req.query.agentId ?? "intelligence");
    res.json({
      workflows: listWorkflows(tdb(req))
        // Legacy rows may still have NULL agent_id; treat as Intelligence.
        .filter(
          (workflow) => (workflow.agent_id ?? "intelligence") === agentId
        )
        .map(workflowApiRow),
    });
  });

  router.get("/workflows/:id/comments", (req, res) => {
    const rows = tdb(req)
      .prepare(
        `SELECT id, workflow_id, author, body, created_at FROM ai_workflow_comments
         WHERE workflow_id = ? ORDER BY created_at ASC`
      )
      .all(req.params.id);
    res.json({ comments: rows });
  });

  // --- Workflow runs (durable pause/resume for the autonomous runner) ---
  router.get("/workflows/runs", (req, res) => {
    const status = req.query.status as string | undefined;
    const cardId = req.query.cardId as string | undefined;
    const agentId = req.query.agentId as string | undefined;
    const clauses: string[] = ["1=1"];
    const params: unknown[] = [];
    if (status) {
      clauses.push("r.status = ?");
      params.push(status);
    }
    if (cardId) {
      clauses.push("r.card_id = ?");
      params.push(cardId);
    }
    if (agentId) {
      clauses.push("w.agent_id = ?");
      params.push(agentId);
    }
    const rows = tdb(req)
      .prepare(
        `SELECT r.id, r.workflow_id, r.status, r.card_id, r.awaiting_node_id, r.error, r.created_at, r.updated_at
         FROM ai_workflow_runs r
         LEFT JOIN ai_workflows w ON w.id = r.workflow_id
         WHERE ${clauses.join(" AND ")} ORDER BY r.updated_at DESC LIMIT 100`
      )
      .all(...params);
    res.json({ runs: rows });
  });

  router.get("/workflows/runs/:id", (req, res) => {
    const row = tdb(req)
      .prepare(`SELECT * FROM ai_workflow_runs WHERE id = ?`)
      .get(req.params.id);
    if (!row) {
      res.status(404).json({ error: "Run not found" });
      return;
    }
    res.json(row);
  });

  router.get("/schedules", (req, res) => {
    res.json({ schedules: listSchedules(tdb(req)) });
  });

  router.get("/projects", (req, res) => {
    const agentId = String(req.query.agentId ?? "intelligence");
    ensureAgentProject(agentId, tdb(req));
    const projects = tdb(req)
      .prepare(`SELECT * FROM ai_projects WHERE agent_id = ? ORDER BY updated_at DESC`)
      .all(agentId) as Array<{ id: string }>;
    const projectIds = projects.map((p) => p.id);
    // Columns are the shared canonical set; cards are scoped to the agent's projects.
    const columns = tdb(req)
      .prepare(`SELECT * FROM ai_project_columns ORDER BY sort_order ASC`)
      .all();
    const placeholders = projectIds.map(() => "?").join(",") || "''";
    const cards = projectIds.length
      ? tdb(req)
          .prepare(
            `SELECT * FROM ai_project_cards WHERE project_id IN (${placeholders}) ORDER BY sort_order ASC`
          )
          .all(...projectIds)
      : [];
    res.json({ projects, columns, cards });
  });

  router.get("/projects/cards/:id/subtasks", (req, res) => {
    const db = tdb(req);
    reconcileParentProgress(db, req.params.id, req.tenantId);
    const rows = db
      .prepare(
        `SELECT * FROM ai_project_cards WHERE parent_card_id = ? ORDER BY sort_order ASC`
      )
      .all(req.params.id) as Array<{ column_id: string; status: string | null }>;
    const total = rows.length;
    const done = rows.filter(
      (r) => r.column_id === "done" || r.status === "accepted"
    ).length;
    res.json({ subtasks: rows, total, done, open: total - done });
  });

  router.get("/projects/cards/:id/comments", (req, res) => {
    const rows = tdb(req)
      .prepare(
        `SELECT id, card_id, author, body, kind, created_at FROM ai_card_comments
         WHERE card_id = ? ORDER BY created_at ASC`
      )
      .all(req.params.id);
    res.json({ comments: rows });
  });

  router.get("/training/jobs", (req, res) => {
    res.json({ jobs: getAiTrainingManager(tdb(req)).listJobs() });
  });

  router.get("/training/backends", (_req, res) => {
    res.json({ backends: training.listBackends() });
  });

  router.get("/training/config", (req, res) => {
    res.json({
      trainBaseModel: config.ai.trainBaseModel,
      llamaCppDir: config.ai.llamaCppDir,
      adaptersDir: config.ai.adaptersDir,
      backends: training.listBackends(),
      studioPluginId: "godmode-plugin-train",
    });
  });

  router.get("/training/jobs/:id", (req, res) => {
    const job = getAiTrainingManager(tdb(req)).getJob(req.params.id);
    if (!job) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json(job);
  });

  /** Autoresearch ResearchRun reads (mutations go through ResearchRun ObjectType actions). */
  router.get("/research-runs", (req, res) => {
    res.json({ runs: listResearchRuns(tdb(req)) });
  });

  router.get("/research-runs/:id", (req, res) => {
    const run = getResearchRun(tdb(req), req.params.id);
    if (!run) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json(run);
  });

  router.get("/datasets", (req, res) => {
    res.json({ datasets: tdb(req).prepare(`SELECT * FROM ai_datasets ORDER BY updated_at DESC`).all() });
  });

  const VALID_SOURCES: DatasetSource[] = ["chats", "workflows", "queue", "comments"];

  router.get("/datasets/sources", (req, res) => {
    res.json({ sources: datasetBuilderFor(req).listSources() });
  });

  router.get("/datasets/chats", (req, res) => {
    res.json({ chats: datasetBuilderFor(req).listChats() });
  });

  router.get("/datasets/preview", (req, res) => {
    const source = String(req.query.source ?? "") as DatasetSource;
    if (!VALID_SOURCES.includes(source)) {
      res.status(400).json({ error: "Invalid source" });
      return;
    }
    const limit = Number(req.query.limit ?? 50);
    try {
      res.json(datasetBuilderFor(req).previewSource(source, { limit }));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // --- Per-agent calendar (Google-Calendar-like events + derived activity) ---
  const CALENDAR_KINDS = new Set(["event", "task", "appointment"]);

  router.get("/calendar/events", (req, res) => {
    const agentId = String(req.query.agentId ?? "intelligence");
    const from = req.query.from ? String(req.query.from) : undefined;
    const to = req.query.to ? String(req.query.to) : undefined;
    const clauses: string[] = ["agent_id = ?"];
    const params: unknown[] = [agentId];
    if (from) {
      clauses.push("start_at >= ?");
      params.push(from);
    }
    if (to) {
      clauses.push("start_at <= ?");
      params.push(to);
    }
    const events = tdb(req)
      .prepare(
        `SELECT * FROM ai_calendar_events WHERE ${clauses.join(" AND ")} ORDER BY start_at ASC`
      )
      .all(...params);
    res.json({ events });
  });

  // Read-only timeline activity derived from real agent work: workflow runs
  // (joined to their owning agent via ai_workflows) plus optional due cards.
  router.get("/calendar/activity", (req, res) => {
    const agentId = String(req.query.agentId ?? "intelligence");
    const from = req.query.from ? String(req.query.from) : undefined;
    const to = req.query.to ? String(req.query.to) : undefined;

    const runClauses: string[] = ["w.agent_id = ?"];
    const runParams: unknown[] = [agentId];
    if (from) {
      runClauses.push("COALESCE(r.finished_at, r.updated_at, r.created_at) >= ?");
      runParams.push(from);
    }
    if (to) {
      runClauses.push("COALESCE(r.started_at, r.created_at) <= ?");
      runParams.push(to);
    }
    const runs = tdb(req)
      .prepare(
        `SELECT r.id, r.workflow_id, r.status, r.trigger_input, r.awaiting_node_id,
                r.card_id, r.result_json, r.error, r.created_at, r.started_at,
                r.finished_at, r.updated_at, w.name AS workflow_name
         FROM ai_workflow_runs r
         JOIN ai_workflows w ON w.id = r.workflow_id
         WHERE ${runClauses.join(" AND ")}
         ORDER BY COALESCE(r.started_at, r.created_at) ASC LIMIT 500`
      )
      .all(...runParams);

    const cardClauses: string[] = ["assigned_agent_id = ?", "due_at IS NOT NULL"];
    const cardParams: unknown[] = [agentId];
    if (from) {
      cardClauses.push("due_at >= ?");
      cardParams.push(from);
    }
    if (to) {
      cardClauses.push("due_at <= ?");
      cardParams.push(to);
    }
    const cards = tdb(req)
      .prepare(
        `SELECT * FROM ai_project_cards WHERE ${cardClauses.join(" AND ")} ORDER BY due_at ASC LIMIT 500`
      )
      .all(...cardParams);

    res.json({ runs, cards });
  });

  return router;
}
