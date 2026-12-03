import type {
  ActionDef,
  ObjectTypeDef,
  RecordData,
  RecordRow,
} from "@godmode/kernel";
import { v4 as uuidv4 } from "uuid";
import type { AppDatabase } from "../../db.js";
import { getCloudDb } from "../../core-db.js";
import {
  resolveToolConfirmation,
  type AgentMessage,
  type AgentSampling,
} from "../../services/ai-agent.js";
import {
  AiDatasetBuilder,
  type DatasetExample,
  type DatasetSource,
} from "../../services/ai-dataset-builder.js";
import type { AiQueueWorker, EnqueueInput } from "../../services/ai-queue-worker.js";
import { AUTONOMOUS_RUNNER_ID } from "../../services/ai-queue-worker.js";
import {
  getAiTrainingManager,
  type AiTrainingManager,
  type TrainingJobConfig,
} from "../../services/ai-training-manager.js";
import {
  createResearchRun,
  getResearchRun,
  listResearchRuns,
  updateResearchRunStatus,
  type ResearchRunRow,
} from "../../services/ai-research-runs.js";
import {
  listModelCatalog,
  selectIntelligenceModel,
} from "../../services/model-catalog.js";
import { ensureGodModeInferenceIntroGrant } from "../../services/trial-inference.js";
import { runRemoteInference } from "../../services/inference-service.js";
import type { LlmManager } from "../../services/llm-manager.js";
import {
  createAdapter,
  deleteAdapter,
  getAdapter,
  listAdapters,
  updateAdapter,
  type AiAdapter,
} from "../../services/ai-adapters.js";
import {
  createSecret,
  deleteSecretInAccountScope,
  getSecretRowInAccountScope,
  listSecrets,
  parseVaultOwnerKind,
  resolveVaultOwnerInput,
  type VaultOwner,
  type VaultOwnerKind,
} from "../../services/agents/agents-db.js";
import {
  beginGithubIntegrationConnect,
  clearGithubProjectsToken,
  GITHUB_PROJECTS_SECRET_ID,
  GITHUB_PROJECTS_SECRET_NAME,
  githubProjectsStatus,
  migrateGithubConnectToUserVault,
} from "../../services/github-integration.js";
import { getUserDb } from "../../user-registry.js";
import {
  createAgentApiKeyAccount,
  getAgentAccount,
  listAgentAccounts,
  revokeAgentAccount,
  type AgentAccount,
} from "../../services/agents/agent-accounts.js";
import {
  countCapabilityIndex,
  rebuildAllAgentCapabilityIndexes,
} from "../../services/capability-index.js";
import type { EmbeddingManager } from "../../services/embeddings/embedding-manager.js";
import type { MemoryMaintenanceService } from "../../services/memory-maintenance.js";
import {
  assemblePrompt,
  loadPromptFlowConfig,
  savePromptFlowConfig,
  type PromptFlowConfig,
} from "../../services/prompt-assembler.js";
import { getAgent } from "../../services/agents/agents-db.js";
import { ensureChatUniverseFile } from "../../services/sqlite-universe-registry.js";
import {
  CURSOR_API_KEY_SECRET_ID,
  getCursorAuthStatus,
  removeCursorApiKey,
  upsertCursorApiKey,
} from "../../services/cursor-subscription.js";
import {
  getOpenAiAuthStatus,
  isOpenAiVaultSecretId,
  isOpenAiVaultSecretName,
  OPENAI_API_KEY_SECRET_ID,
  removeOpenAiApiKey,
  upsertOpenAiApiKey,
} from "../../services/openai-platform.js";
import {
  ANTHROPIC_API_KEY_SECRET_ID,
  getAnthropicAuthStatus,
  isAnthropicVaultSecretId,
  isAnthropicVaultSecretName,
  removeAnthropicApiKey,
  upsertAnthropicApiKey,
} from "../../services/anthropic-platform.js";
import {
  getOpenRouterAuthStatus,
  isOpenRouterPlatformReady,
  isOpenRouterVaultSecretId,
  isOpenRouterVaultSecretName,
  OPENROUTER_API_KEY_SECRET_ID,
  removeOpenRouterApiKey,
  upsertOpenRouterApiKey,
} from "../../services/openrouter-platform.js";
import {
  getGroqAuthStatus,
  isGroqPlatformReady,
  isGroqVaultSecretId,
  isGroqVaultSecretName,
  GROQ_API_KEY_SECRET_ID,
  removeGroqApiKey,
  upsertGroqApiKey,
} from "../../services/groq-platform.js";
import {
  getTogetherAuthStatus,
  isTogetherPlatformReady,
  isTogetherVaultSecretId,
  isTogetherVaultSecretName,
  TOGETHER_API_KEY_SECRET_ID,
  removeTogetherApiKey,
  upsertTogetherApiKey,
} from "../../services/together-platform.js";
import {
  getFireworksAuthStatus,
  isFireworksPlatformReady,
  isFireworksVaultSecretId,
  isFireworksVaultSecretName,
  FIREWORKS_API_KEY_SECRET_ID,
  removeFireworksApiKey,
  upsertFireworksApiKey,
} from "../../services/fireworks-platform.js";
import {
  getDeepSeekAuthStatus,
  isDeepSeekPlatformReady,
  isDeepSeekVaultSecretId,
  isDeepSeekVaultSecretName,
  DEEPSEEK_API_KEY_SECRET_ID,
  removeDeepSeekApiKey,
  upsertDeepSeekApiKey,
} from "../../services/deepseek-platform.js";
import {
  getDashScopeAuthStatus,
  isDashScopePlatformReady,
  isDashScopeVaultSecretId,
  isDashScopeVaultSecretName,
  DASHSCOPE_API_KEY_SECRET_ID,
  removeDashScopeApiKey,
  upsertDashScopeApiKey,
} from "../../services/dashscope-platform.js";
import { resolveGodModeInferenceSupplyKey } from "../../services/godmode-inference-supply.js";
import {
  getGoogleAiAuthStatus,
  isGoogleAiPlatformReady,
  isGoogleAiVaultSecretId,
  isGoogleAiVaultSecretName,
  GOOGLE_AI_API_KEY_SECRET_ID,
  removeGoogleAiApiKey,
  upsertGoogleAiApiKey,
} from "../../services/google-ai-platform.js";
import {
  getXaiAuthStatus,
  isXaiPlatformReady,
  isXaiVaultSecretId,
  isXaiVaultSecretName,
  XAI_API_KEY_SECRET_ID,
  removeXaiApiKey,
  upsertXaiApiKey,
} from "../../services/xai-platform.js";
import {
  getZaiAuthStatus,
  isZaiPlatformReady,
  isZaiVaultSecretId,
  isZaiVaultSecretName,
  ZAI_API_KEY_SECRET_ID,
  removeZaiApiKey,
  upsertZaiApiKey,
} from "../../services/zai-platform.js";
import {
  getMinimaxAuthStatus,
  isMinimaxPlatformReady,
  isMinimaxVaultSecretId,
  isMinimaxVaultSecretName,
  MINIMAX_API_KEY_SECRET_ID,
  removeMinimaxApiKey,
  upsertMinimaxApiKey,
} from "../../services/minimax-platform.js";
import {
  getCustomOpenAiAuthStatus,
  isCustomOpenAiPlatformReady,
  isCustomOpenAiVaultSecretId,
  isCustomOpenAiVaultSecretName,
  CUSTOM_OPENAI_API_KEY_SECRET_ID,
  removeCustomOpenAiCredential,
  upsertCustomOpenAiCredential,
} from "../../services/custom-openai-platform.js";
import {
  getZaiCodingAuthStatus,
  isZaiCodingPlatformReady,
  isZaiCodingVaultSecretId,
  isZaiCodingVaultSecretName,
  ZAI_CODING_API_KEY_SECRET_ID,
  removeZaiCodingApiKey,
  upsertZaiCodingApiKey,
} from "../../services/zai-coding-platform.js";
import {
  getOpencodeGoAuthStatus,
  isOpencodeGoPlatformReady,
  isOpencodeGoVaultSecretId,
  isOpencodeGoVaultSecretName,
  OPENCODE_GO_API_KEY_SECRET_ID,
  removeOpencodeGoApiKey,
  upsertOpencodeGoApiKey,
} from "../../services/opencode-go-platform.js";
import {
  getOpencodeConsoleAuthStatus,
  isOpencodeConsolePlatformReady,
  isOpencodeConsoleVaultSecretId,
  isOpencodeConsoleVaultSecretName,
  OPENCODE_CONSOLE_API_KEY_SECRET_ID,
  removeOpencodeConsoleApiKey,
  upsertOpencodeConsoleApiKey,
} from "../../services/opencode-console-platform.js";
import {
  getDigitalOceanInferenceAuthStatus,
  isDigitalOceanInferencePlatformReady,
  isDigitalOceanInferenceVaultSecretId,
  isDigitalOceanInferenceVaultSecretName,
  DIGITALOCEAN_INFERENCE_API_KEY_SECRET_ID,
  removeDigitalOceanInferenceApiKey,
  upsertDigitalOceanInferenceApiKey,
} from "../../services/digitalocean-inference-platform.js";
import {
  getSnowflakeCortexAuthStatus,
  isSnowflakeCortexPlatformReady,
  isSnowflakeCortexVaultSecretId,
  isSnowflakeCortexVaultSecretName,
  SNOWFLAKE_CORTEX_API_KEY_SECRET_ID,
  removeSnowflakeCortexCredential,
  upsertSnowflakeCortexCredential,
} from "../../services/snowflake-cortex-platform.js";
import {
  getMinimaxTokenAuthStatus,
  isMinimaxTokenPlatformReady,
  MINIMAX_TOKEN_API_KEY_SECRET_ID,
  removeMinimaxTokenApiKey,
  upsertMinimaxTokenApiKey,
} from "../../services/minimax-token-platform.js";
import {
  getKimiCodeAuthStatus,
  isKimiCodePlatformReady,
  KIMI_CODE_API_KEY_SECRET_ID,
  removeKimiCodeApiKey,
  upsertKimiCodeApiKey,
} from "../../services/kimi-code-platform.js";
import {
  getPoeAuthStatus,
  isPoePlatformReady,
  POE_API_KEY_SECRET_ID,
  removePoeApiKey,
  upsertPoeApiKey,
} from "../../services/poe-platform.js";
import {
  getOpencodeZenAuthStatus,
  isOpencodeZenPlatformReady,
  OPENCODE_ZEN_API_KEY_SECRET_ID,
  removeOpencodeZenApiKey,
  upsertOpencodeZenApiKey,
} from "../../services/opencode-zen-platform.js";
import type {
  OperationContext,
  RecordAdapter,
  RecordQuery,
} from "../adapter-registry.js";

type IntegrationKind = "calendar" | "email";

export interface RuntimeAdapterServices {
  llm: Pick<
    LlmManager,
    | "getStatus"
    | "getSamplingParams"
    | "scanModels"
    | "start"
    | "stop"
    | "restart"
    | "isReady"
    | "getServerBaseUrl"
    | "getEnabledAdapterPaths"
    | "getSettings"
    | "updateSettings"
  >;
  queue: Pick<AiQueueWorker, "enqueue" | "hasPendingOrRunningWorkflow">;
  training: Pick<AiTrainingManager, "listJobs" | "getJob" | "startJob" | "cancelJob">;
  embeddings: Pick<
    EmbeddingManager,
    | "getStatus"
    | "start"
    | "stop"
    | "setEnabled"
    | "getEmbeddingClient"
  >;
  memoryMaintenance: Pick<
    MemoryMaintenanceService,
    "enqueueDistill" | "enqueueWikiSynthesize"
  >;
  /** Must enqueue through the configured provider connector/scheduler. */
  syncIntegration(input: {
    db: AppDatabase;
    kind: IntegrationKind;
    context: OperationContext;
  }): Promise<unknown>;
  /**
   * Promote an owned chat through the same share/access service used by the
   * protocol route.
   */
  shareChat(input: {
    db: AppDatabase;
    chatId: string;
    agentId: string;
    context: OperationContext;
  }): Promise<unknown> | unknown;
}

let services: RuntimeAdapterServices | undefined;

export const REQUIRED_RUNTIME_ADAPTER_SERVICE_KEYS = [
  "llm",
  "queue",
  "training",
  "embeddings",
  "memoryMaintenance",
  "syncIntegration",
  "shareChat",
] as const satisfies ReadonlyArray<keyof RuntimeAdapterServices>;

/** Wire the already-running Bridge singletons; do not construct parallel managers. */
export function configureRuntimeAdapterServices(next: RuntimeAdapterServices): void {
  for (const key of REQUIRED_RUNTIME_ADAPTER_SERVICE_KEYS) {
    if (!next[key]) {
      throw new Error(`Runtime adapter service "${key}" is required`);
    }
  }
  services = next;
}

/** Test/shutdown helper. */
export function clearRuntimeAdapterServices(): void {
  services = undefined;
}

export function assertRuntimeAdapterServicesConfigured(): RuntimeAdapterServices {
  if (!services) {
    throw new Error("Runtime ObjectType services are not configured");
  }
  for (const key of REQUIRED_RUNTIME_ADAPTER_SERVICE_KEYS) {
    if (!services[key]) {
      throw new Error(`Runtime adapter service "${key}" is required`);
    }
  }
  return services;
}

function runtime(): RuntimeAdapterServices {
  return assertRuntimeAdapterServicesConfigured();
}

/** Reuse the boot-injected LLM singleton for non-runtime domain adapters. */
export function runConfiguredRemoteInference(input: {
  core: AppDatabase;
  endpointId: string;
  buyerUserId: string;
  buyerTenantId: string;
  messages: AgentMessage[];
  sampling?: Partial<AgentSampling>;
  priority?: number;
  signal?: AbortSignal;
}): Promise<string> {
  const active = runtime();
  return runRemoteInference(input.core, active.llm as LlmManager, {
    endpointId: input.endpointId,
    buyerUserId: input.buyerUserId,
    buyerTenantId: input.buyerTenantId,
    messages: input.messages,
    sampling: {
      ...active.llm.getSamplingParams(),
      ...(input.sampling ?? {}),
    } as AgentSampling,
    priority: input.priority,
  });
}

function httpError(status: number, message: string): Error {
  return Object.assign(new Error(message), { status });
}

function requiredText(data: RecordData, name: string): string {
  const value = data[name];
  if (typeof value !== "string" || !value.trim()) {
    throw httpError(400, `${name} required`);
  }
  return value.trim();
}

function requiredUser(ctx: OperationContext): string {
  if (!ctx.userId) throw httpError(401, "Authenticated user required");
  return ctx.userId;
}

function ownerOnly(ctx: OperationContext): void {
  requiredUser(ctx);
  if (ctx.role !== "owner") throw httpError(403, "Owner role required");
}

function runtimeOperator(ctx: OperationContext): void {
  requiredUser(ctx);
  if (ctx.role !== "owner" && ctx.role !== "intelligence") {
    throw httpError(403, "Runtime operator role required");
  }
}

function isSharedHostDeployment(): boolean {
  return (process.env.DEPLOYMENT_MODE ?? "local").toLowerCase() === "hub";
}

/**
 * Hub/SaaS share one host machine. Only platform admins may mutate shared host
 * process controls (embeddings, local LLM, training). Local keeps tenant-owner
 * (or optional operator) control. Capability index rebuild is tenant-scoped and
 * uses runtimeOperator instead.
 */
function requireSharedHostProcessMutate(
  ctx: OperationContext,
  resourceLabel: string,
  opts?: { localRoles?: Array<NonNullable<OperationContext["role"]>> }
): void {
  requiredUser(ctx);
  if (isSharedHostDeployment()) {
    if (!ctx.isAdmin) {
      throw httpError(
        403,
        `Platform administrator required to control ${resourceLabel}`
      );
    }
    return;
  }
  const localRoles = opts?.localRoles ?? ["owner"];
  if (!ctx.role || !localRoles.includes(ctx.role)) {
    throw httpError(
      403,
      localRoles.length === 1 && localRoles[0] === "owner"
        ? "Owner role required"
        : "Runtime operator role required"
    );
  }
}

/**
 * Hub/SaaS share one host embedder. Only platform admins may start/stop/enable it.
 * Local (non-hub) keeps tenant-owner control of the machine-local process.
 */
function requireEmbeddingRuntimeMutate(ctx: OperationContext): void {
  requireSharedHostProcessMutate(ctx, "the shared embedding engine");
}

const HOST_LLM_PROCESS_SETTING_KEYS = [
  "activeModelPath",
  "ctxSize",
  "gpuLayers",
  "flashAttn",
  "batchSize",
  "ubatchSize",
  "extraArgs",
  "autoStart",
  "port",
  "threads",
  "parallel",
  "jinja",
] as const;

function assertHubHostLlmProcessSettingsAllowed(
  ctx: OperationContext,
  patch: RecordData
): void {
  if (!isSharedHostDeployment() || ctx.isAdmin) return;
  const touched = HOST_LLM_PROCESS_SETTING_KEYS.filter(
    (key) => key in patch && patch[key] !== undefined
  );
  if (touched.length > 0) {
    throw httpError(
      403,
      "Platform administrator required to change host LLM process settings"
    );
  }
}

function record(def: ObjectTypeDef, id: string, data: RecordData): RecordRow {
  return { id, objectType: def.name, data: { id, ...data } };
}

function parseJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function page<T>(rows: T[], query: RecordQuery): { rows: T[]; total: number } {
  const offset = Math.max(Number(query.offset) || 0, 0);
  const limit = Math.min(Math.max(Number(query.limit) || 100, 1), 500);
  return { rows: rows.slice(offset, offset + limit), total: rows.length };
}

function chatRow(
  db: AppDatabase,
  id: string,
  userId: string
): Record<string, unknown> | undefined {
  return db
    .prepare(
      `SELECT id, title, user_id, agent_id, turn_state_json, created_at, updated_at
       FROM ai_chats
       WHERE id = ? AND (user_id IS NULL OR user_id = ?)`
    )
    .get(id, userId) as Record<string, unknown> | undefined;
}

function requireChat(db: AppDatabase, id: string, ctx: OperationContext) {
  const row = chatRow(db, id, requiredUser(ctx));
  if (!row) throw httpError(404, "Chat session not found");
  return row;
}

export const CHAT_SESSION_ACTIONS: ActionDef[] = [
  {
    name: "share",
    label: "Share session",
    description: "Promote an owned chat through the configured sharing service.",
    target: "record",
    effect: "external",
    execution: "async",
    cancellable: false,
    roles: ["editor", "owner"],
    confirmation: { required: true, ttlSeconds: 300 },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        agent_id: { type: "string", minLength: 1 },
      },
    },
    idempotency: { required: true, ttlSeconds: 300 },
  },
  {
    name: "confirm_tool",
    label: "Confirm tool",
    description: "Resolve a pending tool confirmation for this authenticated chat actor.",
    target: "record",
    effect: "write",
    execution: "sync",
    roles: ["editor", "owner"],
    confirmation: { required: false },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["tool_call_id", "approved"],
      properties: {
        tool_call_id: { type: "string", minLength: 1 },
        approved: { type: "boolean" },
      },
    },
  },
  {
    name: "truncate",
    label: "Truncate history",
    description: "Delete chat messages after the selected anchor message.",
    target: "record",
    effect: "destructive",
    execution: "sync",
    roles: ["editor", "owner"],
    confirmation: { required: true, ttlSeconds: 300 },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["after_message_id"],
      properties: {
        after_message_id: { type: "string", minLength: 1 },
      },
    },
  },
  {
    name: "distill",
    label: "Distill memory",
    description: "Enqueue episodic memory distillation for this chat.",
    target: "record",
    effect: "external",
    execution: "sync",
    roles: ["owner", "intelligence"],
    confirmation: { required: true, ttlSeconds: 300 },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        agent_id: { type: "string", minLength: 1 },
        force: { type: "boolean" },
      },
    },
    idempotency: { required: true, ttlSeconds: 300 },
  },
];

export const chatSessionRuntimeAdapter: RecordAdapter = {
  id: "chat_session_runtime",
  policy: {
    authorize(_operation, _def, ctx) {
      requiredUser(ctx);
    },
  },
  list(db, def, query, ctx) {
    const userId = requiredUser(ctx);
    const rows = db
      .prepare(
      `SELECT id, title, user_id, agent_id, turn_state_json, created_at, updated_at
       FROM ai_chats
       WHERE user_id IS NULL OR user_id = ?
       ORDER BY updated_at DESC`
      )
      .all(userId) as Array<Record<string, unknown>>;
    const result = page(rows, query);
    return {
      objectType: def.name,
      records: result.rows.map((row) =>
        record(def, String(row.id), {
          title: row.title,
          agent_id: row.agent_id ?? "intelligence",
          turn_state: parseJson(row.turn_state_json),
          created_at: row.created_at,
          updated_at: row.updated_at,
        })
      ),
      total: result.total,
    };
  },
  get(db, def, id, ctx) {
    const row = chatRow(db, id, requiredUser(ctx));
    return row
      ? record(def, id, {
          title: row.title,
          agent_id: (row as { agent_id?: string }).agent_id ?? "intelligence",
          turn_state: parseJson(row.turn_state_json),
          created_at: row.created_at,
          updated_at: row.updated_at,
        })
      : null;
  },
  create(db, def, data, ctx) {
    const id = uuidv4();
    const title =
      typeof data.title === "string" && data.title.trim()
        ? data.title.trim().slice(0, 120)
        : "New chat";
    db.prepare(
      `INSERT INTO ai_chats (id, title, user_id, agent_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))`
    ).run(
      id,
      title,
      requiredUser(ctx),
      typeof data.agent_id === "string" && data.agent_id.trim()
        ? data.agent_id.trim()
        : ctx.agentId ?? "intelligence"
    );
    const row = db
      .prepare(
        `SELECT created_at, updated_at, agent_id FROM ai_chats WHERE id = ?`
      )
      .get(id) as { created_at: string; updated_at: string; agent_id: string | null };
    const agentId = row.agent_id ?? "intelligence";
    // SQLite-universe Phase 3: dual-write chat file + parent agent child link.
    ensureChatUniverseFile({
      chatId: id,
      ownerAgentId: agentId,
      label: title,
    });
    return record(def, id, {
      title,
      agent_id: agentId,
      created_at: row.created_at,
      updated_at: row.updated_at,
    });
  },
  delete(db, _def, id, ctx) {
    requireChat(db, id, ctx);
    db.transaction(() => {
      db.prepare(`DELETE FROM ai_messages WHERE chat_id = ?`).run(id);
      const result = db
        .prepare(
          `DELETE FROM ai_chats
           WHERE id = ? AND (user_id IS NULL OR user_id = ?)`
        )
        .run(id, requiredUser(ctx));
      if (!result.changes) throw httpError(404, "Chat session not found");
    })();
  },
  actions: {
    async share(db, _def, id, input, ctx) {
      requireChat(db, id, ctx);
      const shareChat = runtime().shareChat;
      return shareChat({
        db,
        chatId: id,
        agentId:
          typeof input.agent_id === "string" && input.agent_id.trim()
            ? input.agent_id.trim()
            : ctx.agentId ?? "intelligence",
        context: ctx,
      });
    },
    confirm_tool(db, _def, id, input, ctx) {
      requireChat(db, id, ctx);
      return {
        ok: resolveToolConfirmation(
          requiredText(input, "tool_call_id"),
          input.approved === true
        ),
      };
    },
    truncate(db, _def, id, input, ctx) {
      requireChat(db, id, ctx);
      const anchorId = requiredText(input, "after_message_id");
      const anchor = db
        .prepare(
          `SELECT created_at FROM ai_messages WHERE id = ? AND chat_id = ?`
        )
        .get(anchorId, id) as { created_at: string } | undefined;
      if (!anchor) throw httpError(404, "Message not found");
      const deleted = db
        .prepare(`DELETE FROM ai_messages WHERE chat_id = ? AND created_at > ?`)
        .run(id, anchor.created_at).changes;
      return { ok: true, deleted };
    },
    distill(db, _def, id, input, ctx) {
      requireChat(db, id, ctx);
      const maintenance = runtime().memoryMaintenance;
      return {
        ok: true,
        jobId: maintenance.enqueueDistill({
          chatId: id,
          agentId:
            typeof input.agent_id === "string"
              ? input.agent_id
              : ctx.agentId ?? "intelligence",
          tenantId: ctx.tenantId,
          force: input.force === true,
        }),
      };
    },
  },
};

export const chatMessageRuntimeAdapter: RecordAdapter = {
  id: "chat_message_runtime",
  policy: {
    authorize(_operation, _def, ctx) {
      requiredUser(ctx);
    },
  },
  list(db, def, query, ctx) {
    const userId = requiredUser(ctx);
    const chatId =
      typeof query.filters?.chat_id === "string"
        ? query.filters.chat_id
        : query.parentId;
    const rows = db
      .prepare(
        `SELECT m.id, m.chat_id, m.role, m.content_json, m.created_at
         FROM ai_messages m
         JOIN ai_chats c ON c.id = m.chat_id
         WHERE (c.user_id IS NULL OR c.user_id = ?)
           AND (? IS NULL OR m.chat_id = ?)
         ORDER BY m.created_at ASC`
      )
      .all(userId, chatId ?? null, chatId ?? null) as Array<Record<string, unknown>>;
    const result = page(rows, query);
    return {
      objectType: def.name,
      records: result.rows.map((row) =>
        record(def, String(row.id), {
          chat_id: row.chat_id,
          role: row.role,
          content: parseJson(row.content_json),
          created_at: row.created_at,
        })
      ),
      total: result.total,
    };
  },
  get(db, def, id, ctx) {
    const row = db
      .prepare(
        `SELECT m.id, m.chat_id, m.role, m.content_json, m.created_at
         FROM ai_messages m
         JOIN ai_chats c ON c.id = m.chat_id
         WHERE m.id = ? AND (c.user_id IS NULL OR c.user_id = ?)`
      )
      .get(id, requiredUser(ctx)) as Record<string, unknown> | undefined;
    return row
      ? record(def, id, {
          chat_id: row.chat_id,
          role: row.role,
          content: parseJson(row.content_json),
          created_at: row.created_at,
        })
      : null;
  },
  create(db, def, data, ctx) {
    const chatId = requiredText(data, "chat_id");
    requireChat(db, chatId, ctx);
    const role = requiredText(data, "role");
    if (role !== "user" && role !== "assistant") {
      throw httpError(400, "Chat message role must be user or assistant");
    }
    const id = uuidv4();
    db.transaction(() => {
      db.prepare(
        `INSERT INTO ai_messages (id, chat_id, role, content_json, user_id)
         VALUES (?, ?, ?, ?, ?)`
      ).run(
        id,
        chatId,
        role,
        JSON.stringify(data.content ?? {}),
        role === "user" ? requiredUser(ctx) : null
      );
      db.prepare(
        `UPDATE ai_chats SET updated_at=datetime('now') WHERE id=?`
      ).run(chatId);
    })();
    return chatMessageRuntimeAdapter.get!(db, def, id, ctx)!;
  },
  delete(db, _def, id, ctx) {
    const result = db
      .prepare(
        `DELETE FROM ai_messages
         WHERE id = ? AND chat_id IN (
           SELECT id FROM ai_chats WHERE user_id IS NULL OR user_id = ?
         )`
      )
      .run(id, requiredUser(ctx));
    if (!result.changes) throw httpError(404, "Chat message not found");
  },
};

function modelAdapterRecord(def: ObjectTypeDef, row: AiAdapter): RecordRow {
  return record(def, row.id, {
    name: row.name,
    path: row.path,
    description: row.description,
    domain: row.domain,
    enabled: Boolean(row.enabled),
    default_scale: row.default_scale,
    created_at: row.created_at,
    updated_at: row.updated_at,
  });
}

export const modelAdapterRuntimeAdapter: RecordAdapter = {
  id: "model_adapter_runtime",
  list(db, def, query) {
    const result = page(listAdapters(db), query);
    return {
      objectType: def.name,
      records: result.rows.map((row) => modelAdapterRecord(def, row)),
      total: result.total,
    };
  },
  get(db, def, id) {
    const row = getAdapter(db, id);
    return row ? modelAdapterRecord(def, row) : null;
  },
  create(db, def, data, ctx) {
    ownerOnly(ctx);
    return modelAdapterRecord(
      def,
      createAdapter(db, {
        name: requiredText(data, "name"),
        path: requiredText(data, "path"),
        description:
          data.description == null ? null : String(data.description),
        domain: data.domain == null ? null : String(data.domain),
        enabled: data.enabled === undefined ? undefined : Boolean(data.enabled),
        defaultScale:
          typeof data.default_scale === "number" ? data.default_scale : undefined,
      })
    );
  },
  update(db, def, id, data, ctx) {
    ownerOnly(ctx);
    const row = updateAdapter(db, id, {
      name: typeof data.name === "string" ? data.name : undefined,
      description:
        data.description === undefined ? undefined : (data.description as string | null),
      domain: data.domain === undefined ? undefined : (data.domain as string | null),
      enabled: data.enabled === undefined ? undefined : Boolean(data.enabled),
      defaultScale:
        typeof data.default_scale === "number" ? data.default_scale : undefined,
    });
    if (!row) throw httpError(404, "Model adapter not found");
    return modelAdapterRecord(def, row);
  },
  delete(db, _def, id, ctx) {
    ownerOnly(ctx);
    if (!deleteAdapter(db, id)) throw httpError(404, "Model adapter not found");
  },
};

export const EMBEDDING_RUNTIME_ACTIONS: ActionDef[] = [
  ...(["start", "stop"] as const).map(
    (name): ActionDef => ({
      name,
      label: `${name === "start" ? "Start" : "Stop"} embeddings`,
      target: "record",
      effect: name === "stop" ? "destructive" : "external",
      execution: "async",
      cancellable: false,
      roles: ["owner"],
      confirmation: { required: true, ttlSeconds: 300 },
      inputSchema: { type: "object", additionalProperties: false, properties: {} },
    })
  ),
  {
    name: "set_enabled",
    label: "Set embedding engine enabled",
    target: "record",
    effect: "external",
    execution: "async",
    cancellable: false,
    roles: ["owner"],
    confirmation: { required: true, ttlSeconds: 300 },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["enabled"],
      properties: { enabled: { type: "boolean" } },
    },
  },
];

function embeddingStatus(def: ObjectTypeDef): RecordRow {
  const embeddings = runtime().embeddings;
  const status = embeddings.getStatus();
  return record(def, "runtime", {
    enabled: status.enabled,
    enabled_override: status.enabledOverride,
    state: status.embedder.state,
    health_ok: status.embedder.healthOk,
    pid: status.embedder.pid,
    port: status.embedder.port,
    error: status.embedder.error,
  });
}

export const embeddingRuntimeAdapter: RecordAdapter = {
  id: "embedding_runtime",
  list(_db, def, query) {
    const result = page([embeddingStatus(def)], query);
    return { objectType: def.name, records: result.rows, total: result.total };
  },
  get(_db, def, id) {
    return id === "runtime" ? embeddingStatus(def) : null;
  },
  actions: {
    start(_db, _def, _id, _input, ctx) {
      requireEmbeddingRuntimeMutate(ctx);
      const embeddings = runtime().embeddings;
      return embeddings.start();
    },
    stop(_db, _def, _id, _input, ctx) {
      requireEmbeddingRuntimeMutate(ctx);
      const embeddings = runtime().embeddings;
      return embeddings.stop();
    },
    set_enabled(_db, _def, _id, input, ctx) {
      requireEmbeddingRuntimeMutate(ctx);
      const embeddings = runtime().embeddings;
      return embeddings.setEnabled(input.enabled === true);
    },
  },
};

export const CAPABILITY_INDEX_ACTIONS: ActionDef[] = [
  {
    name: "rebuild",
    label: "Rebuild capability index",
    target: "record",
    effect: "external",
    execution: "async",
    cancellable: true,
    roles: ["owner", "intelligence"],
    // Tenant-scoped FTS/embeddings refresh; no confirmation so agents are not
    // stalled after plugin install (#646). Embedder process controls stay admin-gated.
    confirmation: { required: false },
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
  },
];

function capabilityIndexRecord(
  db: AppDatabase,
  def: ObjectTypeDef
): RecordRow {
  return record(def, "default", { index_rows: countCapabilityIndex(db) });
}

export const capabilityIndexRuntimeAdapter: RecordAdapter = {
  id: "capability_index_runtime",
  list(db, def, query) {
    const result = page([capabilityIndexRecord(db, def)], query);
    return { objectType: def.name, records: result.rows, total: result.total };
  },
  get(db, def, id) {
    return id === "default" ? capabilityIndexRecord(db, def) : null;
  },
  actions: {
    async rebuild(db, _def, _id, _input, ctx) {
      // Tenant DB index only. Platform admin or tenant runtime operator (owner /
      // intelligence). Do not use requireSharedHostProcessMutate (#646).
      requiredUser(ctx);
      if (!ctx.isAdmin) {
        runtimeOperator(ctx);
      }
      const embeddings = runtime().embeddings;
      const count = await rebuildAllAgentCapabilityIndexes(
        db,
        embeddings?.getEmbeddingClient()
      );
      return { ok: true, count, indexRows: countCapabilityIndex(db) };
    },
  },
};

const SETTINGS_FIELD_MAP = {
  active_model_path: "activeModelPath",
  ctx_size: "ctxSize",
  gpu_layers: "gpuLayers",
  flash_attn: "flashAttn",
  batch_size: "batchSize",
  ubatch_size: "ubatchSize",
  extra_args: "extraArgs",
  auto_start: "autoStart",
  top_p: "topP",
  top_k: "topK",
  min_p: "minP",
  repeat_penalty: "repeatPenalty",
  presence_penalty: "presencePenalty",
  frequency_penalty: "frequencyPenalty",
  max_tokens: "maxTokens",
  system_prompt: "systemPrompt",
  enable_thinking: "enableThinking",
  thinking_efficiency: "thinkingEfficiency",
  native_tools: "nativeTools",
  memory_mode: "memoryMode",
} as const;

function projectSettings(settings: Record<string, unknown>): RecordData {
  const projected = { ...settings } as Record<string, unknown>;
  for (const [external, internal] of Object.entries(SETTINGS_FIELD_MAP)) {
    projected[external] = settings[internal];
    delete projected[internal];
  }
  return projected;
}

function internalSettings(data: RecordData): RecordData {
  const projected = { ...data };
  for (const [external, internal] of Object.entries(SETTINGS_FIELD_MAP)) {
    if (external in data) projected[internal] = data[external];
    delete projected[external];
  }
  return projected;
}

function settingsRecord(
  db: AppDatabase,
  def: ObjectTypeDef,
  settings = runtime().llm.getSettings(db)
): RecordRow {
  return record(
    def,
    "default",
    projectSettings(settings as unknown as Record<string, unknown>)
  );
}

export const intelligenceSettingsRuntimeAdapter: RecordAdapter = {
  id: "intelligence_settings_runtime",
  list(db, def, query) {
    const result = page([settingsRecord(db, def)], query);
    return { objectType: def.name, records: result.rows, total: result.total };
  },
  get(db, def, id) {
    return id === "default" ? settingsRecord(db, def) : null;
  },
  update(db, def, id, data, ctx) {
    ownerOnly(ctx);
    if (id !== "default") throw httpError(404, "Intelligence settings not found");
    const patch = internalSettings(data);
    assertHubHostLlmProcessSettingsAllowed(ctx, patch);
    return settingsRecord(
      db,
      def,
      runtime().llm.updateSettings(patch, db)
    );
  },
};

function promptFlowRecord(
  db: AppDatabase,
  def: ObjectTypeDef,
  agentId: string,
  flowConfig = loadPromptFlowConfig(db)
): RecordRow {
  const settings = runtime().llm.getSettings(db);
  const agent = getAgent(db, agentId);
  const assembled = assemblePrompt(db, {
    basePrompt: agent?.systemPrompt ?? settings.systemPrompt,
    flowConfig,
    enableThinking: agent?.thinking.enableThinking ?? settings.enableThinking,
    thinkingEfficiency:
      agent?.thinking.thinkingEfficiency ?? settings.thinkingEfficiency,
    nativeTools: agent?.thinking.nativeTools ?? settings.nativeTools,
    agentId,
  });
  return record(def, "default", {
    agent_id: agentId,
    config: flowConfig,
    assembled,
  });
}

export const promptFlowRuntimeAdapter: RecordAdapter = {
  id: "prompt_flow_runtime",
  list(db, def, query, ctx) {
    const result = page(
      [promptFlowRecord(db, def, ctx.agentId ?? "intelligence")],
      query
    );
    return { objectType: def.name, records: result.rows, total: result.total };
  },
  get(db, def, id, ctx) {
    return id === "default"
      ? promptFlowRecord(db, def, ctx.agentId ?? "intelligence")
      : null;
  },
  update(db, def, id, data, ctx) {
    ownerOnly(ctx);
    if (id !== "default") throw httpError(404, "Prompt flow not found");
    const flowConfig = (data.config ?? data) as unknown as PromptFlowConfig;
    if (!Array.isArray(flowConfig.sections) || flowConfig.sections.length === 0) {
      throw httpError(400, "Invalid prompt flow config");
    }
    savePromptFlowConfig(db, flowConfig);
    return promptFlowRecord(
      db,
      def,
      typeof data.agent_id === "string"
        ? data.agent_id
        : ctx.agentId ?? "intelligence",
      flowConfig
    );
  },
};

function vaultSecretRecord(
  def: ObjectTypeDef,
  row: ReturnType<typeof listSecrets>[number]
): RecordRow {
  return record(def, row.id, {
    name: row.name,
    masked: row.masked,
    created_at: row.createdAt,
    agent_id: row.agentId,
    owner_kind: row.ownerKind,
  });
}

/**
 * Resolve Vault owner from request context / body.
 * Default (no agentId, no owner_kind) is Platform for Connect cards.
 * Explicit owner_kind=user selects Platform Vault. agent_id selects Agent.
 */
function vaultOwnerScope(
  ctx: { agentId?: string },
  data?: Record<string, unknown>
): VaultOwner {
  const fromDataKind =
    data && Object.prototype.hasOwnProperty.call(data, "owner_kind")
      ? parseVaultOwnerKind(data.owner_kind)
      : null;
  const fromDataAgent =
    data && Object.prototype.hasOwnProperty.call(data, "agent_id")
      ? data.agent_id
      : undefined;
  try {
    return resolveVaultOwnerInput({
      ownerKind: fromDataKind ?? undefined,
      agentId:
        fromDataAgent !== undefined
          ? fromDataAgent
          : fromDataKind === "agent" || (!fromDataKind && ctx.agentId)
            ? ctx.agentId
            : fromDataKind
              ? null
              : ctx.agentId ?? null,
    });
  } catch (err) {
    throw httpError(400, err instanceof Error ? err.message : String(err));
  }
}

/** Platform helpers take agentId | null (null = Platform Vault). */
function platformAgentScope(owner: VaultOwner): string | null {
  if (owner.kind === "user") {
    throw httpError(
      400,
      "LLM provider credentials belong in account or agent scope, not user-scope secrets"
    );
  }
  return owner.kind === "agent" ? owner.agentId : null;
}

function isManagedPlatformSecret(secret: {
  id: string;
  name: string;
}): boolean {
  const name = secret.name.toLowerCase();
  return (
    secret.id === "cursor-api-key" ||
    secret.id.startsWith("cursor-api-key__agent__") ||
    name === "cursor_api_key" ||
    name === "cursor-api-key" ||
    isOpenAiVaultSecretId(secret.id) ||
    isOpenAiVaultSecretName(secret.name) ||
    isAnthropicVaultSecretId(secret.id) ||
    isAnthropicVaultSecretName(secret.name) ||
    isOpenRouterVaultSecretId(secret.id) ||
    isOpenRouterVaultSecretName(secret.name) ||
    isGroqVaultSecretId(secret.id) ||
    isGroqVaultSecretName(secret.name) ||
    isTogetherVaultSecretId(secret.id) ||
    isTogetherVaultSecretName(secret.name) ||
    isFireworksVaultSecretId(secret.id) ||
    isFireworksVaultSecretName(secret.name) ||
    isDeepSeekVaultSecretId(secret.id) ||
    isDeepSeekVaultSecretName(secret.name) ||
    isDashScopeVaultSecretId(secret.id) ||
    isDashScopeVaultSecretName(secret.name) ||
    isGoogleAiVaultSecretId(secret.id) ||
    isGoogleAiVaultSecretName(secret.name) ||
    isXaiVaultSecretId(secret.id) ||
    isXaiVaultSecretName(secret.name) ||
    isZaiVaultSecretId(secret.id) ||
    isZaiVaultSecretName(secret.name) ||
    isMinimaxVaultSecretId(secret.id) ||
    isMinimaxVaultSecretName(secret.name) ||
    isCustomOpenAiVaultSecretId(secret.id) ||
    isCustomOpenAiVaultSecretName(secret.name) ||
    isZaiCodingVaultSecretId(secret.id) ||
    isZaiCodingVaultSecretName(secret.name) ||
    isOpencodeGoVaultSecretId(secret.id) ||
    isOpencodeGoVaultSecretName(secret.name) ||
    isOpencodeConsoleVaultSecretId(secret.id) ||
    isOpencodeConsoleVaultSecretName(secret.name) ||
    isDigitalOceanInferenceVaultSecretId(secret.id) ||
    isDigitalOceanInferenceVaultSecretName(secret.name) ||
    isSnowflakeCortexVaultSecretId(secret.id) ||
    isSnowflakeCortexVaultSecretName(secret.name)
  );
}

export const vaultSecretRuntimeAdapter: RecordAdapter = {
  id: "vault_secret_runtime",
  list(db, def, query, ctx) {
    ownerOnly(ctx);
    const ownerKindRaw =
      typeof query.filters?.owner_kind === "string"
        ? query.filters.owner_kind
        : typeof (query as { ownerKind?: string }).ownerKind === "string"
          ? (query as { ownerKind?: string }).ownerKind
          : undefined;
    const owner = vaultOwnerScope(ctx, {
      owner_kind: ownerKindRaw,
      agent_id: ctx.agentId,
    });
    if (owner.kind === "user" && ctx.userId) {
      migrateGithubConnectToUserVault(ctx.userId);
    }
    const rows = listSecrets(db, owner, ctx.userId).filter(
      (secret) => !isManagedPlatformSecret(secret)
    );
    const result = page(rows, query);
    return {
      objectType: def.name,
      records: result.rows.map((row) => vaultSecretRecord(def, row)),
      total: result.total,
    };
  },
  get(db, def, id, ctx) {
    ownerOnly(ctx);
    const row = getSecretRowInAccountScope(db, id, ctx.userId);
    if (!row || isManagedPlatformSecret(row)) return null;
    if (ctx.agentId) {
      if (row.owner_kind !== "agent" || row.agent_id !== ctx.agentId) return null;
    } else if (row.owner_kind === "agent") {
      return null;
    }
    const owner: VaultOwner =
      row.owner_kind === "agent"
        ? { kind: "agent", agentId: row.agent_id! }
        : { kind: row.owner_kind as Exclude<VaultOwnerKind, "agent"> };
    const listed = listSecrets(db, owner, ctx.userId).find((secret) => secret.id === id);
    return listed ? vaultSecretRecord(def, listed) : null;
  },
  create(db, def, data, ctx) {
    ownerOnly(ctx);
    const name = requiredText(data, "name");
    if (
      name.toLowerCase() === "cursor_api_key" ||
      name.toLowerCase() === "cursor-api-key"
    ) {
      throw httpError(400, "Cursor API keys must use the Cursor credential flow");
    }
    if (isOpenAiVaultSecretName(name)) {
      throw httpError(400, "OpenAI API keys must use the OpenAI Platform credential flow");
    }
    if (isAnthropicVaultSecretName(name)) {
      throw httpError(400, "Anthropic API keys must use the Anthropic Console credential flow");
    }
    if (isOpenRouterVaultSecretName(name)) {
      throw httpError(400, "OpenRouter API keys must use the OpenRouter credential flow");
    }
    if (isGroqVaultSecretName(name)) {
      throw httpError(400, "Groq API keys must use the Groq credential flow");
    }
    if (isTogetherVaultSecretName(name)) {
      throw httpError(400, "Together API keys must use the Together credential flow");
    }
    if (isFireworksVaultSecretName(name)) {
      throw httpError(400, "Fireworks API keys must use the Fireworks credential flow");
    }
    if (isDeepSeekVaultSecretName(name)) {
      throw httpError(400, "DeepSeek API keys must use the DeepSeek credential flow");
    }
    if (isDashScopeVaultSecretName(name)) {
      throw httpError(
        400,
        "DashScope / Qwen API keys must use the DashScope credential flow"
      );
    }
    if (isGoogleAiVaultSecretName(name)) {
      throw httpError(
        400,
        "Google AI Studio API keys must use the Google AI Studio credential flow"
      );
    }
    if (isXaiVaultSecretName(name)) {
      throw httpError(400, "xAI API keys must use the xAI Console credential flow");
    }
    if (isZaiVaultSecretName(name)) {
      throw httpError(400, "Z.AI Platform API keys must use the Z.AI Platform credential flow");
    }
    if (isMinimaxVaultSecretName(name)) {
      throw httpError(400, "MiniMax API keys must use the MiniMax credential flow");
    }
    if (isCustomOpenAiVaultSecretName(name)) {
      throw httpError(
        400,
        "Custom OpenAI-compatible credentials must use the Custom OpenAI credential flow"
      );
    }
    if (isZaiCodingVaultSecretName(name)) {
      throw httpError(400, "Z.AI Coding Plan keys must use the Z.AI Coding Plan credential flow");
    }
    if (isOpencodeGoVaultSecretName(name)) {
      throw httpError(400, "OpenCode Go API keys must use the OpenCode Go credential flow");
    }
    if (isOpencodeConsoleVaultSecretName(name)) {
      throw httpError(
        400,
        "OpenCode Console API keys must use the OpenCode Console credential flow"
      );
    }
    if (isDigitalOceanInferenceVaultSecretName(name)) {
      throw httpError(
        400,
        "DigitalOcean Inference keys must use the DigitalOcean Inference credential flow"
      );
    }
    if (isSnowflakeCortexVaultSecretName(name)) {
      throw httpError(
        400,
        "Snowflake Cortex credentials must use the Snowflake Cortex credential flow"
      );
    }
    const owner = vaultOwnerScope(ctx, data);
    const created = createSecret(db, name, requiredText(data, "value"), owner);
    const listed = listSecrets(db, owner, ctx.userId).find((secret) => secret.id === created.id);
    if (!listed) throw httpError(500, "Created Vault secret could not be loaded");
    return vaultSecretRecord(def, listed);
  },
  delete(db, _def, id, ctx) {
    ownerOnly(ctx);
    const row = getSecretRowInAccountScope(db, id, ctx.userId);
    if (!row || isManagedPlatformSecret(row)) {
      throw httpError(404, "Vault secret not found");
    }
    if (ctx.agentId) {
      if (row.owner_kind !== "agent" || row.agent_id !== ctx.agentId) {
        throw httpError(404, "Vault secret not found");
      }
    } else if (row.owner_kind === "agent") {
      throw httpError(404, "Vault secret not found");
    }
    const githubConnect =
      row.owner_kind === "user" &&
      (row.id === GITHUB_PROJECTS_SECRET_ID ||
        row.name.toLowerCase() === GITHUB_PROJECTS_SECRET_NAME);
    if (githubConnect) {
      clearGithubProjectsToken(db, ctx.userId);
      return;
    }
    if (!deleteSecretInAccountScope(db, id, ctx.userId)) {
      throw httpError(404, "Vault secret not found");
    }
  },
};

function providerCredentialRecord(
  def: ObjectTypeDef,
  account: AgentAccount
): RecordRow {
  return record(def, account.id, {
    agent_id: account.agentId,
    kind: account.kind,
    provider: account.provider,
    display_name: account.displayName,
    email: account.email,
    scopes: account.scopes,
    status: account.status,
    masked_token: account.maskedToken,
    created_at: account.createdAt,
    updated_at: account.updatedAt,
  });
}

export const providerCredentialRuntimeAdapter: RecordAdapter = {
  id: "provider_credential_runtime",
  list(db, def, query, ctx) {
    ownerOnly(ctx);
    const agentId =
      typeof query.filters?.agent_id === "string"
        ? query.filters.agent_id
        : ctx.agentId ?? "intelligence";
    const result = page(listAgentAccounts(db, agentId), query);
    return {
      objectType: def.name,
      records: result.rows.map((row) => providerCredentialRecord(def, row)),
      total: result.total,
    };
  },
  get(db, def, id, ctx) {
    ownerOnly(ctx);
    const scope = platformAgentScope(vaultOwnerScope(ctx));
    if (id === CURSOR_API_KEY_SECRET_ID) {
      const status = getCursorAuthStatus(db, scope);
      return status.connected
        ? record(def, CURSOR_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "cursor",
            display_name: "Cursor subscription",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === OPENAI_API_KEY_SECRET_ID) {
      const status = getOpenAiAuthStatus(db, scope);
      return status.connected
        ? record(def, OPENAI_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "openai",
            display_name: "OpenAI Platform",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === ANTHROPIC_API_KEY_SECRET_ID) {
      const status = getAnthropicAuthStatus(db, scope);
      return status.connected
        ? record(def, ANTHROPIC_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "anthropic",
            display_name: "Anthropic Console",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === OPENROUTER_API_KEY_SECRET_ID) {
      const status = getOpenRouterAuthStatus(db, scope);
      return status.connected
        ? record(def, OPENROUTER_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "openrouter",
            display_name: "OpenRouter",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === GROQ_API_KEY_SECRET_ID) {
      const status = getGroqAuthStatus(db, scope);
      return status.connected
        ? record(def, GROQ_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "groq",
            display_name: "Groq",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === TOGETHER_API_KEY_SECRET_ID) {
      const status = getTogetherAuthStatus(db, scope);
      return status.connected
        ? record(def, TOGETHER_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "together",
            display_name: "Together",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === FIREWORKS_API_KEY_SECRET_ID) {
      const status = getFireworksAuthStatus(db, scope);
      return status.connected
        ? record(def, FIREWORKS_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "fireworks",
            display_name: "Fireworks",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === DEEPSEEK_API_KEY_SECRET_ID) {
      const status = getDeepSeekAuthStatus(db, scope);
      return status.connected
        ? record(def, DEEPSEEK_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "deepseek",
            display_name: "DeepSeek",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === DASHSCOPE_API_KEY_SECRET_ID) {
      const status = getDashScopeAuthStatus(db, scope);
      return status.connected
        ? record(def, DASHSCOPE_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "dashscope",
            display_name: "DashScope (Qwen)",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === GOOGLE_AI_API_KEY_SECRET_ID) {
      const status = getGoogleAiAuthStatus(db, scope);
      return status.connected
        ? record(def, GOOGLE_AI_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "google_ai",
            display_name: "Google AI Studio",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === XAI_API_KEY_SECRET_ID) {
      const status = getXaiAuthStatus(db, scope);
      return status.connected
        ? record(def, XAI_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "xai",
            display_name: "xAI Console",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === ZAI_API_KEY_SECRET_ID) {
      const status = getZaiAuthStatus(db, scope);
      return status.connected
        ? record(def, ZAI_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "zai",
            display_name: "Z.AI Platform",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === MINIMAX_API_KEY_SECRET_ID) {
      const status = getMinimaxAuthStatus(db, scope);
      return status.connected
        ? record(def, MINIMAX_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "minimax",
            display_name: "MiniMax",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === CUSTOM_OPENAI_API_KEY_SECRET_ID) {
      const status = getCustomOpenAiAuthStatus(db, scope);
      return status.connected
        ? record(def, CUSTOM_OPENAI_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "custom_openai",
            display_name: "Custom OpenAI-compatible",
            status: "active",
            masked_token: status.masked ?? "****",
            base_url: status.baseUrl ?? "",
          })
        : null;
    }
    if (id === ZAI_CODING_API_KEY_SECRET_ID) {
      const status = getZaiCodingAuthStatus(db, scope);
      return status.connected
        ? record(def, ZAI_CODING_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "zai_coding",
            display_name: "Z.AI GLM Coding Plan",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === OPENCODE_GO_API_KEY_SECRET_ID) {
      const status = getOpencodeGoAuthStatus(db, scope);
      return status.connected
        ? record(def, OPENCODE_GO_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "opencode_go",
            display_name: "OpenCode Go",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === OPENCODE_CONSOLE_API_KEY_SECRET_ID) {
      const status = getOpencodeConsoleAuthStatus(db, scope);
      return status.connected
        ? record(def, OPENCODE_CONSOLE_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "opencode_console",
            display_name: "OpenCode Console",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === DIGITALOCEAN_INFERENCE_API_KEY_SECRET_ID) {
      const status = getDigitalOceanInferenceAuthStatus(db, scope);
      return status.connected
        ? record(def, DIGITALOCEAN_INFERENCE_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "digitalocean_inference",
            display_name: "DigitalOcean Inference",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === SNOWFLAKE_CORTEX_API_KEY_SECRET_ID) {
      const status = getSnowflakeCortexAuthStatus(db, scope);
      return status.connected
        ? record(def, SNOWFLAKE_CORTEX_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "snowflake_cortex",
            display_name: "Snowflake Cortex",
            status: "active",
            masked_token: status.masked ?? "****",
            base_url: status.baseUrl ?? "",
          })
        : null;
    }
    if (id === MINIMAX_TOKEN_API_KEY_SECRET_ID) {
      const status = getMinimaxTokenAuthStatus(db, scope);
      return status.connected
        ? record(def, MINIMAX_TOKEN_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "minimax_token",
            display_name: "MiniMax Token Plan",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === KIMI_CODE_API_KEY_SECRET_ID) {
      const status = getKimiCodeAuthStatus(db, scope);
      return status.connected
        ? record(def, KIMI_CODE_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "kimi_code",
            display_name: "Kimi Code",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === POE_API_KEY_SECRET_ID) {
      const status = getPoeAuthStatus(db, scope);
      return status.connected
        ? record(def, POE_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "poe",
            display_name: "Poe",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    if (id === OPENCODE_ZEN_API_KEY_SECRET_ID) {
      const status = getOpencodeZenAuthStatus(db, scope);
      return status.connected
        ? record(def, OPENCODE_ZEN_API_KEY_SECRET_ID, {
            agent_id: scope,
            kind: "api_key",
            provider: "opencode_zen",
            display_name: "OpenCode Zen",
            status: "active",
            masked_token: status.masked ?? "****",
          })
        : null;
    }
    const account = getAgentAccount(db, id);
    return account ? providerCredentialRecord(def, account) : null;
  },
  create(db, def, data, ctx) {
    ownerOnly(ctx);
    const scope = platformAgentScope(vaultOwnerScope(ctx, data));
    if (requiredText(data, "provider").toLowerCase() === "cursor") {
      upsertCursorApiKey(db, requiredText(data, "api_key"), scope);
      const status = getCursorAuthStatus(db, scope);
      return record(def, CURSOR_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "cursor",
        display_name: "Cursor subscription",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (requiredText(data, "provider").toLowerCase() === "openai") {
      upsertOpenAiApiKey(db, requiredText(data, "api_key"), scope);
      const status = getOpenAiAuthStatus(db, scope);
      return record(def, OPENAI_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "openai",
        display_name: "OpenAI Platform",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (requiredText(data, "provider").toLowerCase() === "anthropic") {
      upsertAnthropicApiKey(db, requiredText(data, "api_key"), scope);
      const status = getAnthropicAuthStatus(db, scope);
      return record(def, ANTHROPIC_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "anthropic",
        display_name: "Anthropic Console",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (requiredText(data, "provider").toLowerCase() === "openrouter") {
      upsertOpenRouterApiKey(db, requiredText(data, "api_key"), scope);
      const status = getOpenRouterAuthStatus(db, scope);
      return record(def, OPENROUTER_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "openrouter",
        display_name: "OpenRouter",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (requiredText(data, "provider").toLowerCase() === "groq") {
      upsertGroqApiKey(db, requiredText(data, "api_key"), scope);
      const status = getGroqAuthStatus(db, scope);
      return record(def, GROQ_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "groq",
        display_name: "Groq",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (requiredText(data, "provider").toLowerCase() === "together") {
      upsertTogetherApiKey(db, requiredText(data, "api_key"), scope);
      const status = getTogetherAuthStatus(db, scope);
      return record(def, TOGETHER_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "together",
        display_name: "Together",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (requiredText(data, "provider").toLowerCase() === "fireworks") {
      upsertFireworksApiKey(db, requiredText(data, "api_key"), scope);
      const status = getFireworksAuthStatus(db, scope);
      return record(def, FIREWORKS_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "fireworks",
        display_name: "Fireworks",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (requiredText(data, "provider").toLowerCase() === "deepseek") {
      upsertDeepSeekApiKey(db, requiredText(data, "api_key"), scope);
      const status = getDeepSeekAuthStatus(db, scope);
      return record(def, DEEPSEEK_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "deepseek",
        display_name: "DeepSeek",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (
      requiredText(data, "provider").toLowerCase() === "dashscope" ||
      requiredText(data, "provider").toLowerCase() === "qwen"
    ) {
      upsertDashScopeApiKey(db, requiredText(data, "api_key"), scope);
      const status = getDashScopeAuthStatus(db, scope);
      return record(def, DASHSCOPE_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "dashscope",
        display_name: "DashScope (Qwen)",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (
      requiredText(data, "provider").toLowerCase() === "google_ai" ||
      requiredText(data, "provider").toLowerCase() === "google-ai" ||
      requiredText(data, "provider").toLowerCase() === "gemini"
    ) {
      upsertGoogleAiApiKey(db, requiredText(data, "api_key"), scope);
      const status = getGoogleAiAuthStatus(db, scope);
      return record(def, GOOGLE_AI_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "google_ai",
        display_name: "Google AI Studio",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (
      requiredText(data, "provider").toLowerCase() === "xai" ||
      requiredText(data, "provider").toLowerCase() === "x-ai"
    ) {
      upsertXaiApiKey(db, requiredText(data, "api_key"), scope);
      const status = getXaiAuthStatus(db, scope);
      return record(def, XAI_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "xai",
        display_name: "xAI Console",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (
      requiredText(data, "provider").toLowerCase() === "zai" ||
      requiredText(data, "provider").toLowerCase() === "z.ai"
    ) {
      upsertZaiApiKey(db, requiredText(data, "api_key"), scope);
      const status = getZaiAuthStatus(db, scope);
      return record(def, ZAI_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "zai",
        display_name: "Z.AI Platform",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (requiredText(data, "provider").toLowerCase() === "minimax") {
      upsertMinimaxApiKey(db, requiredText(data, "api_key"), scope);
      const status = getMinimaxAuthStatus(db, scope);
      return record(def, MINIMAX_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "minimax",
        display_name: "MiniMax",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (
      requiredText(data, "provider").toLowerCase() === "custom_openai" ||
      requiredText(data, "provider").toLowerCase() === "custom-openai"
    ) {
      upsertCustomOpenAiCredential(
        db,
        requiredText(data, "api_key"),
        requiredText(data, "base_url"),
        scope
      );
      const status = getCustomOpenAiAuthStatus(db, scope);
      return record(def, CUSTOM_OPENAI_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "custom_openai",
        display_name: "Custom OpenAI-compatible",
        status: "active",
        masked_token: status.masked ?? "****",
        base_url: status.baseUrl ?? "",
      });
    }
    if (
      requiredText(data, "provider").toLowerCase() === "zai_coding" ||
      requiredText(data, "provider").toLowerCase() === "zai-coding"
    ) {
      upsertZaiCodingApiKey(db, requiredText(data, "api_key"), scope);
      const status = getZaiCodingAuthStatus(db, scope);
      return record(def, ZAI_CODING_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "zai_coding",
        display_name: "Z.AI GLM Coding Plan",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (
      requiredText(data, "provider").toLowerCase() === "opencode_go" ||
      requiredText(data, "provider").toLowerCase() === "opencode-go"
    ) {
      upsertOpencodeGoApiKey(db, requiredText(data, "api_key"), scope);
      const status = getOpencodeGoAuthStatus(db, scope);
      return record(def, OPENCODE_GO_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "opencode_go",
        display_name: "OpenCode Go",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (
      requiredText(data, "provider").toLowerCase() === "opencode_console" ||
      requiredText(data, "provider").toLowerCase() === "opencode-console"
    ) {
      upsertOpencodeConsoleApiKey(db, requiredText(data, "api_key"), scope);
      const status = getOpencodeConsoleAuthStatus(db, scope);
      return record(def, OPENCODE_CONSOLE_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "opencode_console",
        display_name: "OpenCode Console",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (
      requiredText(data, "provider").toLowerCase() === "digitalocean_inference" ||
      requiredText(data, "provider").toLowerCase() === "digitalocean-inference"
    ) {
      upsertDigitalOceanInferenceApiKey(db, requiredText(data, "api_key"), scope);
      const status = getDigitalOceanInferenceAuthStatus(db, scope);
      return record(def, DIGITALOCEAN_INFERENCE_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "digitalocean_inference",
        display_name: "DigitalOcean Inference",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (
      requiredText(data, "provider").toLowerCase() === "snowflake_cortex" ||
      requiredText(data, "provider").toLowerCase() === "snowflake-cortex"
    ) {
      upsertSnowflakeCortexCredential(
        db,
        requiredText(data, "api_key"),
        requiredText(data, "base_url"),
        scope
      );
      const status = getSnowflakeCortexAuthStatus(db, scope);
      return record(def, SNOWFLAKE_CORTEX_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "snowflake_cortex",
        display_name: "Snowflake Cortex",
        status: "active",
        masked_token: status.masked ?? "****",
        base_url: status.baseUrl ?? "",
      });
    }
    if (
      requiredText(data, "provider").toLowerCase() === "minimax_token" ||
      requiredText(data, "provider").toLowerCase() === "minimax-token"
    ) {
      upsertMinimaxTokenApiKey(db, requiredText(data, "api_key"), scope);
      const status = getMinimaxTokenAuthStatus(db, scope);
      return record(def, MINIMAX_TOKEN_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "minimax_token",
        display_name: "MiniMax Token Plan",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (
      requiredText(data, "provider").toLowerCase() === "kimi_code" ||
      requiredText(data, "provider").toLowerCase() === "kimi-code"
    ) {
      upsertKimiCodeApiKey(db, requiredText(data, "api_key"), scope);
      const status = getKimiCodeAuthStatus(db, scope);
      return record(def, KIMI_CODE_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "kimi_code",
        display_name: "Kimi Code",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (requiredText(data, "provider").toLowerCase() === "poe") {
      upsertPoeApiKey(db, requiredText(data, "api_key"), scope);
      const status = getPoeAuthStatus(db, scope);
      return record(def, POE_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "poe",
        display_name: "Poe",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    if (
      requiredText(data, "provider").toLowerCase() === "opencode_zen" ||
      requiredText(data, "provider").toLowerCase() === "opencode-zen"
    ) {
      upsertOpencodeZenApiKey(db, requiredText(data, "api_key"), scope);
      const status = getOpencodeZenAuthStatus(db, scope);
      return record(def, OPENCODE_ZEN_API_KEY_SECRET_ID, {
        agent_id: scope,
        kind: "api_key",
        provider: "opencode_zen",
        display_name: "OpenCode Zen",
        status: "active",
        masked_token: status.masked ?? "****",
      });
    }
    return providerCredentialRecord(
      def,
      createAgentApiKeyAccount(db, {
        agentId:
          typeof data.agent_id === "string" && data.agent_id
            ? data.agent_id
            : ctx.agentId ?? "intelligence",
        provider: requiredText(data, "provider"),
        label: typeof data.label === "string" ? data.label : undefined,
        apiKey: requiredText(data, "api_key"),
      })
    );
  },
  delete(db, _def, id, ctx) {
    ownerOnly(ctx);
    const scope = platformAgentScope(vaultOwnerScope(ctx));
    if (id === CURSOR_API_KEY_SECRET_ID) {
      removeCursorApiKey(db, scope);
      return;
    }
    if (id === OPENAI_API_KEY_SECRET_ID) {
      removeOpenAiApiKey(db, scope);
      return;
    }
    if (id === ANTHROPIC_API_KEY_SECRET_ID) {
      removeAnthropicApiKey(db, scope);
      return;
    }
    if (id === OPENROUTER_API_KEY_SECRET_ID) {
      removeOpenRouterApiKey(db, scope);
      return;
    }
    if (id === GROQ_API_KEY_SECRET_ID) {
      removeGroqApiKey(db, scope);
      return;
    }
    if (id === TOGETHER_API_KEY_SECRET_ID) {
      removeTogetherApiKey(db, scope);
      return;
    }
    if (id === FIREWORKS_API_KEY_SECRET_ID) {
      removeFireworksApiKey(db, scope);
      return;
    }
    if (id === DEEPSEEK_API_KEY_SECRET_ID) {
      removeDeepSeekApiKey(db, scope);
      return;
    }
    if (id === DASHSCOPE_API_KEY_SECRET_ID) {
      removeDashScopeApiKey(db, scope);
      return;
    }
    if (id === GOOGLE_AI_API_KEY_SECRET_ID) {
      removeGoogleAiApiKey(db, scope);
      return;
    }
    if (id === XAI_API_KEY_SECRET_ID) {
      removeXaiApiKey(db, scope);
      return;
    }
    if (id === ZAI_API_KEY_SECRET_ID) {
      removeZaiApiKey(db, scope);
      return;
    }
    if (id === MINIMAX_API_KEY_SECRET_ID) {
      removeMinimaxApiKey(db, scope);
      return;
    }
    if (id === CUSTOM_OPENAI_API_KEY_SECRET_ID) {
      removeCustomOpenAiCredential(db, scope);
      return;
    }
    if (id === ZAI_CODING_API_KEY_SECRET_ID) {
      removeZaiCodingApiKey(db, scope);
      return;
    }
    if (id === OPENCODE_GO_API_KEY_SECRET_ID) {
      removeOpencodeGoApiKey(db, scope);
      return;
    }
    if (id === OPENCODE_CONSOLE_API_KEY_SECRET_ID) {
      removeOpencodeConsoleApiKey(db, scope);
      return;
    }
    if (id === DIGITALOCEAN_INFERENCE_API_KEY_SECRET_ID) {
      removeDigitalOceanInferenceApiKey(db, scope);
      return;
    }
    if (id === SNOWFLAKE_CORTEX_API_KEY_SECRET_ID) {
      removeSnowflakeCortexCredential(db, scope);
      return;
    }
    if (id === MINIMAX_TOKEN_API_KEY_SECRET_ID) {
      removeMinimaxTokenApiKey(db, scope);
      return;
    }
    if (id === KIMI_CODE_API_KEY_SECRET_ID) {
      removeKimiCodeApiKey(db, scope);
      return;
    }
    if (id === POE_API_KEY_SECRET_ID) {
      removePoeApiKey(db, scope);
      return;
    }
    if (id === OPENCODE_ZEN_API_KEY_SECRET_ID) {
      removeOpencodeZenApiKey(db, scope);
      return;
    }
    const account = getAgentAccount(db, id);
    if (!account) throw httpError(404, "Provider credential not found");
    if (!revokeAgentAccount(db, id, account.agentId)) {
      throw httpError(404, "Provider credential not found");
    }
  },
};

function safeModelStatus(status: ReturnType<LlmManager["getStatus"]>): RecordData {
  return {
    state: status.state,
    health_ok: status.healthOk,
    pid: status.pid,
    port: status.port,
    ctx_size: status.ctxSize,
    error: status.error,
  };
}

export const MODEL_RUNTIME_ACTIONS: ActionDef[] = [
  {
    name: "select_model",
    label: "Select model",
    description: "Select a model already present in the authorized model catalog.",
    target: "record",
    effect: "external",
    execution: "async",
    roles: ["owner"],
    confirmation: { required: true, ttlSeconds: 300 },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["model_id"],
      properties: { model_id: { type: "string", minLength: 1 } },
    },
    timeoutMs: 180_000,
    cancellable: false,
  },
  ...(["start", "stop", "restart"] as const).map(
    (name): ActionDef => ({
      name,
      label: `${name[0]!.toUpperCase()}${name.slice(1)} model runtime`,
      description: `${name} the configured local model process.`,
      target: "record",
      effect: name === "stop" ? "destructive" : "external",
      execution: "async",
      roles: ["owner"],
      confirmation: { required: true, ttlSeconds: 300 },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {},
      },
      timeoutMs: 180_000,
      cancellable: false,
    })
  ),
];

export const modelRuntimeAdapter: RecordAdapter = {
  id: "model_runtime",
  policy: {
    authorize(operation, _def, ctx) {
      if (operation === "action") ownerOnly(ctx);
      else requiredUser(ctx);
    },
  },
  list(_db, def, query) {
    const rows = [record(def, "runtime", safeModelStatus(runtime().llm.getStatus()))];
    const result = page(rows, query);
    return { objectType: def.name, records: result.rows, total: result.total };
  },
  get(_db, def, id) {
    return id === "runtime"
      ? record(def, id, safeModelStatus(runtime().llm.getStatus()))
      : null;
  },
  actions: {
    async select_model(db, _def, _id, input, ctx) {
      ownerOnly(ctx);
      const active = runtime();
      const modelId = requiredText(input, "model_id");
      const catalog = await listModelCatalog(
        db,
        active.llm as LlmManager,
        getCloudDb(),
        requiredUser(ctx)
      );
      let selected = catalog.models.find((model) => model.id === modelId);
      // Custom Z.AI Coding Plan slug when Vault or Admin supply is ready.
      if (!selected) {
        const zaiCustom =
          /^provider:openai_compatible:zai_coding:(.+)$/.exec(modelId);
        if (
          zaiCustom?.[1] &&
          (isZaiCodingPlatformReady(db) ||
            Boolean(resolveGodModeInferenceSupplyKey("zai_coding")))
        ) {
          selected = {
            id: modelId,
            source: "provider",
            label: `Z.AI Coding · ${zaiCustom[1]}`,
            model: zaiCustom[1],
            provider: "openai_compatible",
            transport: "zai_coding",
          };
        }
      }
      // Custom OpenCode Go slug when Vault is connected.
      if (!selected) {
        const ocCustom =
          /^provider:openai_compatible:opencode_go:(.+)$/.exec(modelId);
        if (ocCustom?.[1] && isOpencodeGoPlatformReady(db)) {
          selected = {
            id: modelId,
            source: "provider",
            label: `OpenCode Go · ${ocCustom[1]}`,
            model: ocCustom[1],
            provider: "openai_compatible",
            transport: "opencode_go",
          };
        }
      }
      // Custom OpenCode Console slug when Vault is connected.
      if (!selected) {
        const ocConsoleCustom =
          /^provider:openai_compatible:opencode_console:(.+)$/.exec(modelId);
        if (ocConsoleCustom?.[1] && isOpencodeConsolePlatformReady(db)) {
          selected = {
            id: modelId,
            source: "provider",
            label: `OpenCode Console · ${ocConsoleCustom[1]}`,
            model: ocConsoleCustom[1],
            provider: "openai_compatible",
            transport: "opencode_console",
          };
        }
      }
      // Custom DigitalOcean Inference slug when Vault is connected.
      if (!selected) {
        const doCustom =
          /^provider:openai_compatible:digitalocean_inference:(.+)$/.exec(modelId);
        if (doCustom?.[1] && isDigitalOceanInferencePlatformReady(db)) {
          selected = {
            id: modelId,
            source: "provider",
            label: `DigitalOcean · ${doCustom[1]}`,
            model: doCustom[1],
            provider: "openai_compatible",
            transport: "digitalocean_inference",
          };
        }
      }
      // Custom Snowflake Cortex slug when Vault is connected.
      if (!selected) {
        const sfCustom =
          /^provider:openai_compatible:snowflake_cortex:(.+)$/.exec(modelId);
        if (sfCustom?.[1] && isSnowflakeCortexPlatformReady(db)) {
          selected = {
            id: modelId,
            source: "provider",
            label: `Snowflake Cortex · ${sfCustom[1]}`,
            model: sfCustom[1],
            provider: "openai_compatible",
            transport: "snowflake_cortex",
          };
        }
      }
      // Custom MiniMax Token Plan slug when Vault is connected.
      if (!selected) {
        const mtCustom =
          /^provider:openai_compatible:minimax_token:(.+)$/.exec(modelId);
        if (mtCustom?.[1] && isMinimaxTokenPlatformReady(db)) {
          selected = {
            id: modelId,
            source: "provider",
            label: `MiniMax Token · ${mtCustom[1]}`,
            model: mtCustom[1],
            provider: "openai_compatible",
            transport: "minimax_token",
          };
        }
      }
      // Custom Kimi Code slug when Vault is connected.
      if (!selected) {
        const kcCustom =
          /^provider:openai_compatible:kimi_code:(.+)$/.exec(modelId);
        if (kcCustom?.[1] && isKimiCodePlatformReady(db)) {
          selected = {
            id: modelId,
            source: "provider",
            label: `Kimi Code · ${kcCustom[1]}`,
            model: kcCustom[1],
            provider: "openai_compatible",
            transport: "kimi_code",
          };
        }
      }
      // Custom Poe slug when Vault is connected.
      if (!selected) {
        const poeCustom = /^provider:openai_compatible:poe:(.+)$/.exec(modelId);
        if (poeCustom?.[1] && isPoePlatformReady(db)) {
          selected = {
            id: modelId,
            source: "provider",
            label: `Poe · ${poeCustom[1]}`,
            model: poeCustom[1],
            provider: "openai_compatible",
            transport: "poe",
          };
        }
      }
      // Custom OpenCode Zen slug when Vault is connected.
      if (!selected) {
        const ozCustom =
          /^provider:openai_compatible:opencode_zen:(.+)$/.exec(modelId);
        if (ozCustom?.[1] && isOpencodeZenPlatformReady(db)) {
          selected = {
            id: modelId,
            source: "provider",
            label: `OpenCode Zen · ${ozCustom[1]}`,
            model: ozCustom[1],
            provider: "openai_compatible",
            transport: "opencode_zen",
          };
        }
      }
      // Custom DeepSeek slug when Vault or Admin GodMode Inference supply is ready.
      if (!selected) {
        const deepseekCustom =
          /^provider:openai_compatible:deepseek:(.+)$/.exec(modelId);
        if (
          deepseekCustom?.[1] &&
          (isDeepSeekPlatformReady(db) ||
            Boolean(resolveGodModeInferenceSupplyKey("deepseek")))
        ) {
          selected = {
            id: modelId,
            source: "provider",
            label: `DeepSeek · ${deepseekCustom[1]}`,
            model: deepseekCustom[1],
            provider: "openai_compatible",
            transport: "deepseek",
          };
        }
      }
      // Custom DashScope / Qwen slug when Vault or Admin supply is ready.
      if (!selected) {
        const dashscopeCustom =
          /^provider:openai_compatible:dashscope:(.+)$/.exec(modelId);
        if (
          dashscopeCustom?.[1] &&
          (isDashScopePlatformReady(db) ||
            Boolean(resolveGodModeInferenceSupplyKey("dashscope")))
        ) {
          selected = {
            id: modelId,
            source: "provider",
            label: `Qwen · ${dashscopeCustom[1]}`,
            model: dashscopeCustom[1],
            provider: "openai_compatible",
            transport: "dashscope",
          };
        }
      }
      // Custom Google AI Studio slug when Vault is connected.
      if (!selected) {
        const googleAiCustom =
          /^provider:openai_compatible:google_ai:(.+)$/.exec(modelId);
        if (googleAiCustom?.[1] && isGoogleAiPlatformReady(db)) {
          selected = {
            id: modelId,
            source: "provider",
            label: `Google AI · ${googleAiCustom[1]}`,
            model: googleAiCustom[1],
            provider: "openai_compatible",
            transport: "google_ai",
          };
        }
      }
      // Custom xAI console slug when Vault is connected.
      if (!selected) {
        const xaiCustom = /^provider:openai_compatible:xai:(.+)$/.exec(modelId);
        if (xaiCustom?.[1] && isXaiPlatformReady(db)) {
          selected = {
            id: modelId,
            source: "provider",
            label: `xAI · ${xaiCustom[1]}`,
            model: xaiCustom[1],
            provider: "openai_compatible",
            transport: "xai",
          };
        }
      }
      // Custom Z.AI payg slug when Vault or Admin supply is ready.
      if (!selected) {
        const zaiCustom = /^provider:openai_compatible:zai:(.+)$/.exec(modelId);
        if (
          zaiCustom?.[1] &&
          (isZaiPlatformReady(db) ||
            Boolean(resolveGodModeInferenceSupplyKey("zai")))
        ) {
          selected = {
            id: modelId,
            source: "provider",
            label: `Z.AI · ${zaiCustom[1]}`,
            model: zaiCustom[1],
            provider: "openai_compatible",
            transport: "zai",
          };
        }
      }
      // Custom MiniMax payg slug when Vault is connected.
      if (!selected) {
        const minimaxCustom =
          /^provider:openai_compatible:minimax:(.+)$/.exec(modelId);
        if (minimaxCustom?.[1] && isMinimaxPlatformReady(db)) {
          selected = {
            id: modelId,
            source: "provider",
            label: `MiniMax · ${minimaxCustom[1]}`,
            model: minimaxCustom[1],
            provider: "openai_compatible",
            transport: "minimax",
          };
        }
      }
      // Custom OpenAI-compatible slug when Vault is connected.
      if (!selected) {
        const customOpenAi =
          /^provider:openai_compatible:custom_openai:(.+)$/.exec(modelId);
        if (customOpenAi?.[1] && isCustomOpenAiPlatformReady(db)) {
          selected = {
            id: modelId,
            source: "provider",
            label: `Custom · ${customOpenAi[1]}`,
            model: customOpenAi[1],
            provider: "openai_compatible",
            transport: "custom_openai",
          };
        }
      }
      // Custom Fireworks slug when Vault is connected.
      if (!selected) {
        const fireworksCustom =
          /^provider:openai_compatible:fireworks:(.+)$/.exec(modelId);
        if (fireworksCustom?.[1] && isFireworksPlatformReady(db)) {
          selected = {
            id: modelId,
            source: "provider",
            label: `Fireworks · ${fireworksCustom[1]}`,
            model: fireworksCustom[1],
            provider: "openai_compatible",
            transport: "fireworks",
          };
        }
      }
      // Custom Together slug when Vault is connected.
      if (!selected) {
        const togetherCustom = /^provider:openai_compatible:together:(.+)$/.exec(modelId);
        if (togetherCustom?.[1] && isTogetherPlatformReady(db)) {
          selected = {
            id: modelId,
            source: "provider",
            label: `Together · ${togetherCustom[1]}`,
            model: togetherCustom[1],
            provider: "openai_compatible",
            transport: "together",
          };
        }
      }
      // Custom Groq slug (outside production catalog) when Vault is connected.
      if (!selected) {
        const groqCustom = /^provider:openai_compatible:groq:(.+)$/.exec(modelId);
        if (groqCustom?.[1] && isGroqPlatformReady(db)) {
          selected = {
            id: modelId,
            source: "provider",
            label: `Groq · ${groqCustom[1]}`,
            model: groqCustom[1],
            provider: "openai_compatible",
            transport: "groq",
          };
        }
      }
      // Custom OpenRouter slug (outside top-10 snapshot) when Vault is connected.
      if (!selected) {
        const custom = /^provider:openai_compatible:(.+)$/.exec(modelId);
        if (
          custom?.[1] &&
          !custom[1].startsWith("groq:") &&
          !custom[1].startsWith("together:") &&
          !custom[1].startsWith("fireworks:") &&
          !custom[1].startsWith("deepseek:") &&
          !custom[1].startsWith("dashscope:") &&
          !custom[1].startsWith("google_ai:") &&
          !custom[1].startsWith("xai:") &&
          !custom[1].startsWith("zai:") &&
          !custom[1].startsWith("minimax:") &&
          !custom[1].startsWith("custom_openai:") &&
          !custom[1].startsWith("zai_coding:") &&
          !custom[1].startsWith("opencode_go:") &&
          !custom[1].startsWith("opencode_console:") &&
          !custom[1].startsWith("digitalocean_inference:") &&
          !custom[1].startsWith("snowflake_cortex:") &&
          !custom[1].startsWith("minimax_token:") &&
          !custom[1].startsWith("kimi_code:") &&
          !custom[1].startsWith("poe:") &&
          !custom[1].startsWith("opencode_zen:") &&
          isOpenRouterPlatformReady(db)
        ) {
          selected = {
            id: modelId,
            source: "provider",
            label: `OpenRouter · ${custom[1]}`,
            model: custom[1],
            provider: "openai_compatible",
            transport: "openrouter",
          };
        }
      }
      if (!selected) throw httpError(404, "Model is not in the authorized catalog");
      if (selected.source === "local") {
        requireSharedHostProcessMutate(ctx, "the host LLM process");
      }
      const transport =
        selected.transport ??
        (selected.provider === "openai_compatible" && isOpenRouterPlatformReady(db)
          ? "openrouter"
          : undefined);
      const managedGodModeInference =
        (transport === "deepseek" &&
          !isDeepSeekPlatformReady(db) &&
          Boolean(resolveGodModeInferenceSupplyKey("deepseek"))) ||
        (transport === "dashscope" &&
          !isDashScopePlatformReady(db) &&
          Boolean(resolveGodModeInferenceSupplyKey("dashscope"))) ||
        (transport === "zai" &&
          !isZaiPlatformReady(db) &&
          Boolean(resolveGodModeInferenceSupplyKey("zai"))) ||
        (transport === "zai_coding" &&
          !isZaiCodingPlatformReady(db) &&
          Boolean(resolveGodModeInferenceSupplyKey("zai_coding")));
      const selectedResult = await selectIntelligenceModel(db, active.llm as LlmManager, {
        source: selected.source,
        path: selected.path,
        model: selected.model,
        provider: selected.provider,
        endpointId: selected.endpointId,
        userId: ctx.userId ?? null,
        ...(managedGodModeInference ? { managedGodModeInference: true } : {}),
        ...(transport === "openrouter"
          ? { transport: "openrouter", apiKeyRef: OPENROUTER_API_KEY_SECRET_ID }
          : transport === "groq"
            ? { transport: "groq", apiKeyRef: GROQ_API_KEY_SECRET_ID }
            : transport === "together"
              ? { transport: "together", apiKeyRef: TOGETHER_API_KEY_SECRET_ID }
              : transport === "fireworks"
                ? { transport: "fireworks", apiKeyRef: FIREWORKS_API_KEY_SECRET_ID }
                : transport === "deepseek"
                  ? { transport: "deepseek", apiKeyRef: DEEPSEEK_API_KEY_SECRET_ID }
                  : transport === "dashscope"
                    ? {
                        transport: "dashscope",
                        apiKeyRef: DASHSCOPE_API_KEY_SECRET_ID,
                      }
                  : transport === "google_ai"
                    ? { transport: "google_ai", apiKeyRef: GOOGLE_AI_API_KEY_SECRET_ID }
                    : transport === "xai"
                      ? { transport: "xai", apiKeyRef: XAI_API_KEY_SECRET_ID }
                    : transport === "zai"
                      ? { transport: "zai", apiKeyRef: ZAI_API_KEY_SECRET_ID }
                    : transport === "minimax"
                      ? { transport: "minimax", apiKeyRef: MINIMAX_API_KEY_SECRET_ID }
                    : transport === "custom_openai"
                      ? {
                          transport: "custom_openai",
                          apiKeyRef: CUSTOM_OPENAI_API_KEY_SECRET_ID,
                        }
                    : transport === "zai_coding"
                      ? { transport: "zai_coding", apiKeyRef: ZAI_CODING_API_KEY_SECRET_ID }
                    : transport === "opencode_go"
                      ? { transport: "opencode_go", apiKeyRef: OPENCODE_GO_API_KEY_SECRET_ID }
                    : transport === "opencode_console"
                      ? {
                          transport: "opencode_console",
                          apiKeyRef: OPENCODE_CONSOLE_API_KEY_SECRET_ID,
                        }
                    : transport === "digitalocean_inference"
                      ? {
                          transport: "digitalocean_inference",
                          apiKeyRef: DIGITALOCEAN_INFERENCE_API_KEY_SECRET_ID,
                        }
                    : transport === "snowflake_cortex"
                      ? {
                          transport: "snowflake_cortex",
                          apiKeyRef: SNOWFLAKE_CORTEX_API_KEY_SECRET_ID,
                        }
                    : transport === "minimax_token"
                      ? {
                          transport: "minimax_token",
                          apiKeyRef: MINIMAX_TOKEN_API_KEY_SECRET_ID,
                        }
                    : transport === "kimi_code"
                      ? { transport: "kimi_code", apiKeyRef: KIMI_CODE_API_KEY_SECRET_ID }
                    : transport === "poe"
                      ? { transport: "poe", apiKeyRef: POE_API_KEY_SECRET_ID }
                    : transport === "opencode_zen"
                      ? {
                          transport: "opencode_zen",
                          apiKeyRef: OPENCODE_ZEN_API_KEY_SECRET_ID,
                        }
                      : {}),
      });
      if (managedGodModeInference && selected.model) {
        ensureGodModeInferenceIntroGrant({
          userId: requiredUser(ctx),
          modelId: selected.model,
        });
      }
      return selectedResult;
    },
    start(_db, _def, _id, _input, ctx) {
      requireSharedHostProcessMutate(ctx, "the host LLM process");
      return runtime().llm.start();
    },
    stop(_db, _def, _id, _input, ctx) {
      requireSharedHostProcessMutate(ctx, "the host LLM process");
      return runtime().llm.stop();
    },
    restart(_db, _def, _id, _input, ctx) {
      requireSharedHostProcessMutate(ctx, "the host LLM process");
      return runtime().llm.restart();
    },
  },
};

export const PROMPT_QUEUE_ACTIONS: ActionDef[] = [
  {
    name: "enqueue",
    label: "Enqueue prompt",
    description: "Submit work through the live durable prompt queue.",
    target: "collection",
    effect: "external",
    execution: "sync",
    roles: ["owner", "intelligence"],
    confirmation: { required: true, ttlSeconds: 300 },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        prompt: { type: "string", minLength: 1 },
        workflow_id: { type: "string", minLength: 1 },
        adapter_ids: { type: "array", items: { type: "string", minLength: 1 } },
        context: { type: "object" },
        priority: { type: "integer", minimum: -100, maximum: 100 },
      },
      anyOf: [{ required: ["prompt"] }, { required: ["workflow_id"] }],
    },
    idempotency: { required: true, ttlSeconds: 86_400 },
  },
  {
    name: "cancel",
    label: "Cancel queued prompt",
    target: "record",
    effect: "destructive",
    execution: "sync",
    roles: ["owner", "intelligence"],
    confirmation: { required: true, ttlSeconds: 300 },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
  },
];

function queueRecord(def: ObjectTypeDef, row: Record<string, unknown>): RecordRow {
  return record(def, String(row.id), {
    status: row.status,
    priority: row.priority,
    workflow_id: row.workflow_id,
    prompt: row.prompt,
    error: row.error,
    created_at: row.created_at,
    started_at: row.started_at,
    finished_at: row.finished_at,
  });
}

export const promptQueueRuntimeAdapter: RecordAdapter = {
  id: "prompt_queue_runtime",
  policy: {
    authorize(_operation, _def, ctx) {
      runtimeOperator(ctx);
    },
  },
  list(db, def, query) {
    const rows = db
      .prepare(
        `SELECT id, status, priority, workflow_id, prompt, error,
                created_at, started_at, finished_at
         FROM ai_prompt_queue
         ORDER BY CASE status WHEN 'running' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END,
                  priority DESC, created_at ASC`
      )
      .all() as Array<Record<string, unknown>>;
    const result = page(rows, query);
    return {
      objectType: def.name,
      records: result.rows.map((row) => queueRecord(def, row)),
      total: result.total,
    };
  },
  get(db, def, id) {
    const row = db
      .prepare(
        `SELECT id, status, priority, workflow_id, prompt, error,
                created_at, started_at, finished_at
         FROM ai_prompt_queue WHERE id = ?`
      )
      .get(id) as Record<string, unknown> | undefined;
    return row ? queueRecord(def, row) : null;
  },
  actions: {
    enqueue(_db, _def, _id, input, ctx) {
      runtimeOperator(ctx);
      const enqueueInput: EnqueueInput = {
        prompt: typeof input.prompt === "string" ? input.prompt : undefined,
        workflowId:
          typeof input.workflow_id === "string" ? input.workflow_id : undefined,
        adapterIds: Array.isArray(input.adapter_ids)
          ? input.adapter_ids.filter(
              (value): value is string => typeof value === "string"
            )
          : undefined,
        context:
          input.context && typeof input.context === "object"
            ? (input.context as Record<string, unknown>)
            : undefined,
        priority:
          typeof input.priority === "number" ? input.priority : undefined,
        tenantId: ctx.tenantId,
      };
      return { ok: true, jobId: runtime().queue.enqueue(enqueueInput) };
    },
    cancel(db, _def, id, _input, ctx) {
      runtimeOperator(ctx);
      const current = db
        .prepare(`SELECT status FROM ai_prompt_queue WHERE id = ?`)
        .get(id) as { status: string } | undefined;
      if (!current) throw httpError(404, "Prompt queue job not found");
      const changed = db
        .prepare(
          `UPDATE ai_prompt_queue
           SET status = 'cancelled', finished_at = datetime('now')
           WHERE id = ? AND status IN ('pending', 'running')`
        )
        .run(id).changes;
      if (!changed) throw httpError(409, `Job cannot be cancelled (status=${current.status})`);
      return { ok: true };
    },
  },
};

export const DATASET_ACTIONS: ActionDef[] = [
  {
    name: "build_dataset",
    label: "Build dataset",
    description: "Build a managed dataset from authorized platform records.",
    target: "collection",
    effect: "write",
    execution: "sync",
    roles: ["owner"],
    confirmation: { required: true, ttlSeconds: 300 },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["name", "source"],
      properties: {
        name: { type: "string", minLength: 1, maxLength: 120 },
        domain: { type: "string", maxLength: 120 },
        source: {
          type: "string",
          enum: ["chats", "workflows", "queue", "comments"],
        },
        chat_ids: { type: "array", items: { type: "string", minLength: 1 } },
        limit: { type: "integer", minimum: 1, maximum: 100_000 },
      },
    },
    idempotency: { required: true, ttlSeconds: 86_400 },
  },
  {
    name: "import_dataset",
    label: "Import dataset",
    description: "Validate examples and import them into managed JSONL storage.",
    target: "collection",
    effect: "write",
    execution: "sync",
    roles: ["owner"],
    confirmation: { required: true, ttlSeconds: 300 },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["name", "examples"],
      properties: {
        name: { type: "string", minLength: 1, maxLength: 120 },
        domain: { type: "string", maxLength: 120 },
        examples: {
          type: "array",
          minItems: 1,
          items: {
            type: "object",
            required: ["messages"],
            properties: {
              messages: {
                type: "array",
                minItems: 1,
                items: {
                  type: "object",
                  required: ["role", "content"],
                  properties: {
                    role: { type: "string", minLength: 1 },
                    content: { type: "string", minLength: 1 },
                  },
                  additionalProperties: false,
                },
              },
            },
            additionalProperties: false,
          },
        },
      },
    },
    idempotency: { required: true, ttlSeconds: 86_400 },
  },
];

function datasetRecord(def: ObjectTypeDef, row: Record<string, unknown>): RecordRow {
  return record(def, String(row.id), {
    name: row.name,
    domain: row.domain,
    row_count: row.row_count,
    created_at: row.created_at,
    updated_at: row.updated_at,
  });
}

export const datasetRuntimeAdapter: RecordAdapter = {
  id: "dataset_runtime",
  policy: {
    authorize(operation, _def, ctx) {
      if (operation === "action") ownerOnly(ctx);
      else requiredUser(ctx);
    },
  },
  list(db, def, query) {
    const rows = db
      .prepare(
        `SELECT id, name, domain, row_count, created_at, updated_at
         FROM ai_datasets ORDER BY updated_at DESC`
      )
      .all() as Array<Record<string, unknown>>;
    const result = page(rows, query);
    return {
      objectType: def.name,
      records: result.rows.map((row) => datasetRecord(def, row)),
      total: result.total,
    };
  },
  get(db, def, id) {
    const row = db
      .prepare(
        `SELECT id, name, domain, row_count, created_at, updated_at
         FROM ai_datasets WHERE id = ?`
      )
      .get(id) as Record<string, unknown> | undefined;
    return row ? datasetRecord(def, row) : null;
  },
  actions: {
    build_dataset(db, def, _id, input, ctx) {
      ownerOnly(ctx);
      const row = new AiDatasetBuilder(db).buildDataset({
        name: requiredText(input, "name"),
        domain: typeof input.domain === "string" ? input.domain : undefined,
        source: requiredText(input, "source") as DatasetSource,
        chatIds: Array.isArray(input.chat_ids)
          ? input.chat_ids.filter(
              (value): value is string => typeof value === "string"
            )
          : undefined,
        limit: typeof input.limit === "number" ? input.limit : undefined,
      });
      return datasetRecord(def, row as unknown as Record<string, unknown>);
    },
    import_dataset(db, def, _id, input, ctx) {
      ownerOnly(ctx);
      const row = new AiDatasetBuilder(db).importDataset({
        name: requiredText(input, "name"),
        domain: typeof input.domain === "string" ? input.domain : undefined,
        examples: input.examples as unknown as DatasetExample[],
      });
      return datasetRecord(def, row as unknown as Record<string, unknown>);
    },
  },
};

export const MEMORY_MAINTENANCE_ACTIONS: ActionDef[] = [
  {
    name: "wiki_synthesize",
    label: "Synthesize wiki memory",
    target: "collection",
    effect: "external",
    execution: "sync",
    roles: ["owner", "intelligence"],
    confirmation: { required: true, ttlSeconds: 300 },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: { agent_id: { type: "string", minLength: 1 } },
    },
    idempotency: { required: true, ttlSeconds: 300 },
  },
];

export const memoryMaintenanceRuntimeAdapter: RecordAdapter = {
  id: "memory_maintenance_runtime",
  policy: {
    authorize(_operation, _def, ctx) {
      runtimeOperator(ctx);
    },
  },
  actions: {
    wiki_synthesize(_db, _def, _id, input, ctx) {
      const maintenance = runtime().memoryMaintenance;
      return {
        ok: true,
        jobId: maintenance.enqueueWikiSynthesize(
          ctx.tenantId ?? "",
          typeof input.agent_id === "string"
            ? input.agent_id
            : ctx.agentId ?? "intelligence"
        ),
      };
    },
  },
};

export const AUTONOMOUS_RUNTIME_ACTIONS: ActionDef[] = [
  {
    name: "kick",
    label: "Kick autonomous runner",
    target: "collection",
    effect: "external",
    execution: "sync",
    roles: ["owner", "intelligence"],
    confirmation: { required: true, ttlSeconds: 300 },
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    idempotency: { required: true, ttlSeconds: 60 },
  },
];

export const autonomousRuntimeAdapter: RecordAdapter = {
  id: "autonomous_runtime",
  policy: {
    authorize(_operation, _def, ctx) {
      runtimeOperator(ctx);
    },
  },
  actions: {
    kick(_db, _def, _id, _input, ctx) {
      const queue = runtime().queue;
      if (queue.hasPendingOrRunningWorkflow(AUTONOMOUS_RUNNER_ID)) {
        return { ok: true, alreadyRunning: true };
      }
      return {
        ok: true,
        jobId: queue.enqueue({
          workflowId: AUTONOMOUS_RUNNER_ID,
          context: { autonomousTick: true, autoChainTick: 0 },
          priority: 1,
          tenantId: ctx.tenantId,
        }),
      };
    },
  },
};

export const TRAINING_JOB_ACTIONS: ActionDef[] = [
  {
    name: "enqueue",
    label: "Enqueue training",
    description: "Start a managed training job through the live trainer.",
    target: "collection",
    effect: "external",
    execution: "async",
    roles: ["owner"],
    confirmation: { required: true, ttlSeconds: 300 },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["adapter_name", "dataset_id"],
      properties: {
        adapter_name: { type: "string", minLength: 1, maxLength: 120 },
        dataset_id: { type: "string", minLength: 1 },
        domain: { type: "string", maxLength: 120 },
        description: { type: "string", maxLength: 1000 },
        base_model: { type: "string", minLength: 1 },
        epochs: { type: "integer", minimum: 1, maximum: 100 },
        learning_rate: { type: "number", exclusiveMinimum: 0 },
        lora_rank: { type: "integer", minimum: 1, maximum: 1024 },
        backend_id: {
          type: "string",
          minLength: 1,
          maxLength: 64,
          description: "TrainerBackend id (peft_qlora, unsloth_qlora, scratch_budget, …)",
        },
        budget_seconds: {
          type: "integer",
          minimum: 30,
          maximum: 86_400,
          description: "Optional wall-clock budget for Autoresearch scratch/cpt jobs",
        },
      },
    },
    idempotency: { required: true, ttlSeconds: 86_400 },
    timeoutMs: 30_000,
    cancellable: false,
  },
  {
    name: "cancel",
    label: "Cancel training",
    target: "record",
    effect: "destructive",
    execution: "sync",
    roles: ["owner"],
    confirmation: { required: true, ttlSeconds: 300 },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
  },
];

function trainingRecord(def: ObjectTypeDef, row: Record<string, unknown>): RecordRow {
  return record(def, String(row.id), {
    adapter_id: row.adapter_id,
    status: row.status,
    progress: row.progress,
    error: row.error,
    created_at: row.created_at,
    started_at: row.started_at,
    finished_at: row.finished_at,
  });
}

export const trainingJobRuntimeAdapter: RecordAdapter = {
  id: "training_job_runtime",
  policy: {
    authorize(operation, _def, ctx) {
      if (operation === "action") ownerOnly(ctx);
      else requiredUser(ctx);
    },
  },
  list(db, def, query) {
    const result = page(getAiTrainingManager(db as AppDatabase).listJobs(500), query);
    return {
      objectType: def.name,
      records: result.rows.map((row) =>
        trainingRecord(def, row as unknown as Record<string, unknown>)
      ),
      total: result.total,
    };
  },
  get(db, def, id) {
    const row = getAiTrainingManager(db as AppDatabase).getJob(id);
    return row
      ? trainingRecord(def, row as unknown as Record<string, unknown>)
      : null;
  },
  actions: {
    async enqueue(db, _def, _id, input, ctx) {
      requireSharedHostProcessMutate(ctx, "host LLM training jobs");
      const config: TrainingJobConfig = {
        adapterName: requiredText(input, "adapter_name"),
        datasetId: requiredText(input, "dataset_id"),
        domain: typeof input.domain === "string" ? input.domain : undefined,
        description:
          typeof input.description === "string" ? input.description : undefined,
        baseModel:
          typeof input.base_model === "string" ? input.base_model : undefined,
        epochs: typeof input.epochs === "number" ? input.epochs : undefined,
        learningRate:
          typeof input.learning_rate === "number"
            ? input.learning_rate
            : undefined,
        loraRank:
          typeof input.lora_rank === "number" ? input.lora_rank : undefined,
        backendId:
          typeof input.backend_id === "string" ? input.backend_id : undefined,
        budgetSeconds:
          typeof input.budget_seconds === "number"
            ? input.budget_seconds
            : undefined,
      };
      return {
        ok: true,
        jobId: await getAiTrainingManager(db as AppDatabase).startJob(config),
      };
    },
    cancel(db, _def, id, _input, ctx) {
      requireSharedHostProcessMutate(ctx, "host LLM training jobs");
      const training = getAiTrainingManager(db as AppDatabase);
      const current = training.getJob(id);
      if (!current) throw httpError(404, "Training job not found");
      if (current.status !== "pending" && current.status !== "running") {
        throw httpError(409, `Training job cannot be cancelled (status=${current.status})`);
      }
      if (!training.cancelJob()) {
        throw httpError(409, "Training job is not the active trainer job");
      }
      return { ok: true };
    },
  },
};

export const RESEARCH_RUN_ACTIONS: ActionDef[] = [
  {
    name: "create",
    label: "Create research run",
    description: "Create an Autoresearch ResearchRun scaffold in the Workspace DB.",
    target: "collection",
    effect: "write",
    execution: "sync",
    roles: ["owner"],
    confirmation: { required: true, ttlSeconds: 300 },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["name"],
      properties: {
        name: { type: "string", minLength: 1, maxLength: 120 },
        program_skill_id: { type: "string", maxLength: 120 },
        sandbox_root: { type: "string", maxLength: 500 },
        budget_seconds: {
          type: "integer",
          minimum: 30,
          maximum: 86_400,
        },
        metric_name: { type: "string", minLength: 1, maxLength: 64 },
        metric_direction: { type: "string", enum: ["lower", "higher"] },
        notes: { type: "string", maxLength: 2000 },
      },
    },
    idempotency: { required: true, ttlSeconds: 86_400 },
  },
  {
    name: "update_status",
    label: "Update research run status",
    description: "Update ResearchRun status and optional linked training jobs / metrics.",
    target: "record",
    effect: "write",
    execution: "sync",
    roles: ["owner"],
    confirmation: { required: true, ttlSeconds: 300 },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["status"],
      properties: {
        status: {
          type: "string",
          minLength: 1,
          maxLength: 64,
          description: "draft | active | paused | completed | discarded | failed",
        },
        best_metric: { type: ["number", "null"] },
        linked_job_ids: {
          type: "array",
          items: { type: "string", minLength: 1 },
        },
        finished: { type: "boolean" },
      },
    },
    idempotency: { required: true, ttlSeconds: 86_400 },
  },
];

function researchRunRecord(def: ObjectTypeDef, row: ResearchRunRow): RecordRow {
  return record(def, row.id, {
    name: row.name,
    status: row.status,
    program_skill_id: row.program_skill_id,
    sandbox_root: row.sandbox_root,
    budget_seconds: row.budget_seconds,
    metric_name: row.metric_name,
    metric_direction: row.metric_direction,
    best_metric: row.best_metric,
    linked_job_ids_json: row.linked_job_ids_json,
    artifact_paths_json: row.artifact_paths_json,
    iterations_json: row.iterations_json,
    notes: row.notes,
    created_at: row.created_at,
    updated_at: row.updated_at,
    finished_at: row.finished_at,
  });
}

export const researchRunRuntimeAdapter: RecordAdapter = {
  id: "research_run_runtime",
  policy: {
    authorize(operation, _def, ctx) {
      if (operation === "action") ownerOnly(ctx);
      else requiredUser(ctx);
    },
  },
  list(db, def, query) {
    const result = page(listResearchRuns(db as AppDatabase, 500), query);
    return {
      objectType: def.name,
      records: result.rows.map((row) => researchRunRecord(def, row)),
      total: result.total,
    };
  },
  get(db, def, id) {
    const row = getResearchRun(db as AppDatabase, id);
    return row ? researchRunRecord(def, row) : null;
  },
  actions: {
    create(db, def, _id, input, ctx) {
      ownerOnly(ctx);
      const row = createResearchRun(db as AppDatabase, {
        name: requiredText(input, "name"),
        programSkillId:
          typeof input.program_skill_id === "string"
            ? input.program_skill_id
            : undefined,
        sandboxRoot:
          typeof input.sandbox_root === "string" ? input.sandbox_root : undefined,
        budgetSeconds:
          typeof input.budget_seconds === "number"
            ? input.budget_seconds
            : undefined,
        metricName:
          typeof input.metric_name === "string" ? input.metric_name : undefined,
        metricDirection:
          input.metric_direction === "higher" || input.metric_direction === "lower"
            ? input.metric_direction
            : undefined,
        notes: typeof input.notes === "string" ? input.notes : undefined,
      });
      return researchRunRecord(def, row);
    },
    update_status(db, def, id, input, ctx) {
      ownerOnly(ctx);
      const status = requiredText(input, "status");
      const linkedJobIds = Array.isArray(input.linked_job_ids)
        ? input.linked_job_ids.filter(
            (value): value is string => typeof value === "string"
          )
        : undefined;
      const patch: {
        bestMetric?: number | null;
        linkedJobIds?: string[];
        finished?: boolean;
      } = {};
      if (input.best_metric === null || typeof input.best_metric === "number") {
        patch.bestMetric = input.best_metric as number | null;
      }
      if (linkedJobIds) patch.linkedJobIds = linkedJobIds;
      if (input.finished === true) patch.finished = true;
      const row = updateResearchRunStatus(db as AppDatabase, id, status, patch);
      if (!row) throw httpError(404, "Research run not found");
      return researchRunRecord(def, row);
    },
  },
};

export const INFERENCE_RUNTIME_ACTIONS: ActionDef[] = [
  {
    name: "run_inference",
    label: "Run inference",
    description: "Run metered inference through endpoint admission and credit policy.",
    target: "collection",
    effect: "external",
    execution: "async",
    roles: ["owner", "intelligence"],
    confirmation: { required: true, ttlSeconds: 300 },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["endpoint_id", "messages"],
      properties: {
        endpoint_id: { type: "string", minLength: 1 },
        messages: {
          type: "array",
          minItems: 1,
          maxItems: 200,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["role", "content"],
            properties: {
              role: {
                type: "string",
                enum: ["system", "user", "assistant", "tool"],
              },
              content: { type: "string" },
            },
          },
        },
        sampling: { type: "object" },
        priority: { type: "integer", minimum: -100, maximum: 100 },
      },
    },
    timeoutMs: 300_000,
    cancellable: true,
  },
];

export const inferenceRuntimeAdapter: RecordAdapter = {
  id: "inference_runtime",
  policy: {
    authorize(_operation, _def, ctx) {
      runtimeOperator(ctx);
    },
  },
  actions: {
    run_inference(_db, _def, _id, input, ctx) {
      runtimeOperator(ctx);
      const active = runtime();
      const base = active.llm.getSamplingParams();
      const sampling: AgentSampling = {
        ...base,
        ...(input.sampling && typeof input.sampling === "object"
          ? input.sampling
          : {}),
      } as AgentSampling;
      const rawMessages = Array.isArray(input.messages) ? input.messages : [];
      const messages: AgentMessage[] = rawMessages.map((value) => {
        const item = value as Record<string, unknown>;
        return {
          role: item.role as AgentMessage["role"],
          content: String(item.content ?? ""),
        };
      });
      return runRemoteInference(getCloudDb(), active.llm as LlmManager, {
        endpointId: requiredText(input, "endpoint_id"),
        buyerUserId: requiredUser(ctx),
        buyerTenantId:
          ctx.tenantId ?? (() => { throw httpError(401, "Tenant required"); })(),
        messages,
        sampling,
        priority: typeof input.priority === "number" ? input.priority : undefined,
      }).then((content) => ({ ok: true, content }));
    },
  },
};

export const INTEGRATION_RUNTIME_ACTIONS: ActionDef[] = [
  {
    name: "sync",
    label: "Sync integration",
    description: "Request a sync through the configured provider connector.",
    target: "record",
    effect: "external",
    execution: "async",
    roles: ["owner"],
    confirmation: { required: true, ttlSeconds: 300 },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
    idempotency: { required: true, ttlSeconds: 300 },
    timeoutMs: 60_000,
    cancellable: false,
  },
];

const githubIntegrationRoles: ActionDef["roles"] = [
  "editor",
  "owner",
  "intelligence",
];

export const GITHUB_INTEGRATION_ACTIONS: ActionDef[] = [
  {
    name: "status",
    label: "Status",
    description: "Read Vault GitHub Connect status.",
    target: "collection",
    effect: "read",
    execution: "sync",
    roles: githubIntegrationRoles,
    confirmation: { required: false },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
  },
  {
    name: "start_connect",
    label: "Start Connect",
    description:
      "Start Vault GitHub Connect OAuth and return the authorize URL for browser redirect.",
    target: "collection",
    effect: "external",
    execution: "sync",
    roles: githubIntegrationRoles,
    confirmation: { required: true, ttlSeconds: 300 },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
    idempotency: { required: true, ttlSeconds: 300 },
  },
  {
    name: "disconnect",
    label: "Disconnect",
    description: "Clear Vault GitHub Connect tokens.",
    target: "collection",
    effect: "destructive",
    execution: "sync",
    roles: githubIntegrationRoles,
    confirmation: { required: true, ttlSeconds: 300 },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
    idempotency: { required: true, ttlSeconds: 300 },
  },
];

export const githubIntegrationAdapter: RecordAdapter = {
  id: "github_integration_service",
  actions: {
    status(_db, _def, _id, _input, ctx) {
      const userId = requiredUser(ctx);
      return githubProjectsStatus(getUserDb(userId), userId);
    },
    start_connect(_db, _def, _id, input, ctx) {
      try {
        const returnPath =
          typeof input?.returnPath === 'string'
            ? input.returnPath
            : typeof input?.return_path === 'string'
              ? input.return_path
              : undefined;
        return beginGithubIntegrationConnect(requiredUser(ctx), { returnPath });
      } catch (err) {
        const e = err as { status?: number; message?: string };
        if (typeof e?.status === "number" && e.status >= 400) {
          throw httpError(e.status, e.message ?? String(err));
        }
        throw err;
      }
    },
    disconnect(_db, _def, _id, _input, ctx) {
      const userId = requiredUser(ctx);
      clearGithubProjectsToken(getUserDb(userId), userId);
      return { ok: true };
    },
  },
};

function integrationStatus(
  db: AppDatabase,
  kind: IntegrationKind
): { connected: boolean; lastSyncAt: string | null } {
  const names =
    kind === "calendar"
      ? ["google_calendar_oauth"]
      : ["gmail_oauth", "imap_credentials"];
  const placeholders = names.map(() => "?").join(",");
  try {
    const row = db
      .prepare(
        `SELECT created_at FROM ai_secrets
         WHERE name IN (${placeholders}) ORDER BY created_at DESC LIMIT 1`
      )
      .get(...names) as { created_at: string } | undefined;
    return { connected: Boolean(row), lastSyncAt: row?.created_at ?? null };
  } catch {
    return { connected: false, lastSyncAt: null };
  }
}

export const integrationRuntimeAdapter: RecordAdapter = {
  id: "integration_runtime",
  policy: {
    authorize(operation, _def, ctx) {
      if (operation === "action") ownerOnly(ctx);
      else requiredUser(ctx);
    },
  },
  list(db, def, query) {
    const rows = (["calendar", "email"] as const).map((kind) => {
      const status = integrationStatus(db, kind);
      return record(def, kind, {
        kind,
        connected: status.connected,
        last_sync_at: status.lastSyncAt,
      });
    });
    const result = page(rows, query);
    return { objectType: def.name, records: result.rows, total: result.total };
  },
  get(db, def, id) {
    if (id !== "calendar" && id !== "email") return null;
    const status = integrationStatus(db, id);
    return record(def, id, {
      kind: id,
      connected: status.connected,
      last_sync_at: status.lastSyncAt,
    });
  },
  actions: {
    async sync(db, _def, id, _input, ctx) {
      ownerOnly(ctx);
      if (id !== "calendar" && id !== "email") {
        throw httpError(404, "Integration not found");
      }
      const status = integrationStatus(db, id);
      if (!status.connected) throw httpError(400, `${id} integration is not connected`);
      return runtime().syncIntegration({ db, kind: id, context: ctx });
    },
  },
};

export const runtimeAdapters = [
  chatSessionRuntimeAdapter,
  chatMessageRuntimeAdapter,
  modelAdapterRuntimeAdapter,
  embeddingRuntimeAdapter,
  capabilityIndexRuntimeAdapter,
  intelligenceSettingsRuntimeAdapter,
  promptFlowRuntimeAdapter,
  vaultSecretRuntimeAdapter,
  providerCredentialRuntimeAdapter,
  modelRuntimeAdapter,
  promptQueueRuntimeAdapter,
  datasetRuntimeAdapter,
  memoryMaintenanceRuntimeAdapter,
  autonomousRuntimeAdapter,
  trainingJobRuntimeAdapter,
  researchRunRuntimeAdapter,
  inferenceRuntimeAdapter,
  integrationRuntimeAdapter,
  githubIntegrationAdapter,
] as const;

export const runtimeAdapterRegistrations = [
  {
    objectType: "ChatSession",
    adapterId: "chat_session_runtime",
    database: "tenant",
    operations: ["list", "get", "create", "delete"],
    fields: ["id", "title", "agent_id", "turn_state", "created_at", "updated_at"],
    // Chat turn streaming remains on the authorized SSE protocol endpoint and
    // is not declared as a Record action.
    actions: CHAT_SESSION_ACTIONS,
  },
  {
    objectType: "ChatMessage",
    adapterId: "chat_message_runtime",
    database: "tenant",
    operations: ["list", "get", "create", "delete"],
    fields: ["id", "chat_id", "role", "content", "created_at"],
    actions: [],
  },
  {
    objectType: "ModelAdapter",
    adapterId: "model_adapter_runtime",
    database: "tenant",
    operations: ["list", "get", "create", "update", "delete"],
    fields: [
      "id",
      "name",
      "path",
      "description",
      "domain",
      "enabled",
      "default_scale",
      "created_at",
      "updated_at",
    ],
    actions: [],
  },
  {
    objectType: "EmbeddingRuntime",
    adapterId: "embedding_runtime",
    database: "tenant",
    operations: ["list", "get"],
    fields: [
      "id",
      "enabled",
      "enabled_override",
      "state",
      "health_ok",
      "pid",
      "port",
      "error",
    ],
    actions: EMBEDDING_RUNTIME_ACTIONS,
  },
  {
    objectType: "CapabilityIndex",
    adapterId: "capability_index_runtime",
    database: "tenant",
    operations: ["list", "get"],
    fields: ["id", "index_rows"],
    actions: CAPABILITY_INDEX_ACTIONS,
  },
  {
    objectType: "IntelligenceSettings",
    adapterId: "intelligence_settings_runtime",
    database: "tenant",
    operations: ["list", "get", "update"],
    fields: [
      "id",
      "active_model_path",
      "ctx_size",
      "gpu_layers",
      "port",
      "flash_attn",
      "threads",
      "batch_size",
      "ubatch_size",
      "parallel",
      "jinja",
      "extra_args",
      "auto_start",
      "temperature",
      "top_p",
      "top_k",
      "min_p",
      "repeat_penalty",
      "presence_penalty",
      "frequency_penalty",
      "max_tokens",
      "seed",
      "system_prompt",
      "enable_thinking",
      "thinking_efficiency",
      "native_tools",
      "memory_mode",
    ],
    actions: [],
  },
  {
    objectType: "PromptFlow",
    adapterId: "prompt_flow_runtime",
    database: "tenant",
    operations: ["list", "get", "update"],
    fields: ["id", "agent_id", "config", "assembled"],
    actions: [],
  },
  {
    objectType: "VaultSecret",
    adapterId: "vault_secret_runtime",
    database: "tenant",
    operations: ["list", "get", "create", "delete"],
    fields: ["id", "name", "value", "masked", "created_at", "agent_id", "owner_kind"],
    actions: [],
  },
  {
    objectType: "ProviderCredential",
    adapterId: "provider_credential_runtime",
    database: "tenant",
    operations: ["list", "get", "create", "delete"],
    fields: [
      "id",
      "agent_id",
      "kind",
      "provider",
      "label",
      "api_key",
      "display_name",
      "email",
      "scopes",
      "status",
      "masked_token",
      "created_at",
      "updated_at",
    ],
    actions: [],
  },
  {
    objectType: "ModelRuntime",
    adapterId: "model_runtime",
    database: "tenant",
    operations: ["list", "get"],
    fields: ["id", "state", "health_ok", "pid", "port", "ctx_size", "error"],
    actions: MODEL_RUNTIME_ACTIONS,
  },
  {
    objectType: "PromptQueueJob",
    adapterId: "prompt_queue_runtime",
    database: "tenant",
    operations: ["list", "get"],
    fields: [
      "id",
      "status",
      "priority",
      "workflow_id",
      "prompt",
      "error",
      "created_at",
      "started_at",
      "finished_at",
    ],
    actions: PROMPT_QUEUE_ACTIONS,
  },
  {
    objectType: "Dataset",
    adapterId: "dataset_runtime",
    database: "tenant",
    operations: ["list", "get"],
    fields: ["id", "name", "domain", "row_count", "created_at", "updated_at"],
    actions: DATASET_ACTIONS,
  },
  {
    objectType: "MemoryMaintenance",
    adapterId: "memory_maintenance_runtime",
    database: "tenant",
    operations: [],
    fields: ["id"],
    actions: MEMORY_MAINTENANCE_ACTIONS,
  },
  {
    objectType: "AutonomousRuntime",
    adapterId: "autonomous_runtime",
    database: "tenant",
    operations: [],
    fields: ["id"],
    actions: AUTONOMOUS_RUNTIME_ACTIONS,
  },
  {
    objectType: "TrainingJob",
    adapterId: "training_job_runtime",
    database: "tenant",
    operations: ["list", "get"],
    fields: [
      "id",
      "adapter_id",
      "status",
      "progress",
      "error",
      "created_at",
      "started_at",
      "finished_at",
    ],
    actions: TRAINING_JOB_ACTIONS,
  },
  {
    objectType: "ResearchRun",
    adapterId: "research_run_runtime",
    database: "tenant",
    operations: ["list", "get"],
    fields: [
      "id",
      "name",
      "status",
      "program_skill_id",
      "sandbox_root",
      "budget_seconds",
      "metric_name",
      "metric_direction",
      "best_metric",
      "linked_job_ids_json",
      "artifact_paths_json",
      "iterations_json",
      "notes",
      "created_at",
      "updated_at",
      "finished_at",
    ],
    actions: RESEARCH_RUN_ACTIONS,
  },
  {
    objectType: "InferenceRuntime",
    adapterId: "inference_runtime",
    database: "cloud",
    operations: [],
    fields: ["id"],
    actions: INFERENCE_RUNTIME_ACTIONS,
  },
  {
    objectType: "IntegrationRuntime",
    adapterId: "integration_runtime",
    database: "tenant",
    operations: ["list", "get"],
    fields: ["id", "kind", "connected", "last_sync_at"],
    actions: INTEGRATION_RUNTIME_ACTIONS,
  },
  {
    objectType: "GithubIntegration",
    adapterId: "github_integration_service",
    database: "tenant",
    operations: [],
    fields: ["id", "connected", "login", "configured"],
    actions: GITHUB_INTEGRATION_ACTIONS,
  },
] as const;
