import {
  clearActiveTenant,
  clearSessionToken,
  readSessionToken,
  readTenantId,
  writeSessionToken,
  writeTenantId,
} from "./lib/storage-keys";
import {
  createRecordApi,
  deleteRecordApi,
  fetchRecord,
  fetchRecords,
  runRecordActionApi,
  updateRecordApi,
  waitForOperationRun,
  type RecordRowClient,
} from "./lib/object-types-api";
import { randomId } from "./lib/random-id";

const API_BASE = "/api";

/** Session token in localStorage/query is dev-only; production relies on HttpOnly cookies. */
const allowSessionTokenFallback =
  import.meta.env.DEV || import.meta.env.VITE_ALLOW_SESSION_TOKEN === "true";

function withSessionQuery(path: string, sessionToken: string | null): string {
  if (!allowSessionTokenFallback || !sessionToken) return path;
  const sep = path.includes("?") ? "&" : "?";
  return `${path}${sep}session=${encodeURIComponent(sessionToken)}`;
}

/** Keep OperationRun GET on the workspace tenant even if X-Tenant-Id is dropped. */
export function withActiveTenantQuery(path: string, tenantId = getActiveTenantId()): string {
  if (!tenantId || /(?:^|[?&])tenantId=/.test(path)) return path;
  const sep = path.includes("?") ? "&" : "?";
  return `${path}${sep}tenantId=${encodeURIComponent(tenantId)}`;
}

export function getActiveTenantId(): string | null {
  try {
    return readTenantId();
  } catch {
    return null;
  }
}

export function setActiveTenantId(tenantId: string): void {
  writeTenantId(tenantId);
}

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;
  retryable: boolean;

  constructor(
    status: number,
    message: string,
    opts: { code?: string; details?: unknown; retryable?: boolean } = {}
  ) {
    super(message);
    this.status = status;
    this.code = opts.code;
    this.details = opts.details;
    this.retryable = opts.retryable ?? false;
  }
}

/** True for 401/403 or common auth failure messages (skip noisy load toasts). */
export function isUnauthorizedError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return err.status === 401 || err.status === 403;
  }
  if (err instanceof Error) {
    const m = err.message.toLowerCase();
    return (
      m.includes("unauthorized") ||
      m.includes("authentication required") ||
      m.includes("not authenticated") ||
      m.includes("sign in")
    );
  }
  return false;
}

function nonEmptyErrorText(value: unknown, fallback: string): string {
  if (typeof value === "string" && value.trim()) return value.trim();
  return fallback;
}

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const tenantId = getActiveTenantId();
  const { headers: callerHeaders, ...rest } = options ?? {};
  const headers = new Headers(callerHeaders);
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (tenantId && !headers.has("X-Tenant-Id")) {
    headers.set("X-Tenant-Id", tenantId);
  }
  const sessionToken = allowSessionTokenFallback ? readSessionToken() : null;
  if (sessionToken && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${sessionToken}`);
  }
  if (sessionToken && !headers.has("X-Godmode-Session")) {
    headers.set("X-Godmode-Session", sessionToken);
  }
  const apiPath = withActiveTenantQuery(withSessionQuery(path, sessionToken));
  const res = await fetch(`${API_BASE}${apiPath}`, {
    credentials: "include",
    headers,
    ...rest,
  });
  if (!res.ok) {
    if (res.status === 401) clearSessionToken();
    const fallback = res.statusText.trim() || `Request failed (${res.status})`;
    const payload = await res.json().catch(() => null);
    const error =
      payload && typeof payload === "object"
        ? (payload as { error?: unknown }).error
        : undefined;
    if (error && typeof error === "object") {
      const structured = error as {
        code?: string;
        message?: string;
        details?: unknown;
        retryable?: boolean;
      };
      throw new ApiError(res.status, nonEmptyErrorText(structured.message, fallback), {
        code: structured.code,
        details: structured.details,
        retryable: structured.retryable,
      });
    }
    throw new ApiError(res.status, nonEmptyErrorText(error, fallback));
  }
  return (await res.json()) as T;
}

function rowDto<T>(row: RecordRowClient): T {
  return { id: row.id, ...row.data } as T;
}

async function createDto<T>(
  objectType: string,
  data: Record<string, unknown>,
  opts?: { agentId?: string }
): Promise<T> {
  return rowDto<T>(await createRecordApi(objectType, data, opts));
}

async function updateDto<T>(
  objectType: string,
  id: string,
  data: Record<string, unknown>,
  opts?: { agentId?: string }
): Promise<T> {
  return rowDto<T>(await updateRecordApi(objectType, id, data, undefined, opts));
}

async function deleteDto(
  objectType: string,
  id: string,
  opts?: { agentId?: string }
): Promise<{ ok: boolean }> {
  await deleteRecordApi(objectType, id, undefined, opts);
  return { ok: true };
}

async function actionDto<T>(
  objectType: string,
  action: string,
  input: Record<string, unknown>,
  id?: string,
  confirmed = false,
  opts?: { agentId?: string }
): Promise<T> {
  const result = await runRecordActionApi(objectType, action, input, {
    id,
    confirmed,
    idempotencyKey: randomId(),
    agentId: opts?.agentId,
  });
  if (
    result &&
    typeof result === "object" &&
    "status" in result &&
    result.status === "accepted" &&
    "operationRunId" in result &&
    typeof result.operationRunId === "string"
  ) {
    const run = await waitForOperationRun(result.operationRunId);
    if (run.status === "failed") {
      throw new ApiError(
        500,
        (typeof run.errorMessage === "string" && run.errorMessage.trim()) ||
          "Kernel action failed",
        {
          code: run.errorCode,
        }
      );
    }
    return run.result as T;
  }
  return result as T;
}

export interface SessionStatus {
  bridge: boolean;
  dtc: boolean;
  chartHost: boolean;
  chartHostProcess?: boolean;
  platformControl?: boolean;
  fileTail?: boolean;
  queueDepth?: number;
  lastPing?: { value: string };
  masterChartSymbol?: string | null;
}

export interface JournalEntry {
  id: string;
  playbook_id?: string;
  symbol: string;
  side: string;
  qty: number;
  price: number;
  pnl?: number;
  fill_time?: string;
  created_at: string;
}

export interface BacktestRun {
  id: string;
  playbook_id: string;
  sweep_id: string | null;
  spec_json: string;
  params_override_json: string | null;
  chart_number: number | null;
  study_id: number | null;
  status: string;
  step: string | null;
  message: string | null;
  symbol: string | null;
  start_date: string | null;
  end_date: string | null;
  total_trades: number | null;
  win_rate: number | null;
  net_pnl: number | null;
  profit_factor: number | null;
  max_drawdown: number | null;
  expectancy: number | null;
  trade_account: string | null;
  replay_mode: string | null;
  charts_to_replay: string | null;
  replay_speed: number | null;
  days_to_load: number | null;
  processing_step_seconds: number | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BacktestTrade {
  id: string;
  run_id: string;
  trade_index: number;
  symbol: string | null;
  trade_account: string | null;
  entry_price: number | null;
  exit_price: number | null;
  quantity: number | null;
  side: number | null;
  pnl: number | null;
  max_adverse: number | null;
  max_favorable: number | null;
  entry_ts: string | null;
  exit_ts: string | null;
  internal_order_id: number | null;
}

export type ReplayModeOption = "accurate" | "every_tick";
export type ChartsToReplayOption =
  | "auto"
  | "single"
  | "all_chartbook"
  | "same_link_number";

export interface SweepParamAxis {
  signalId: string;
  paramKey: string;
  values: number[];
}

export interface ScChart {
  chartbook_key?: string;
  chart_number: number;
  name: string;
  symbol: string | null;
  include_in_backtest: number;
  last_seen_at: string;
}

export const fetchScCharts = () =>
  api<{
    charts: ScChart[];
    configured: number[];
    chartbooks?: Array<{ chartbookKey: string; name: string; path: string }>;
    backtestChartbookKey?: string;
  }>("/sc-charts");
export const fetchBacktests = () => api<BacktestRun[]>("/backtests");
export const fetchBacktestDetail = (id: string) =>
  api<{ run: BacktestRun; trades: BacktestTrade[] }>(`/backtests/${id}`);
export const fetchSweepRuns = (sweepId: string) =>
  api<BacktestRun[]>(`/backtests/sweep/${sweepId}`);

export interface StudySettingsReloadStatus {
  reloadRequired: boolean;
}

export interface SetupPhaseRow {
  id: number;
  playbookId: string;
  chartNumber?: number;
  phase: string;
  detail?: string;
  scTs?: string;
  createdAt: string;
}

export interface OrderLifecycleRow {
  id: number;
  playbookId: string;
  chartNumber?: number;
  event: string;
  internalOrderId?: number;
  side?: string;
  qty?: number;
  price?: number;
  status?: string;
  scTs?: string;
  createdAt: string;
}

export const fetchStudySettingsReloadStatus = () =>
  api<StudySettingsReloadStatus>("/study-settings/reload-status");

export const fetchSetupPhases = (playbookId?: string, limit = 100) =>
  api<SetupPhaseRow[]>(
    `/setup-phases?limit=${limit}${playbookId ? `&playbookId=${encodeURIComponent(playbookId)}` : ""}`
  );

export const fetchOrderLifecycle = (playbookId?: string, limit = 100) =>
  api<OrderLifecycleRow[]>(
    `/order-lifecycle?limit=${limit}${playbookId ? `&playbookId=${encodeURIComponent(playbookId)}` : ""}`
  );

/* ------------------------------- Intelligence ------------------------------- */

export interface AiModel {
  id: string;
  name: string;
  path: string;
  sizeBytes: number;
  mmprojPath: string | null;
  isMmproj: boolean;
  isMultimodal: boolean;
}

export interface AiStatus {
  state: "stopped" | "starting" | "running" | "error" | "stopping";
  pid: number | null;
  modelPath: string | null;
  modelName: string | null;
  mmprojPath: string | null;
  port: number;
  host: string;
  ctxSize: number;
  gpuLayers: number;
  healthOk: boolean;
  tokensPerSecond: number | null;
  logs: string[];
  error: string | null;
  startedAt: string | null;
}

export interface AiSettings {
  // read-only environment
  llamaServerBin: string;
  modelDirs: string;
  host: string;
  // server launch flags
  activeModelPath: string;
  ctxSize: number;
  gpuLayers: number;
  port: number;
  flashAttn: string;
  threads: number;
  batchSize: number;
  ubatchSize: number;
  parallel: number;
  jinja: boolean;
  autoStart: boolean;
  // sampling / generation
  temperature: number;
  topP: number;
  topK: number;
  minP: number;
  repeatPenalty: number;
  presencePenalty: number;
  frequencyPenalty: number;
  maxTokens: number;
  seed: number;
  // prompt / gemma4
  systemPrompt: string;
  enableThinking: boolean;
  thinkingEfficiency: "normal" | "low";
  nativeTools: boolean;
  // memory engine
  memoryMode: "approval" | "auto";
}

export type PromptSectionId =
  | "profile"
  | "user"
  | "base"
  | "rules"
  | "memory"
  | "skills"
  | "tools"
  | "platform"
  | "mcp"
  | "mentions"
  | "chatHistory"
  | "userMessage"
  | "final";

export interface AiAssembledSection {
  id: PromptSectionId;
  label: string;
  enabled: boolean;
  included: boolean;
  preview: string;
  charCount: number;
  inSystemPrompt: boolean;
}

export interface AiPromptFlowConfig {
  /** Cursor-parity section order version (bridge migrates older configs). */
  promptFlowVersion?: number;
  sections: Array<{ id: PromptSectionId; enabled: boolean; order: number }>;
  positions?: Record<string, { x: number; y: number }>;
  viewport?: { x: number; y: number; zoom: number };
}

export interface AiAssembledPrompt {
  systemPrompt: string;
  sections: AiAssembledSection[];
  omitted: string[];
  estimatedChars: number;
}

export interface AiMemory {
  id: string;
  scope: "global" | "chat";
  chat_id: string | null;
  agent_id: string | null;
  text: string;
  category: string | null;
  source: string;
  enabled: number;
  status: "active" | "pending";
  created_at: string;
  updated_at: string;
  embedding_model?: string | null;
  embedding_dim?: number | null;
  valid_from?: string | null;
  valid_until?: string | null;
  /** 1 when a vector embedding exists; FTS may still index without it. */
  has_embedding?: number;
}

export interface AiArtifact {
  id: string;
  agent_id: string;
  name: string;
  kind: string;
  mime_type: string | null;
  path: string;
  size_bytes: number;
  description: string | null;
  source: string;
  created_at: string;
  updated_at: string;
  /** 1 when DB content column is populated. */
  has_content?: number;
}

export interface AiRule {
  id: string;
  description: string;
  body: string;
  alwaysApply: boolean;
  globs: string[];
  departments: string[];
  priority: number;
  enabled: boolean;
  /** Reflection drafts start as pending until approved. */
  status?: "active" | "pending";
  /** Owner agent id (present on DB-backed list rows). */
  agentId?: string;
  version?: number;
  updatedAt?: string;
  /** Plugin id, `__cursor_workspace__`, or null/undefined for native. */
  sourcePluginId?: string | null;
  /** True when edited in GodMode (workspace import will not overwrite). */
  userEdited?: boolean;
}

export interface AiSkill {
  id: string;
  name: string;
  description: string;
  tools: string[];
  departments: string[];
  enabled: boolean;
  /** Reflection drafts start as pending until approved. */
  status?: "active" | "pending";
  body?: string;
  /** Owner agent id (present on DB-backed list rows). */
  agentId?: string;
  version?: number;
  updatedAt?: string;
  sourcePluginId?: string | null;
  userEdited?: boolean;
}

export interface AiChatCommand {
  name: string;
  usage: string;
  description: string;
  runsOn: "client" | "server";
}

export interface AiToolDef {
  name: string;
  description: string;
  mode: "auto" | "confirm";
  category?: string;
  departments?: string[];
  write?: boolean;
}

export interface AiInspect {
  systemPrompt: string;
  defaultSystemPrompt: string;
  sampling: {
    temperature: number;
    topP: number;
    topK: number;
    minP: number;
    repeatPenalty: number;
    presencePenalty: number;
    frequencyPenalty: number;
    maxTokens: number;
    seed: number;
  };
  launch: { bin: string; args: string[] } | null;
  tools: AiToolDef[];
  toolsNote: string;
  sections?: AiAssembledSection[];
  omitted?: string[];
  estimatedChars?: number;
  lastRequest: {
    at: string;
    systemPrompt: string;
    sampling: AiInspect["sampling"];
    endpoint: string;
    messages: Array<{ role: string; preview: string; images: number }>;
    sections?: AiAssembledSection[];
    omitted?: string[];
  } | null;
}

export interface AiChatTurnState {
  status: "idle" | "running" | "resuming" | "interrupted_failed";
  userMessageId?: string;
  agentId?: string;
}

export interface AiChat {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  turn_state?: AiChatTurnState | null;
}

export interface AiStoredMessage {
  id: string;
  chat_id: string;
  role: "user" | "assistant";
  content: {
    text?: string;
    images?: string[];
    content?: string;
    thinking?: string | null;
    answer?: string;
    /** Cursor-style structured parts (tools/thinking/todos/text) for replay. */
    parts?: unknown[];
  };
  created_at: string;
}

export const fetchAiModels = () => api<{ models: AiModel[] }>("/ai/models");
export const fetchAiStatus = () => api<AiStatus>("/ai/status");
export const fetchAiSettings = () => api<AiSettings>("/ai/settings");
export const fetchAiInspect = (opts?: { pathname?: string; agentId?: string }) => {
  const params = new URLSearchParams();
  if (opts?.pathname) params.set("pathname", opts.pathname);
  if (opts?.agentId) params.set("agentId", opts.agentId);
  const qs = params.toString();
  return api<AiInspect>(qs ? `/ai/inspect?${qs}` : "/ai/inspect");
};

export const fetchAiPromptFlow = (agentId?: string) => {
  const qs = agentId ? `?agentId=${encodeURIComponent(agentId)}` : "";
  return api<{ config: AiPromptFlowConfig; assembled: AiAssembledPrompt }>(
    `/ai/prompt-flow${qs}`
  );
};

export const updateAiPromptFlow = (config: AiPromptFlowConfig, agentId?: string) =>
  updateDto<{ config: AiPromptFlowConfig; assembled: AiAssembledPrompt }>(
    "PromptFlow",
    "default",
    { config, agent_id: agentId ?? "intelligence" }
  );

export const fetchAiMemories = (
  chatId?: string,
  agentId?: string,
  status?: "active" | "pending"
) => {
  const params = new URLSearchParams();
  if (chatId) params.set("chatId", chatId);
  if (agentId) params.set("agentId", agentId);
  if (status) params.set("status", status);
  const qs = params.toString();
  return api<AiMemory[]>(qs ? `/ai/memories?${qs}` : "/ai/memories");
};

export const approveAiMemory = (id: string) =>
  actionDto<RecordRowClient>("Memory", "approve", {}, id, true).then(rowDto<AiMemory>);

export const createAiMemory = (body: {
  text: string;
  scope?: "global" | "chat";
  chatId?: string;
  category?: string;
  agentId?: string;
}) =>
  createDto<AiMemory>(
    "Memory",
    {
      // Ownership via ?agentId= scope, not a writable Memory field.
      text: body.text,
      scope: body.scope,
      chat_id: body.chatId,
      category: body.category,
    },
    { agentId: body.agentId }
  );

export const updateAiMemory = (
  id: string,
  patch: { text?: string; enabled?: boolean; category?: string }
) =>
  updateDto<AiMemory>("Memory", id, patch);

export const deleteAiMemory = (id: string) =>
  deleteDto("Memory", id);

export const fetchAiRules = (agentId?: string) =>
  api<{ rules: AiRule[] }>(
    agentId ? `/ai/rules?agentId=${encodeURIComponent(agentId)}` : "/ai/rules"
  );

export const updateAiRuleState = (
  id: string,
  patch: { enabled?: boolean; priorityOverride?: number | null; agentId?: string }
) => {
  return updateDto<AiRule>(
    "Rule",
    id,
    {
      // Ownership via ?agentId= scope, not a writable Rule field.
      enabled: patch.enabled,
      priority: patch.priorityOverride,
    },
    { agentId: patch.agentId }
  ).then((rule) => ({ rules: [rule] }));
};

export const approveAiRule = (id: string, agentId?: string) => {
  return actionDto<RecordRowClient>(
    "Rule",
    "approve",
    {},
    id,
    true,
    { agentId }
  ).then((row) => ({ rules: [rowDto<AiRule>(row)] }));
};

export const rejectAiRule = (id: string, agentId?: string) => {
  return actionDto<{ ok: boolean }>(
    "Rule",
    "reject",
    {},
    id,
    true,
    { agentId }
  ).then(() => ({ ok: true, rules: [] }));
};

export const createAiRule = (body: {
  description: string;
  body: string;
  alwaysApply?: boolean;
  agentId?: string;
}) =>
  createDto<AiRule>(
    "Rule",
    {
      description: body.description,
      body: body.body,
      always_apply: body.alwaysApply ?? true,
      status: "active",
    },
    { agentId: body.agentId }
  );

export const updateAiRuleContent = (
  id: string,
  patch: {
    description?: string;
    body?: string;
    alwaysApply?: boolean;
    agentId?: string;
  }
) =>
  updateDto<AiRule>(
    "Rule",
    id,
    {
      description: patch.description,
      body: patch.body,
      always_apply: patch.alwaysApply,
    },
    { agentId: patch.agentId }
  );

export const deleteAiRule = (id: string, agentId?: string) =>
  deleteDto("Rule", id, { agentId });

export const fetchAiSkills = (includeBody?: boolean, agentId?: string) => {
  const params = new URLSearchParams();
  if (includeBody) params.set("body", "1");
  if (agentId) params.set("agentId", agentId);
  const qs = params.toString();
  return api<{ skills: AiSkill[] }>(qs ? `/ai/skills?${qs}` : "/ai/skills");
};

export const updateAiSkillState = (
  id: string,
  enabled: boolean,
  agentId?: string
) => {
  // Ownership via ?agentId= scope, not a writable Skill field.
  return updateDto<AiSkill>("Skill", id, { enabled }, { agentId }).then(
    (skill) => ({
      skills: [skill],
    })
  );
};

export const approveAiSkill = (id: string, agentId?: string) => {
  return actionDto<RecordRowClient>(
    "Skill",
    "approve",
    {},
    id,
    true,
    { agentId }
  ).then((row) => ({ skills: [rowDto<AiSkill>(row)] }));
};

export const rejectAiSkill = (id: string, agentId?: string) => {
  return actionDto<{ ok: boolean }>(
    "Skill",
    "reject",
    {},
    id,
    true,
    { agentId }
  ).then(() => ({ ok: true, skills: [] }));
};

export const createAiSkill = (body: {
  name: string;
  description: string;
  body: string;
  agentId?: string;
}) =>
  createDto<AiSkill>(
    "Skill",
    {
      name: body.name,
      description: body.description,
      body: body.body,
      status: "active",
    },
    { agentId: body.agentId }
  );

export const updateAiSkillContent = (
  id: string,
  patch: {
    name?: string;
    description?: string;
    body?: string;
    agentId?: string;
  }
) =>
  updateDto<AiSkill>(
    "Skill",
    id,
    {
      name: patch.name,
      description: patch.description,
      body: patch.body,
    },
    { agentId: patch.agentId }
  );

export const deleteAiSkill = (id: string, agentId?: string) =>
  deleteDto("Skill", id, { agentId });

export const importWorkspaceKnowledge = (agentId?: string) =>
  api<{ rules: number; skills: number; synced: boolean; message?: string }>(
    "/ai/workspace-knowledge/import",
    {
      method: "POST",
      body: JSON.stringify(agentId ? { agentId } : {}),
      signal: AbortSignal.timeout(30_000),
    }
  );


export interface AiMcpServerStatus {
  name: string;
  transport: "stdio" | "http" | "sse" | "unknown";
  detail?: string;
  enabled: boolean;
  hostOk?: boolean | null;
  hostToolCount?: number | null;
  hostError?: string | null;
}

export interface AiMcpStatus {
  workspace: string;
  sourcePath: string | null;
  /** `.godmode/mcp.json` (primary) or `.cursor/mcp.json` (compatibility). */
  sourceKind?: "workspace" | "godmode" | "cursor" | null;
  summary: string | null;
  mcpFromWorkspace: boolean;
  /** discovery-only | sdk-inline | sdk-project | bridge-host */
  execution?: string;
  host?: "sdk" | "bridge";
  backend: string | null;
  settingSources: string[];
  workspaceConfigured?: boolean;
  fileImportAvailable?: boolean;
  projectInstructions: "sdk" | "knowledge" | "none";
  servers: AiMcpServerStatus[];
  definitions?: Record<string, Record<string, unknown>>;
}

export const fetchAiMcp = (agentId?: string) => {
  const qs = agentId ? `?agentId=${encodeURIComponent(agentId)}` : "";
  return api<AiMcpStatus>(`/ai/mcp${qs}`);
};

export const putAiMcpServers = (
  mcpServers: Record<string, unknown>,
  agentId?: string
) => {
  const qs = agentId ? `?agentId=${encodeURIComponent(agentId)}` : "";
  return api<{ ok: boolean; count: number }>(`/ai/mcp/servers${qs}`, {
    method: "PUT",
    body: JSON.stringify({ mcpServers }),
  });
};

export const importAiMcpServers = (agentId?: string) => {
  const qs = agentId ? `?agentId=${encodeURIComponent(agentId)}` : "";
  return api<{ ok: boolean; count: number }>(`/ai/mcp/servers/import${qs}`, {
    method: "POST",
    body: JSON.stringify({}),
  });
};

export const fetchAiArtifacts = (agentId?: string, limit?: number) => {
  const params = new URLSearchParams();
  if (agentId) params.set("agentId", agentId);
  if (limit != null) params.set("limit", String(limit));
  const qs = params.toString();
  return api<{ artifacts: AiArtifact[] }>(qs ? `/ai/artifacts?${qs}` : "/ai/artifacts");
};

export const fetchAiArtifact = (id: string, agentId?: string, withContent?: boolean) => {
  const params = new URLSearchParams();
  if (agentId) params.set("agentId", agentId);
  if (withContent) params.set("content", "1");
  const qs = params.toString();
  return api<AiArtifact & { content?: string }>(
    qs ? `/ai/artifacts/${id}?${qs}` : `/ai/artifacts/${id}`
  );
};

export const createAiArtifact = (body: {
  name: string;
  content: string;
  agentId?: string;
  kind?: string;
  mimeType?: string;
  description?: string;
}) =>
  createDto<AiArtifact>(
    "Artifact",
    {
      // Ownership via ?agentId= scope, not a writable Artifact field.
      name: body.name,
      content: body.content,
      kind: body.kind,
      mime_type: body.mimeType,
      description: body.description,
    },
    { agentId: body.agentId }
  );

export const deleteAiArtifact = (id: string, agentId?: string) => {
  return deleteDto("Artifact", id, { agentId });
};

export const fetchAiCommands = () => api<{ commands: AiChatCommand[] }>("/ai/commands");

export const fetchAiToolsRegistry = (agentId = "intelligence") =>
  api<{ tools: AiToolDef[] }>(`/ai/tools?agentId=${encodeURIComponent(agentId)}`);
export const updateAiSettings = (patch: Partial<AiSettings>) =>
  updateDto<AiSettings>("IntelligenceSettings", "default", patch);
export const startAiModel = (modelPath?: string) =>
  modelPath
    ? actionDto(
        "ModelRuntime",
        "select_model",
        { model_id: `local:${modelPath}` },
        "runtime",
        true
      ).then(fetchAiStatus)
    : actionDto<AiStatus>("ModelRuntime", "start", {}, "runtime", true);
export const stopAiModel = () =>
  actionDto<AiStatus>("ModelRuntime", "stop", {}, "runtime", true);
export const restartAiModel = (modelPath?: string) =>
  modelPath
    ? actionDto(
        "ModelRuntime",
        "select_model",
        { model_id: `local:${modelPath}` },
        "runtime",
        true
      ).then(fetchAiStatus)
    : actionDto<AiStatus>("ModelRuntime", "restart", {}, "runtime", true);

/* --------------------------- EMBEDDING ENGINE --------------------------- */

export type CpuServerState =
  | "stopped"
  | "starting"
  | "running"
  | "error"
  | "stopping";

export interface CpuServerStatus {
  role: string;
  state: CpuServerState;
  pid: number | null;
  modelPath: string | null;
  modelName: string | null;
  port: number;
  host: string;
  healthOk: boolean;
  logs: string[];
  error: string | null;
  startedAt: string | null;
}

export interface EmbeddingEngineStatus {
  enabled: boolean;
  /** True/false when the persisted runtime override is set, null = env default. */
  enabledOverride: boolean | null;
  embedder: CpuServerStatus | null;
  profiles?: Array<{
    id: "memory" | "code";
    label: string;
    consumers: string[];
    modelId: string;
    modelPath: string;
    port: number;
    pooling: string;
    dim: number | null;
    ready: boolean;
    separateServer: boolean;
    server: CpuServerStatus;
  }>;
}

export interface EmbeddingEngineActivity {
  enabled: boolean;
  pending: {
    skills: number;
    rules: number;
    memories: number;
    episodes?: number;
    wikiProposals?: number;
  };
  embeddingCoverage: { total: number; embedded: number };
  codeCoverage?: { chunks: number; embedded: number };
  ftsCoverage?: { total: number; indexed: number };
  ragTopK: number;
  wikiRagTopK?: number;
  codeRagTopK?: number;
  profiles?: Array<{ id: string; label: string; ready: boolean; dim: number | null }>;
  queue?: {
    enabled: boolean;
    depth: number;
    byLane: { interactive: number; backfill: number };
    failuresRecent: number;
    fairLastTenant: string | null;
  };
  embedderLogTail: string[];
}

export const fetchEmbeddingStatus = () =>
  api<EmbeddingEngineStatus>("/ai/embeddings/status");
export const fetchEmbeddingActivity = () =>
  api<EmbeddingEngineActivity>("/ai/embeddings/activity");
export const setEmbeddingEnabled = (enabled: boolean) =>
  actionDto<EmbeddingEngineStatus>(
    "EmbeddingRuntime",
    "set_enabled",
    { enabled },
    "runtime",
    true
  );
export const startEmbeddingEngine = () =>
  actionDto<EmbeddingEngineStatus>("EmbeddingRuntime", "start", {}, "runtime", true);
export const stopEmbeddingEngine = () =>
  actionDto<EmbeddingEngineStatus>("EmbeddingRuntime", "stop", {}, "runtime", true);

export const fetchAiChats = (opts?: { agentId?: string }) => {
  const agentId = opts?.agentId?.trim();
  const q = agentId ? `?agentId=${encodeURIComponent(agentId)}` : "";
  return api<AiChat[]>(`/ai/chats${q}`);
};
export const createAiChat = (title?: string) =>
  createDto<AiChat>("ChatSession", { title });
export const deleteAiChat = (id: string) =>
  deleteDto("ChatSession", id);
export const fetchAiMessages = (chatId: string) =>
  api<AiStoredMessage[]>(`/ai/chats/${chatId}/messages`);
export const fetchAiChat = (chatId: string) =>
  api<AiChat>(`/ai/chats/${chatId}`);

export interface SharedChatSession {
  id: string;
  chatId: string;
  agentId: string;
  homeTenantId: string;
  createdByUserId: string;
  createdAt: string;
  isHome: boolean;
}

/** Resolve whether a chat is a collaborative shared session (and its home). */
export const fetchChatSession = (chatId: string) =>
  api<{ shared: boolean; session: SharedChatSession | null }>(
    `/ai/chats/${chatId}/session`
  );

/** Promote a chat to a shared session so collaborators can join it live. */
export const startSharedChatSession = (chatId: string, agentId: string) =>
  actionDto<{ ok: boolean; session: SharedChatSession }>(
    "ChatSession",
    "share",
    { agent_id: agentId },
    chatId,
    true
  );

export interface AiChatHistoryTurn {
  role: string;
  content?: string;
  parts?: Array<{
    kind: string;
    id?: string;
    name?: string;
    args?: Record<string, unknown>;
    status?: string;
    result?: unknown;
    text?: string;
  }>;
}

export interface AiChatRequest {
  chatId?: string;
  message: string;
  history?: AiChatHistoryTurn[];
  platformContext?: unknown;
  images?: string[];
  agentId?: string;
  /**
   * When chatting with a shared agent, also contribute any new memories the
   * turn produces back to the agent owner's workspace. No-op for owned agents.
   */
  contributeMemory?: boolean;
  /** Auto-approve confirm-gated tools (kill-switches still require approval). */
  autoAcceptTools?: boolean;
  /** Agent / Plan / Ask mode. */
  chatMode?: "agent" | "plan" | "ask";
  /** Session tool autonomy: off | writes | full. */
  toolAutonomy?: "off" | "writes" | "full";
  /**
   * Passenger: Agent drives the GodMode shell while the User watches.
   * Never call this takeover.
   */
  passengerMode?: boolean;
  /** Welcome-guide interest id. Stored message stays `message`. */
  interestId?: string;
  /** Next-step button id. Stored message stays `message`. */
  pathId?: string;
  /** Desktop OS for the local download offer: windows, macos, or linux. */
  clientOs?: string;
  /** Directory Notebook session: grant-scoped tool pack + RAG. */
  notebookId?: string;
  /** Dogfood / notebook override for Systems-1 toolSet. */
  forceToolSet?: string;
}

export interface AiStreamHandlers {
  onChatId?: (chatId: string) => void;
  onToken?: (content: string) => void;
  onReasoning?: (content: string) => void;
  onToolCall?: (
    name: string,
    args: Record<string, unknown>,
    toolCallId?: string
  ) => void;
  onToolCallDelta?: (
    toolCallId: string,
    name: string,
    args: Record<string, unknown>
  ) => void;
  onToolResult?: (
    name: string,
    result: unknown,
    toolCallId?: string,
    isError?: boolean
  ) => void;
  onToolConfirmRequired?: (payload: {
    toolCallId: string;
    name: string;
    args: Record<string, unknown>;
    previewDiff?: string;
    previewError?: string;
  }) => void;
  onTerminalOutput?: (payload: {
    toolCallId: string;
    stream: "stdout" | "stderr";
    text: string;
  }) => void;
  onTerminalMonitor?: (payload: {
    toolCallId: string;
    sessionId: string;
    text: string;
  }) => void;
  onDone?: (data: {
    content: string;
    thinking: string | null;
    answer: string;
    usage: {
      prompt_tokens: number;
      completion_tokens: number;
      total_tokens: number;
    };
    contextWindow?: number;
    messageId: string;
  }) => void;
  onStatus?: (payload: { phase: string; message: string }) => void;
  onError?: (
    error: string,
    code?: string,
    meta?: {
      payPath?: string;
      convertHint?: string;
      cloudSeatPath?: string;
      cloudSeatCtaLabel?: string;
      deploymentSurface?: string;
    }
  ) => void;
}

/** Open `/ws/chat` socket for the in-flight turn (Approve via same WS). */
let activeAiChatWs: WebSocket | null = null;

/**
 * Streams a chat completion from the bridge over `/ws/chat` (default).
 * Same AiStreamHandlers event names as the legacy SSE path. Returns abort fn.
 */
export function streamAiChat(
  req: AiChatRequest,
  handlers: AiStreamHandlers
): () => void {
  let closedByClient = false;
  let settled = false;
  let ws: WebSocket | null = null;
  const requestId =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `chat-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  const dispatchEvent = (event: string, parsed: Record<string, unknown>) => {
    switch (event) {
      case "chat_id":
        handlers.onChatId?.(parsed.chatId as string);
        break;
      case "status":
        handlers.onStatus?.({
          phase: String(parsed.phase ?? "working"),
          message: String(parsed.message ?? "Working…"),
        });
        break;
      case "token": {
        const tokenText =
          typeof parsed.content === "string"
            ? parsed.content
            : typeof parsed.text === "string"
              ? parsed.text
              : "";
        if (tokenText) handlers.onToken?.(tokenText);
        break;
      }
      case "reasoning": {
        const reasoningText =
          typeof parsed.content === "string"
            ? parsed.content
            : typeof parsed.text === "string"
              ? parsed.text
              : "";
        if (reasoningText) handlers.onReasoning?.(reasoningText);
        break;
      }
      case "tool_call":
        handlers.onToolCall?.(
          parsed.name as string,
          (parsed.args as Record<string, unknown>) ?? {},
          parsed.toolCallId as string | undefined
        );
        break;
      case "tool_result":
        handlers.onToolResult?.(
          parsed.name as string,
          parsed.result,
          parsed.toolCallId as string | undefined,
          parsed.isError as boolean | undefined
        );
        break;
      case "tool_call_delta":
        handlers.onToolCallDelta?.(
          parsed.toolCallId as string,
          parsed.name as string,
          (parsed.args as Record<string, unknown>) ?? {}
        );
        break;
      case "tool_confirm_required":
        handlers.onToolConfirmRequired?.({
          toolCallId: parsed.toolCallId as string,
          name: parsed.name as string,
          args: (parsed.args as Record<string, unknown>) ?? {},
          previewDiff:
            typeof parsed.previewDiff === "string"
              ? parsed.previewDiff
              : undefined,
          previewError:
            typeof parsed.previewError === "string"
              ? parsed.previewError
              : undefined,
        });
        break;
      case "terminal_output":
        handlers.onTerminalOutput?.({
          toolCallId: parsed.toolCallId as string,
          stream: parsed.stream as "stdout" | "stderr",
          text: parsed.text as string,
        });
        break;
      case "terminal_monitor":
        handlers.onTerminalMonitor?.({
          toolCallId: parsed.toolCallId as string,
          sessionId: parsed.sessionId as string,
          text: parsed.text as string,
        });
        break;
      case "done":
        settled = true;
        handlers.onDone?.(parsed as never);
        break;
      case "error":
        settled = true;
        handlers.onError?.(
          String(
            (parsed as { error?: string }).error ??
              (parsed as { message?: string }).message ??
              ""
          ).trim() || "Chat failed without a message. Try sending again.",
          typeof (parsed as { code?: unknown }).code === "string"
            ? String((parsed as { code: string }).code)
            : undefined,
          {
            payPath:
              typeof (parsed as { payPath?: unknown }).payPath === "string"
                ? String((parsed as { payPath: string }).payPath)
                : undefined,
            convertHint:
              typeof (parsed as { convertHint?: unknown }).convertHint ===
              "string"
                ? String((parsed as { convertHint: string }).convertHint)
                : undefined,
            cloudSeatPath:
              typeof (parsed as { cloudSeatPath?: unknown }).cloudSeatPath ===
              "string"
                ? String((parsed as { cloudSeatPath: string }).cloudSeatPath)
                : undefined,
            cloudSeatCtaLabel:
              typeof (parsed as { cloudSeatCtaLabel?: unknown })
                .cloudSeatCtaLabel === "string"
                ? String(
                    (parsed as { cloudSeatCtaLabel: string }).cloudSeatCtaLabel
                  )
                : undefined,
            deploymentSurface:
              typeof (parsed as { deploymentSurface?: unknown })
                .deploymentSurface === "string"
                ? String(
                    (parsed as { deploymentSurface: string }).deploymentSurface
                  )
                : undefined,
          }
        );
        break;
    }
  };

  (async () => {
    try {
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const host = window.location.host;
      const tenantId = getActiveTenantId();
      const params = new URLSearchParams();
      if (tenantId) params.set("tenantId", tenantId);
      const sessionToken = allowSessionTokenFallback ? readSessionToken() : null;
      if (sessionToken) params.set("session", sessionToken);
      const qs = params.size ? `?${params.toString()}` : "";
      const socket = new WebSocket(`${protocol}//${host}/ws/chat${qs}`);
      ws = socket;
      activeAiChatWs = socket;

      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          reject(new Error("Chat WebSocket connection timed out"));
        }, 15000);
        socket.onopen = () => {
          /* wait for connected frame */
        };
        socket.onerror = () => {
          window.clearTimeout(timer);
          reject(new Error("Chat WebSocket connection failed"));
        };
        socket.onclose = () => {
          window.clearTimeout(timer);
          if (!closedByClient && !settled) {
            reject(new Error("Chat WebSocket closed before connect"));
          }
        };
        socket.onmessage = (ev) => {
          let msg: {
            type?: string;
            requestId?: string;
            event?: string;
            data?: unknown;
            error?: string;
          };
          try {
            msg = JSON.parse(String(ev.data));
          } catch {
            return;
          }
          if (msg.type === "connected") {
            window.clearTimeout(timer);
            resolve();
            return;
          }
          if (msg.type === "error" && !msg.event) {
            window.clearTimeout(timer);
            reject(new Error(String(msg.error ?? "Chat WebSocket error")));
          }
        };
      });

      if (closedByClient) {
        try {
          socket.close();
        } catch {
          /* ignore */
        }
        return;
      }

      socket.onmessage = (ev) => {
        let msg: {
          type?: string;
          requestId?: string;
          event?: string;
          data?: unknown;
          error?: string;
        };
        try {
          msg = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        if (msg.type === "ai_chat_ping") return;
        if (msg.type === "error" && msg.requestId === requestId) {
          settled = true;
          handlers.onError?.(
            String(msg.error ?? "").trim() ||
              "Chat failed without a message. Try sending again."
          );
          return;
        }
        if (msg.type !== "ai_chat_event" || msg.requestId !== requestId) return;
        const event = String(msg.event ?? "message");
        const data = msg.data;
        if (!data || typeof data !== "object") {
          if (event === "error") {
            settled = true;
            handlers.onError?.(
              "Chat failed without a message. Try sending again."
            );
          }
          return;
        }
        dispatchEvent(event, data as Record<string, unknown>);
        if (event === "done" || event === "error") {
          if (activeAiChatWs === socket) activeAiChatWs = null;
          try {
            socket.close();
          } catch {
            /* ignore */
          }
        }
      };

      socket.onerror = () => {
        if (activeAiChatWs === socket) activeAiChatWs = null;
        if (!closedByClient && !settled) {
          settled = true;
          handlers.onError?.(
            "Chat connection dropped (network or proxy timeout). Try sending again."
          );
        }
      };

      socket.onclose = () => {
        if (activeAiChatWs === socket) activeAiChatWs = null;
        if (!closedByClient && !settled) {
          settled = true;
          handlers.onError?.(
            "Chat stream ended before the assistant finished. Try sending again."
          );
        }
      };

      socket.send(
        JSON.stringify({
          type: "chat_turn",
          requestId,
          ...req,
        })
      );
    } catch (err) {
      if (!closedByClient && !settled) {
        const msg =
          err instanceof Error ? err.message.trim() : String(err).trim();
        handlers.onError?.(
          msg ||
            "Chat connection dropped (network or proxy timeout). Try sending again."
        );
      }
    }
  })();

  return () => {
    closedByClient = true;
    if (activeAiChatWs === ws) activeAiChatWs = null;
    try {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "chat_abort", requestId }));
      }
    } catch {
      /* ignore */
    }
    try {
      ws?.close();
    } catch {
      /* ignore */
    }
  };
}

export interface AiAdapter {
  id: string;
  name: string;
  path: string;
  description: string | null;
  domain: string | null;
  enabled: number;
  default_scale: number;
}

export interface AiQueueJob {
  id: string;
  status: string;
  priority: number;
  workflow_id: string | null;
  prompt: string | null;
  result_json: string | null;
  error: string | null;
  created_at: string;
}

export interface AiWorkflow {
  id: string;
  name: string;
  config_json: string;
  enabled: number;
  agent_id: string | null;
}

export interface AiSchedule {
  id: string;
  workflow_id: string;
  cron_expr: string;
  timezone: string;
  enabled: number;
  last_run_at: string | null;
}

export interface AiProjectColumn {
  id: string;
  project_id: string;
  name: string;
  sort_order: number;
  hidden?: boolean;
  wip_limit?: number | null;
}

export type BoardColumnDef = {
  id: string;
  name: string;
  sort_order: number;
  hidden?: boolean;
  wip_limit?: number | null;
};

export interface AiProjectCard {
  id: string;
  project_id: string;
  column_id: string;
  title: string;
  description: string | null;
  prompt: string | null;
  context_json: string | null;
  tags_json: string | null;
  due_at: string | null;
  linked_chat_id: string | null;
  linked_workflow_id: string | null;
  sort_order: number;
  priority: number;
  parent_card_id: string | null;
  status: string | null;
  assigned_agent_id: string | null;
  created_at?: string;
  updated_at?: string;
}

export type AgentBackendKind =
  | "local"
  | "provider"
  | "cli"
  | "acp"
  | "remote"
  | "cursor"
  | "cursor_cloud";

export interface InferenceRunResult {
  ok: boolean;
  content: string;
}

export function runInference(body: {
  endpointId: string;
  messages: Array<{ role: string; content: string }>;
  sampling?: Record<string, number>;
}) {
  return actionDto<InferenceRunResult>(
    "InferenceRuntime",
    "run_inference",
    {
      endpoint_id: body.endpointId,
      messages: body.messages,
      sampling: body.sampling,
    },
    undefined,
    true
  );
}

export interface AiAgent {
  id: string;
  name: string;
  description: string | null;
  icon: string | null;
  backend: AgentBackendKind;
  enabled: boolean;
  isTemplate: boolean;
  systemPrompt: string;
  sampling: {
    temperature: number;
    topP: number;
    topK: number;
    minP: number;
    repeatPenalty: number;
    presencePenalty: number;
    frequencyPenalty: number;
    maxTokens: number;
    seed: number;
  };
  thinking: {
    enableThinking: boolean;
    thinkingEfficiency: "normal" | "low";
    nativeTools: boolean;
  };
  toolAllow: string[] | null;
  autoApprove: string[];
  modelPath: string | null;
  adapterIds: string[];
  config: Record<string, unknown>;
  parentId: string | null;
  team: string | null;
  createdAt: string;
  updatedAt: string;
  /** True when this agent is shared TO the current user (not owned by them). */
  shared?: boolean;
  /** The caller's share role on the agent ("owner" when owned). */
  shareRole?: "viewer" | "editor" | "owner";
}

export interface AiSecret {
  id: string;
  name: string;
  masked: string;
  createdAt: string;
  agentId?: string | null;
  ownerKind?: "platform" | "user" | "agent";
}

export interface AiCardComment {
  id: string;
  card_id: string;
  // 'system' is written by automated handlers (e.g. backtest completion).
  author: "user" | "agent" | "system";
  body: string;
  kind?: string | null;
  created_at: string;
}

export interface AiWorkflowComment {
  id: string;
  workflow_id: string;
  author: "user" | "agent";
  body: string;
  created_at: string;
}

export interface AiCardSubtasks {
  subtasks: AiProjectCard[];
  total: number;
  done: number;
  open: number;
}

export interface AiProjectRow {
  id: string;
  name: string;
  agent_id: string | null;
  user_id?: string | null;
  archived_at?: string | null;
  github_project_node_id?: string | null;
  github_project_url?: string | null;
  github_status_map_json?: string | null;
  sync_enabled?: number;
  last_synced_at?: string | null;
}

export interface AiProjectsSnapshot {
  projects: AiProjectRow[];
  columns: AiProjectColumn[];
  allColumns?: AiProjectColumn[];
  cards: AiProjectCard[];
}

/** LoRA adapter slot as reported by llama-server's `/lora-adapters`. */
export interface AiLoraAdapter {
  id: number;
  path: string;
  scale: number;
}

export const confirmAiTool = (
  toolCallId: string,
  approved: boolean,
  chatId: string
) => {
  // Unblock waitForToolConfirmation on the same `/ws/chat` turn immediately.
  // Kernel HTTP confirm remains for durable/auth consistency.
  try {
    if (activeAiChatWs && activeAiChatWs.readyState === WebSocket.OPEN) {
      activeAiChatWs.send(
        JSON.stringify({
          type: "confirm_tool",
          toolCallId,
          approved,
        })
      );
    }
  } catch {
    /* ignore */
  }
  return actionDto<{ ok: boolean }>(
    "ChatSession",
    "confirm_tool",
    { tool_call_id: toolCallId, approved },
    chatId
  );
};

export const fetchAiAdapters = () => api<{ adapters: AiAdapter[] }>("/ai/adapters");
export const createAiAdapter = (body: {
  name: string;
  path: string;
  description?: string;
  domain?: string;
  defaultScale?: number;
}) => createDto<AiAdapter>("ModelAdapter", {
  name: body.name,
  path: body.path,
  description: body.description,
  domain: body.domain,
  default_scale: body.defaultScale,
});
export const updateAiAdapter = (
  id: string,
  patch: { enabled?: boolean; defaultScale?: number; description?: string }
) => updateDto<AiAdapter>("ModelAdapter", id, {
  enabled: patch.enabled,
  default_scale: patch.defaultScale,
  description: patch.description,
});
export const deleteAiAdapter = (id: string) =>
  deleteDto("ModelAdapter", id);

export interface AiDataset {
  id: string;
  name: string;
  domain: string | null;
  path: string;
  row_count: number;
  created_at: string;
  updated_at: string;
}

export interface AiTrainingJob {
  id: string;
  adapter_id: string;
  status: "pending" | "running" | "done" | "error" | string;
  config_json: string;
  log: string;
  progress: number;
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface AiTrainerBackend {
  id: string;
  kind: string;
  label: string;
  description?: string;
  available: boolean;
  supportsBudget?: boolean;
  pluginId?: string;
}

export interface AiTrainingConfig {
  trainBaseModel: string;
  llamaCppDir: string;
  adaptersDir: string;
  backends?: AiTrainerBackend[];
  studioPluginId?: string;
}

export const fetchAiTrainingConfig = () => api<AiTrainingConfig>("/ai/training/config");

export const fetchAiDatasets = () => api<{ datasets: AiDataset[] }>("/ai/datasets");

export const createAiDataset = (body: {
  name: string;
  domain?: string;
  path: string;
  rowCount?: number;
}) => actionDto<AiDataset>("Dataset", "import_dataset", {
  name: body.name,
  domain: body.domain,
  path: body.path,
  row_count: body.rowCount,
}, undefined, true);

export interface AiDatasetSource {
  source: string;
  label: string;
  count: number;
}

export interface AiDatasetExample {
  messages?: { role: string; content: string }[];
  instruction?: string;
  output?: string;
}

export interface AiChatSummary {
  id: string;
  title: string;
  message_count: number;
  updated_at: string;
}

export const fetchAiDatasetSources = () =>
  api<{ sources: AiDatasetSource[] }>("/ai/datasets/sources");

export const fetchAiDatasetChats = () =>
  api<{ chats: AiChatSummary[] }>("/ai/datasets/chats");

export const fetchAiDatasetPreview = (source: string, limit = 50) =>
  api<{ examples: AiDatasetExample[]; total: number }>(
    `/ai/datasets/preview?source=${encodeURIComponent(source)}&limit=${limit}`
  );

export const buildAiDataset = (body: {
  name: string;
  domain?: string;
  source: string;
  chatIds?: string[];
  limit?: number;
}) => actionDto<AiDataset>("Dataset", "build_dataset", {
  name: body.name,
  domain: body.domain,
  source: body.source,
  chat_ids: body.chatIds,
  limit: body.limit,
}, undefined, true);

export const fetchAiTrainingJobs = () => api<{ jobs: AiTrainingJob[] }>("/ai/training/jobs");

export const fetchAiTrainingJob = (id: string) => api<AiTrainingJob>(`/ai/training/jobs/${id}`);

export const fetchAiTrainingBackends = () =>
  api<{ backends: AiTrainerBackend[] }>("/ai/training/backends");

export const createAiTrainingJob = (body: {
  adapterName: string;
  domain?: string;
  description?: string;
  datasetPath?: string;
  datasetId?: string;
  baseModel?: string;
  epochs?: number;
  learningRate?: number;
  loraRank?: number;
  backendId?: string;
  budgetSeconds?: number;
}) =>
  actionDto<{ id: string; job: AiTrainingJob }>("TrainingJob", "enqueue", {
    adapter_name: body.adapterName,
    domain: body.domain,
    description: body.description,
    dataset_path: body.datasetPath,
    dataset_id: body.datasetId,
    base_model: body.baseModel,
    epochs: body.epochs,
    learning_rate: body.learningRate,
    lora_rank: body.loraRank,
    backend_id: body.backendId,
    budget_seconds: body.budgetSeconds,
  }, undefined, true);

export const cancelAiTrainingJob = (id: string) =>
  actionDto<{ ok: boolean }>("TrainingJob", "cancel", {}, id, true);

export const fetchAiLoraAdapters = () => api<AiLoraAdapter[]>("/ai/lora-adapters");
export const fetchAiQueue = () => api<{ jobs: AiQueueJob[] }>("/ai/queue");
export const fetchAiAgents = () => api<{ agents: AiAgent[] }>("/ai/agents");
export const fetchAiAgent = (id: string) => api<AiAgent>(`/ai/agents/${id}`);

export type HarnessComponentId =
  | "system_prompt"
  | "guardrails"
  | "memory"
  | "skills"
  | "tool_guidance"
  | "scripts"
  | "subagents"
  | "middleware_plugins";

export interface HarnessComponentSummary {
  id: HarnessComponentId;
  label: string;
  description: string;
  storage: string;
  editable: boolean;
  editPath: "direct_confirm" | "reflection_proposal" | "existing_tools";
  knowledgeSubTab: "rules" | "skills" | "memory" | "tools" | "reflection" | null;
  loadedBy: string;
  pathOrKey: string;
  codeOwnedNote?: string;
  readSummary: string;
}

export interface HarnessComponentDetail extends HarnessComponentSummary {
  content: string;
  items?: Array<{ id: string; label: string; detail?: string }>;
}

export const fetchAiHarnessComponents = (agentId: string) =>
  api<{ components: HarnessComponentSummary[] }>(
    `/ai/agents/${agentId}/harness-components`
  );

export const fetchAiHarnessComponent = (agentId: string, componentId: string) =>
  api<{ component: HarnessComponentDetail }>(
    `/ai/agents/${agentId}/harness-components/${componentId}`
  );

export interface HarnessLibraryEntry {
  id: string;
  category: "harness_index" | "harness_experience" | string;
  text: string;
  source: string;
  updatedAt: string;
  score: number;
}

export const fetchAiHarnessLibrary = (
  agentId: string,
  task = "",
  limit = 5
) =>
  api<{ entries: HarnessLibraryEntry[] }>(
    `/ai/agents/${agentId}/harness-library?task=${encodeURIComponent(task)}&limit=${limit}`,
    { cache: "no-store" }
  );

export const proposeAiHarnessEdit = (
  agentId: string,
  componentId: string,
  body: {
    content?: string;
    title?: string;
    description?: string;
    targetId?: string;
  }
) =>
  api<{
    ok: boolean;
    componentId: string;
    editPath: string;
    proposalId?: string;
    applied?: boolean;
    next?: string;
    error?: string;
  }>(`/ai/agents/${agentId}/harness-components/${componentId}/propose`, {
    method: "POST",
    body: JSON.stringify(body),
  });
export const createAiAgent = async (body: {
  name: string;
  description?: string;
  icon?: string;
  backend?: AgentBackendKind;
  parentId?: string | null;
  cloneFromId?: string;
  systemPrompt?: string;
  sampling?: Partial<AiAgent["sampling"]>;
  thinking?: Partial<AiAgent["thinking"]>;
  toolAllow?: string[] | null;
  autoApprove?: string[];
  modelPath?: string | null;
  adapterIds?: string[];
  config?: Record<string, unknown>;
}) => {
  if (body.cloneFromId) {
    return cloneAiAgent(body.cloneFromId, body.name);
  }
  const row = await actionDto<RecordRowClient>("Agent", "create_configured", {
    name: body.name,
    description: body.description,
    icon: body.icon,
    backend: body.backend,
    system_prompt: body.systemPrompt,
    sampling: body.sampling,
    thinking: body.thinking,
    tool_allow: body.toolAllow,
    auto_approve: body.autoApprove,
    model_path: body.modelPath,
    adapter_ids: body.adapterIds,
    config: body.config,
    parent_id: body.parentId,
  });
  return fetchAiAgent(row.id);
};
export const cloneAiAgent = (id: string, name: string) =>
  actionDto<RecordRowClient>("Agent", "clone", { name }, id)
    .then((row) => fetchAiAgent(row.id));
export const updateAiAgent = (
  id: string,
  patch: Partial<AiAgent> & Record<string, unknown>
) => {
  return actionDto<RecordRowClient>("Agent", "update_config", {
    name: patch.name,
    description: patch.description,
    icon: patch.icon,
    backend: patch.backend,
    enabled: patch.enabled,
    system_prompt: patch.systemPrompt,
    sampling: patch.sampling,
    thinking: patch.thinking,
    tool_allow: patch.toolAllow,
    auto_approve: patch.autoApprove,
    model_path: patch.modelPath,
    adapter_ids: patch.adapterIds,
    config: patch.config,
    parent_id: patch.parentId,
    team: patch.team,
  }, id).then(() => fetchAiAgent(id));
};
export const deleteAiAgent = (id: string) =>
  deleteDto("Agent", id);

export interface AgentTypedProfile {
  // Agent-specific fields
  purpose?: string | null;
  domain?: string | null;
  mandate?: string | null;
  escalatesTo?: string | null;
  notes?: string | null;
  // Shared with UserProfile (Agents & Users symmetry)
  headline?: string | null;
  bio?: string | null;
  location?: string | null;
  timezone?: string | null;
  languages?: string | null;
  interests?: string | null;
  values?: string | null;
  goals?: string | null;
  personalityNotes?: string | null;
  decisionStyle?: string | null;
  riskTolerance?: string | null;
  communicationStyle?: string | null;
}

export interface AiAgentAccount {
  id: string;
  agentId: string;
  kind: "oauth" | "apikey";
  provider: string | null;
  providerUserId: string | null;
  email: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  scopes: string[];
  status: "active" | "revoked";
  maskedToken: string | null;
  createdAt: string;
  updatedAt: string;
}

export const fetchAgentAccounts = (agentId: string) =>
  api<{ accounts: AiAgentAccount[] }>(`/ai/agents/${agentId}/accounts`);

export const createAgentApiKeyAccount = (
  agentId: string,
  body: { provider: string; apiKey: string; label?: string }
) =>
  createDto<AiAgentAccount>("ProviderCredential", {
    agent_id: agentId,
    provider: body.provider,
    api_key: body.apiKey,
    label: body.label,
  }).then((account) => ({ account }));

export const revokeAgentAccount = (agentId: string, accountId: string) => {
  void agentId;
  return deleteDto("ProviderCredential", accountId);
};

export interface AgentReflectionConfig {
  enabled: boolean;
  mode: "approval" | "auto";
  schedule: { enabled: boolean; cron: string; timezone: string };
  idle: { enabled: boolean; afterMinutes: number };
  lastRunAt: string | null;
  lastSummary: string | null;
  watermark: string | null;
}

export interface ReflectionProposal {
  id: string;
  agent_id: string;
  kind: string;
  target_id: string | null;
  action: string;
  payload_json: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export const fetchAgentReflection = (agentId: string) =>
  api<{ reflection: AgentReflectionConfig }>(
    `/ai/agents/${agentId}/reflection`,
    { cache: "no-store" }
  );

export const patchAgentReflection = (
  agentId: string,
  patch: Partial<AgentReflectionConfig>
) =>
  actionDto<{ reflection: AgentReflectionConfig }>(
    "Agent",
    "configure_reflection",
    patch as Record<string, unknown>,
    agentId,
    true
  );

export const runAgentReflection = (agentId: string) =>
  actionDto<{ ok: boolean; jobId: string }>(
    "Agent",
    "run_reflection",
    {},
    agentId,
    true
  );

export const fetchReflectionProposals = (
  agentId: string,
  status: "pending" | "approved" | "rejected" | "all" = "pending"
) =>
  api<{ proposals: ReflectionProposal[] }>(
    `/ai/agents/${agentId}/reflection/proposals?status=${status}`,
    { cache: "no-store" }
  );

export const approveReflectionProposal = (id: string) =>
  actionDto<{ ok: boolean }>("ReflectionProposal", "approve", {}, id, true);

export const rejectReflectionProposal = (id: string) =>
  actionDto<{ ok: boolean }>("ReflectionProposal", "reject", {}, id, true);

export type RsiAutonomyMode = "off" | "propose" | "auto";
export type RsiHarnessComponent =
  | "system_prompt"
  | "guardrails"
  | "memory"
  | "skills"
  | "tool_guidance"
  | "scripts";

export interface RsiAutonomyConfig {
  mode: RsiAutonomyMode;
  killSwitch: boolean;
  maxRunsPerDay: number;
  maxApplyPerRun: number;
  allowKinds: Array<"memory" | "rule" | "skill">;
  allowHarnessComponents: RsiHarnessComponent[];
  autoBuildGaps: boolean;
  /** Catalog model id for reflection. null keeps Auto. */
  modelId: string | null;
  benchSuiteId: string | null;
  benchRegressionTolerance: number;
  fileCapabilityIssues: boolean;
  schedule: { enabled: boolean; cron: string; timezone: string };
  lastRunAt: string | null;
}

export interface RsiRun {
  id: string;
  kind: string;
  mode: string;
  source: string | null;
  trigger: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  proposal_count: number;
  applied_count: number;
  summary_json: string;
  error: string | null;
  rolled_back_at: string | null;
}

function rsiAutonomyDto(row: RecordRowClient): RsiAutonomyConfig {
  const data = row.data ?? {};
  return {
    mode: (data.mode as RsiAutonomyConfig["mode"]) ?? "auto",
    killSwitch: Boolean(data.kill_switch),
    maxRunsPerDay: Number(data.max_runs_per_day ?? 3),
    maxApplyPerRun: Number(data.max_apply_per_run ?? 3),
    allowKinds: Array.isArray(data.allow_kinds)
      ? (data.allow_kinds as RsiAutonomyConfig["allowKinds"])
      : ["memory", "rule", "skill"],
    allowHarnessComponents: Array.isArray(data.allow_harness_components)
      ? (data.allow_harness_components as RsiHarnessComponent[])
      : [
          "system_prompt",
          "guardrails",
          "memory",
          "skills",
          "tool_guidance",
          "scripts",
        ],
    autoBuildGaps:
      data.auto_build_gaps === undefined
        ? true
        : Boolean(data.auto_build_gaps),
    modelId: data.model_id ? String(data.model_id) : null,
    benchSuiteId: data.bench_suite_id
      ? String(data.bench_suite_id)
      : "bench-router-trivial",
    benchRegressionTolerance: Number(data.bench_regression_tolerance ?? 0.05),
    fileCapabilityIssues: Boolean(data.file_capability_issues),
    schedule:
      data.schedule && typeof data.schedule === "object"
        ? (data.schedule as RsiAutonomyConfig["schedule"])
        : {
            enabled: true,
            cron: "0 3 * * *",
            timezone: "America/Denver",
          },
    lastRunAt: data.last_run_at ? String(data.last_run_at) : null,
  };
}

export const fetchRsiAutonomy = () =>
  api<RecordRowClient>("/records/RsiAutonomy/rsi", { cache: "no-store" }).then(
    (row) => ({
      autonomy: rsiAutonomyDto(row),
    })
  );

export const patchRsiAutonomy = (patch: Partial<RsiAutonomyConfig>) => {
  const data: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    data[key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)] = value;
  }
  return updateDto<RecordRowClient>("RsiAutonomy", "rsi", data).then(
    (row) => ({ autonomy: rsiAutonomyDto(row) })
  );
};

export const fetchRsiRuns = (limit = 10) =>
  api<{ records: RecordRowClient[] }>(
    `/records/RsiRun?limit=${limit}&direction=desc`,
    { cache: "no-store" }
  ).then((page) => ({ runs: page.records.map((row) => rowDto<RsiRun>(row)) }));

export const runRsiCycle = () =>
  actionDto<{ status: string; run: RsiRun; applied: unknown[]; reason?: string }>(
    "RsiAutonomy",
    "run_cycle",
    {},
    "rsi",
    true
  );

export const rollbackRsiRun = (id: string) =>
  actionDto<{ ok: boolean; restored: number; errors: string[] }>(
    "RsiRun",
    "rollback",
    {},
    id,
    true
  );

export type AiAssignmentRole = "viewer" | "editor" | "owner";
export interface AiAgentAssignment {
  scope_type: "department" | "division" | "page";
  scope_id: string;
  agent_id: string;
  role: AiAssignmentRole;
  updated_at: string;
}
export interface AiResolvedAgent {
  agentId: string;
  inheritedFrom: "page" | "division" | "department" | "root";
}
export const fetchAgentAssignments = () =>
  api<{ assignments: AiAgentAssignment[] }>("/ai/agents/assignments");
export const setAgentAssignment = (
  scopeType: AiAgentAssignment["scope_type"],
  scopeId: string,
  agentId: string | null,
  role?: AiAssignmentRole
) => {
  if (!agentId) {
    return deleteRecordApi("AgentAssignment", scopeId).then(() => ({
      ok: true,
      assignment: null,
    }));
  }
  return actionDto<RecordRowClient>(
    "Agent",
    "assign",
    { scope_type: scopeType, scope_id: scopeId, role },
    agentId,
    true
  ).then((row) => ({
    ok: true,
    assignment: rowDto<AiAgentAssignment>(row),
  }));
};

export interface PlatformActionLogRow {
  id: number;
  agent_id: string;
  action: string;
  scope: string | null;
  payload_hash: string | null;
  result: string;
  created_at: string;
}
export const fetchPlatformActions = (limit = 50) =>
  api<{ actions: PlatformActionLogRow[] }>(
    `/ai/platform/actions?limit=${limit}`
  );
export const resolveAgentForPage = (loc: {
  departmentId: string;
  divisionId?: string;
  pageId?: string;
}) => {
  const qs = new URLSearchParams({ departmentId: loc.departmentId });
  if (loc.divisionId) qs.set("divisionId", loc.divisionId);
  if (loc.pageId) qs.set("pageId", loc.pageId);
  return api<AiResolvedAgent>(`/ai/agents/resolve?${qs.toString()}`);
};
export type VaultOwnerKind = "platform" | "user" | "agent";

export type VaultScope = {
  ownerKind: VaultOwnerKind;
  agentId?: string | null;
};

function vaultSecretsQuery(scope?: VaultScope | string | null): string {
  // Legacy: string agentId → agent; null/omit → platform (Connect cards).
  if (scope == null || scope === "") {
    return "?ownerKind=platform";
  }
  if (typeof scope === "string") {
    return `?ownerKind=agent&agentId=${encodeURIComponent(scope)}`;
  }
  const q = new URLSearchParams();
  q.set("ownerKind", scope.ownerKind);
  if (scope.ownerKind === "agent" && scope.agentId) {
    q.set("agentId", scope.agentId);
  }
  return `?${q.toString()}`;
}

export const fetchAiSecrets = (scope?: VaultScope | string | null) => {
  return api<{ secrets: AiSecret[] }>(`/ai/secrets${vaultSecretsQuery(scope)}`);
};

export const createAiSecret = (
  name: string,
  value: string,
  scope?: VaultScope | string | null
) => {
  const resolved: VaultScope =
    scope == null || scope === ""
      ? { ownerKind: "platform" }
      : typeof scope === "string"
        ? { ownerKind: "agent", agentId: scope }
        : scope;
  return createDto<AiSecret>(
    "VaultSecret",
    {
      name,
      value,
      owner_kind: resolved.ownerKind,
      agent_id:
        resolved.ownerKind === "agent" && resolved.agentId
          ? resolved.agentId
          : null,
    },
    resolved.ownerKind === "agent" && resolved.agentId
      ? { agentId: resolved.agentId }
      : undefined
  );
};

export const deleteAiSecret = (
  id: string,
  scope?: VaultScope | string | null
) => {
  const agentId =
    typeof scope === "string"
      ? scope
      : scope && typeof scope === "object" && scope.ownerKind === "agent"
        ? scope.agentId
        : undefined;
  return deleteDto(
    "VaultSecret",
    id,
    agentId ? { agentId } : undefined
  );
};

export interface CursorAuthStatus {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
  cliAuthenticated?: boolean;
  cliDetail?: string;
}

export interface CursorModelOption {
  id: string;
  label: string;
}

function vaultScopeOpts(agentId?: string | null): { agentId?: string } | undefined {
  return agentId ? { agentId } : undefined;
}

function vaultAgentPayload(agentId?: string | null): { agent_id: string | null } {
  return { agent_id: agentId && agentId !== "" ? agentId : null };
}

export const fetchCursorStatus = (agentId?: string | null) => {
  const q =
    agentId != null && agentId !== ""
      ? `?agentId=${encodeURIComponent(agentId)}`
      : "";
  return api<CursorAuthStatus>(`/ai/cursor/status${q}`);
};
export const connectCursorApiKey = (apiKey: string, agentId?: string | null) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "cursor",
      label: "Cursor subscription",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchCursorStatus(agentId))
    .then((status) => ({ ok: true, status }));
export const disconnectCursorApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "cursor-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchCursorStatus(agentId))
    .then((status) => ({ ok: true, status }));
export const fetchCursorModels = (agentId?: string | null) => {
  const q =
    agentId != null && agentId !== ""
      ? `?agentId=${encodeURIComponent(agentId)}`
      : "";
  return api<{ models: CursorModelOption[] }>(`/ai/cursor/models${q}`);
};
/** Clear Bridge Cursor SDK session cache; keep the same Vault API key. */
export const refreshCursorSession = (agentId?: string | null) => {
  const q =
    agentId != null && agentId !== ""
      ? `?agentId=${encodeURIComponent(agentId)}`
      : "";
  return api<{
    ok: boolean;
    status: CursorAuthStatus;
    modelCount: number;
  }>(`/ai/cursor/refresh${q}`, { method: "POST", body: "{}" });
};
export const applyCursorToIntelligence = (model = "auto") =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `cursor:${model}` },
    "runtime",
    true
  );

export type CliHarnessProbeStatus =
  | "connected"
  | "needs_vault"
  | "not_installed"
  | "unknown";

export interface CliHarnessInfo {
  id: string;
  label: string;
  description: string;
  backend: "cli" | "acp" | "cursor";
  command: string;
  defaultModel: string | null;
  vaultSecretName: string;
  agentId: string;
  agentName: string;
  docsUrl: string | null;
}

export interface CliHarnessProbeResult {
  status: CliHarnessProbeStatus;
  ok: boolean;
  installed: boolean;
  loggedIn: boolean;
  detail: string;
  harnessId: string;
}

export const fetchCliHarnesses = () =>
  api<{ harnesses: CliHarnessInfo[] }>("/ai/cli-harnesses");

export const probeCliHarness = (
  harnessId: string,
  opts?: { agentId?: string | null; refresh?: boolean }
) => {
  const qs = new URLSearchParams();
  if (opts?.agentId) qs.set("agentId", opts.agentId);
  if (opts?.refresh) qs.set("refresh", "1");
  const q = qs.toString();
  return api<CliHarnessProbeResult>(
    `/ai/cli-harnesses/${encodeURIComponent(harnessId)}/probe${q ? `?${q}` : ""}`
  );
};

export type OpenAiAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchOpenAiStatus = async (
  agentId?: string | null
): Promise<OpenAiAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "openai-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (data?.status === "active" || data?.provider === "openai") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectOpenAiApiKey = (apiKey: string, agentId?: string | null) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "openai",
      label: "OpenAI Platform",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchOpenAiStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectOpenAiApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "openai-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchOpenAiStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyOpenAiToIntelligence = (model = "gpt-4o") =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai:${model}` },
    "runtime",
    true
  );

export type AnthropicAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchAnthropicStatus = async (
  agentId?: string | null
): Promise<AnthropicAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "anthropic-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (data?.status === "active" || data?.provider === "anthropic") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectAnthropicApiKey = (apiKey: string, agentId?: string | null) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "anthropic",
      label: "Anthropic Console",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchAnthropicStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectAnthropicApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "anthropic-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchAnthropicStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyAnthropicToIntelligence = (model = "claude-sonnet-4-20250514") =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:anthropic:${model}` },
    "runtime",
    true
  );

export type OpenRouterAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchOpenRouterStatus = async (
  agentId?: string | null
): Promise<OpenRouterAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "openrouter-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (data?.status === "active" || data?.provider === "openrouter") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectOpenRouterApiKey = (apiKey: string, agentId?: string | null) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "openrouter",
      label: "OpenRouter",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchOpenRouterStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectOpenRouterApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "openrouter-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchOpenRouterStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyOpenRouterToIntelligence = (
  model = "deepseek/deepseek-v4-flash-0731"
) =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai_compatible:${model}` },
    "runtime",
    true
  );

export type GroqAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchGroqStatus = async (
  agentId?: string | null
): Promise<GroqAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "groq-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (data?.status === "active" || data?.provider === "groq") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectGroqApiKey = (apiKey: string, agentId?: string | null) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "groq",
      label: "Groq",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchGroqStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectGroqApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "groq-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchGroqStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyGroqToIntelligence = (model = "llama-3.1-8b-instant") =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai_compatible:groq:${model}` },
    "runtime",
    true
  );

export type TogetherAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchTogetherStatus = async (
  agentId?: string | null
): Promise<TogetherAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "together-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (data?.status === "active" || data?.provider === "together") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectTogetherApiKey = (apiKey: string, agentId?: string | null) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "together",
      label: "Together",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchTogetherStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectTogetherApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "together-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchTogetherStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyTogetherToIntelligence = (
  model = "MiniMaxAI/MiniMax-M3"
) =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai_compatible:together:${model}` },
    "runtime",
    true
  );

export type FireworksAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchFireworksStatus = async (
  agentId?: string | null
): Promise<FireworksAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "fireworks-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (data?.status === "active" || data?.provider === "fireworks") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectFireworksApiKey = (apiKey: string, agentId?: string | null) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "fireworks",
      label: "Fireworks",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchFireworksStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectFireworksApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "fireworks-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchFireworksStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyFireworksToIntelligence = (
  model = "accounts/fireworks/models/deepseek-v4-pro"
) =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai_compatible:fireworks:${model}` },
    "runtime",
    true
  );

export type DeepSeekAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchDeepSeekStatus = async (
  agentId?: string | null
): Promise<DeepSeekAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "deepseek-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (data?.status === "active" || data?.provider === "deepseek") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectDeepSeekApiKey = (apiKey: string, agentId?: string | null) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "deepseek",
      label: "DeepSeek",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchDeepSeekStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectDeepSeekApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "deepseek-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchDeepSeekStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyDeepSeekToIntelligence = (model = "deepseek-v4-flash") =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai_compatible:deepseek:${model}` },
    "runtime",
    true
  );

export type DashScopeAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchDashScopeStatus = async (
  agentId?: string | null
): Promise<DashScopeAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "dashscope-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (
      data?.status === "active" ||
      data?.provider === "dashscope" ||
      data?.provider === "qwen"
    ) {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectDashScopeApiKey = (apiKey: string, agentId?: string | null) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "dashscope",
      label: "DashScope (Qwen)",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchDashScopeStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectDashScopeApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "dashscope-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchDashScopeStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyDashScopeToIntelligence = (model = "qwen-plus") =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai_compatible:dashscope:${model}` },
    "runtime",
    true
  );

export type GoogleAiAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchGoogleAiStatus = async (
  agentId?: string | null
): Promise<GoogleAiAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "google-ai-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (data?.status === "active" || data?.provider === "google_ai") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectGoogleAiApiKey = (apiKey: string, agentId?: string | null) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "google_ai",
      label: "Google AI Studio",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchGoogleAiStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectGoogleAiApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "google-ai-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchGoogleAiStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyGoogleAiToIntelligence = (model = "gemini-2.5-flash") =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai_compatible:google_ai:${model}` },
    "runtime",
    true
  );

export type XaiAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchXaiStatus = async (
  agentId?: string | null
): Promise<XaiAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "xai-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (data?.status === "active" || data?.provider === "xai") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectXaiApiKey = (apiKey: string, agentId?: string | null) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "xai",
      label: "xAI Console",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchXaiStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectXaiApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "xai-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchXaiStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyXaiToIntelligence = (model = "grok-4.5") =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai_compatible:xai:${model}` },
    "runtime",
    true
  );

export type ZaiAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchZaiStatus = async (
  agentId?: string | null
): Promise<ZaiAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "zai-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (data?.status === "active" || data?.provider === "zai") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectZaiApiKey = (apiKey: string, agentId?: string | null) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "zai",
      label: "Z.AI Platform",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchZaiStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectZaiApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "zai-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchZaiStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyZaiToIntelligence = (model = "glm-5.3") =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai_compatible:zai:${model}` },
    "runtime",
    true
  );

export type MinimaxAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchMinimaxStatus = async (
  agentId?: string | null
): Promise<MinimaxAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "minimax-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (data?.status === "active" || data?.provider === "minimax") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectMinimaxApiKey = (apiKey: string, agentId?: string | null) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "minimax",
      label: "MiniMax",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchMinimaxStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectMinimaxApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "minimax-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchMinimaxStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyMinimaxToIntelligence = (model = "MiniMax-M3") =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai_compatible:minimax:${model}` },
    "runtime",
    true
  );

export type CustomOpenAiAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
  baseUrl?: string;
};

export const fetchCustomOpenAiStatus = async (
  agentId?: string | null
): Promise<CustomOpenAiAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "custom-openai-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | {
          provider?: string;
          status?: string;
          masked_token?: string;
          base_url?: string;
        }
      | undefined;
    if (data?.status === "active" || data?.provider === "custom_openai") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
        baseUrl: data.base_url,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectCustomOpenAi = (
  apiKey: string,
  baseUrl: string,
  agentId?: string | null
) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "custom_openai",
      label: "Custom OpenAI-compatible",
      api_key: apiKey,
      base_url: baseUrl,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchCustomOpenAiStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectCustomOpenAi = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "custom-openai-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchCustomOpenAiStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyCustomOpenAiToIntelligence = (model: string) =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai_compatible:custom_openai:${model}` },
    "runtime",
    true
  );

export type ZaiCodingAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchZaiCodingStatus = async (
  agentId?: string | null
): Promise<ZaiCodingAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "zai-coding-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (data?.status === "active" || data?.provider === "zai_coding") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectZaiCodingApiKey = (apiKey: string, agentId?: string | null) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "zai_coding",
      label: "Z.AI GLM Coding Plan",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchZaiCodingStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectZaiCodingApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "zai-coding-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchZaiCodingStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyZaiCodingToIntelligence = (model = "glm-5.1") =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai_compatible:zai_coding:${model}` },
    "runtime",
    true
  );

export type OpencodeGoAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchOpencodeGoStatus = async (
  agentId?: string | null
): Promise<OpencodeGoAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "opencode-go-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (data?.status === "active" || data?.provider === "opencode_go") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectOpencodeGoApiKey = (apiKey: string, agentId?: string | null) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "opencode_go",
      label: "OpenCode Go",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchOpencodeGoStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectOpencodeGoApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "opencode-go-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchOpencodeGoStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyOpencodeGoToIntelligence = (model = "kimi-k3") =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai_compatible:opencode_go:${model}` },
    "runtime",
    true
  );

export type OpencodeConsoleAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchOpencodeConsoleStatus = async (
  agentId?: string | null
): Promise<OpencodeConsoleAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "opencode-console-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (data?.status === "active" || data?.provider === "opencode_console") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectOpencodeConsoleApiKey = (
  apiKey: string,
  agentId?: string | null
) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "opencode_console",
      label: "OpenCode Console",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchOpencodeConsoleStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectOpencodeConsoleApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "opencode-console-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchOpencodeConsoleStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyOpencodeConsoleToIntelligence = (model = "kimi-k3") =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai_compatible:opencode_console:${model}` },
    "runtime",
    true
  );

/** Live model list from the Console API for the connected vault key. */
export const fetchOpencodeConsoleModels = async (): Promise<string[]> => {
  try {
    const data = await api<{ models?: unknown }>("/ai/opencode-console/models");
    if (Array.isArray(data.models)) {
      return data.models.filter((m): m is string => typeof m === "string");
    }
  } catch {
    /* fall back to the static catalog */
  }
  return [];
};

export type DigitalOceanInferenceAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchDigitalOceanInferenceStatus = async (
  agentId?: string | null
): Promise<DigitalOceanInferenceAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "digitalocean-inference-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (
      data?.status === "active" ||
      data?.provider === "digitalocean_inference"
    ) {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectDigitalOceanInferenceApiKey = (
  apiKey: string,
  agentId?: string | null
) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "digitalocean_inference",
      label: "DigitalOcean Inference",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchDigitalOceanInferenceStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectDigitalOceanInferenceApiKey = (
  agentId?: string | null
) =>
  deleteRecordApi(
    "ProviderCredential",
    "digitalocean-inference-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchDigitalOceanInferenceStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyDigitalOceanInferenceToIntelligence = (
  model = "llama3.3-70b-instruct"
) =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    {
      model_id: `provider:openai_compatible:digitalocean_inference:${model}`,
    },
    "runtime",
    true
  );

export type SnowflakeCortexAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
  baseUrl?: string;
};

export const fetchSnowflakeCortexStatus = async (
  agentId?: string | null
): Promise<SnowflakeCortexAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "snowflake-cortex-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | {
          provider?: string;
          status?: string;
          masked_token?: string;
          base_url?: string;
        }
      | undefined;
    if (data?.status === "active" || data?.provider === "snowflake_cortex") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
        baseUrl: data.base_url,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectSnowflakeCortex = (
  apiKey: string,
  accountUrl: string,
  agentId?: string | null
) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "snowflake_cortex",
      label: "Snowflake Cortex",
      api_key: apiKey,
      base_url: accountUrl,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchSnowflakeCortexStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectSnowflakeCortex = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "snowflake-cortex-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchSnowflakeCortexStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applySnowflakeCortexToIntelligence = (
  model = "claude-sonnet-4-5"
) =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai_compatible:snowflake_cortex:${model}` },
    "runtime",
    true
  );

export type MinimaxTokenAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchMinimaxTokenStatus = async (
  agentId?: string | null
): Promise<MinimaxTokenAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "minimax-token-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (data?.status === "active" || data?.provider === "minimax_token") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectMinimaxTokenApiKey = (apiKey: string, agentId?: string | null) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "minimax_token",
      label: "MiniMax Token Plan",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchMinimaxTokenStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectMinimaxTokenApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "minimax-token-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchMinimaxTokenStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyMinimaxTokenToIntelligence = (model = "MiniMax-M3") =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai_compatible:minimax_token:${model}` },
    "runtime",
    true
  );

export type KimiCodeAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchKimiCodeStatus = async (
  agentId?: string | null
): Promise<KimiCodeAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "kimi-code-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (data?.status === "active" || data?.provider === "kimi_code") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectKimiCodeApiKey = (apiKey: string, agentId?: string | null) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "kimi_code",
      label: "Kimi Code",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchKimiCodeStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectKimiCodeApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "kimi-code-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchKimiCodeStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyKimiCodeToIntelligence = (model = "k3") =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai_compatible:kimi_code:${model}` },
    "runtime",
    true
  );

export type PoeAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchPoeStatus = async (
  agentId?: string | null
): Promise<PoeAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "poe-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (data?.status === "active" || data?.provider === "poe") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectPoeApiKey = (apiKey: string, agentId?: string | null) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "poe",
      label: "Poe",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchPoeStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectPoeApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "poe-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchPoeStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyPoeToIntelligence = (model = "Claude-Sonnet-4.6") =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai_compatible:poe:${model}` },
    "runtime",
    true
  );

export type OpencodeZenAuthStatus = {
  connected: boolean;
  source: "env" | "vault" | "none";
  masked?: string;
};

export const fetchOpencodeZenStatus = async (
  agentId?: string | null
): Promise<OpencodeZenAuthStatus> => {
  try {
    const row = await fetchRecord(
      "ProviderCredential",
      "opencode-zen-api-key",
      vaultScopeOpts(agentId)
    );
    const data = row?.data as
      | { provider?: string; status?: string; masked_token?: string }
      | undefined;
    if (data?.status === "active" || data?.provider === "opencode_zen") {
      return {
        connected: true,
        source: "vault",
        masked: data.masked_token,
      };
    }
  } catch {
    /* not connected */
  }
  return { connected: false, source: "none" };
};

export const connectOpencodeZenApiKey = (apiKey: string, agentId?: string | null) =>
  createRecordApi(
    "ProviderCredential",
    {
      ...vaultAgentPayload(agentId),
      provider: "opencode_zen",
      label: "OpenCode Zen",
      api_key: apiKey,
    },
    vaultScopeOpts(agentId)
  )
    .then(() => fetchOpencodeZenStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const disconnectOpencodeZenApiKey = (agentId?: string | null) =>
  deleteRecordApi(
    "ProviderCredential",
    "opencode-zen-api-key",
    undefined,
    vaultScopeOpts(agentId)
  )
    .then(() => fetchOpencodeZenStatus(agentId))
    .then((status) => ({ ok: true, status }));

export const applyOpencodeZenToIntelligence = (model = "kimi-k3") =>
  actionDto<{ ok: boolean }>(
    "ModelRuntime",
    "select_model",
    { model_id: `provider:openai_compatible:opencode_zen:${model}` },
    "runtime",
    true
  );

export type CatalogModelSource = "local" | "cursor" | "provider" | "remote";

export interface CatalogModel {
  id: string;
  source: CatalogModelSource;
  label: string;
  path?: string;
  model?: string;
  endpointId?: string;
  provider?: "openai" | "anthropic" | "openai_compatible";
  transport?: string;
  multimodal?: boolean;
  active?: boolean;
  managedGodModeInference?: boolean;
}

export const fetchModelCatalog = () =>
  api<{ models: CatalogModel[]; active: CatalogModel | null }>("/ai/model-catalog");

export const selectIntelligenceModel = (body: {
  id?: string;
  source: CatalogModelSource;
  path?: string;
  model?: string;
  provider?: "openai" | "anthropic" | "openai_compatible";
  endpointId?: string;
  transport?: string;
  apiKeyRef?: string;
}) =>
  actionDto<{ ok: true; active: CatalogModel }>(
    "ModelRuntime",
    "select_model",
    {
      model_id:
        body.id ??
        (body.source === "local"
          ? `local:${body.path}`
          : body.source === "remote"
            ? `remote:${body.endpointId}`
            : body.source === "cursor"
              ? `cursor:${body.model}`
              : body.transport
                ? `provider:openai_compatible:${body.transport}:${body.model}`
                : `provider:${body.provider ?? "openai"}:${body.model}`),
    },
    "runtime",
    true
  );

export const truncateAiChat = (chatId: string, afterMessageId: string) =>
  actionDto<{ deleted: number }>(
    "ChatSession",
    "truncate",
    { after_message_id: afterMessageId },
    chatId,
    true
  );

export const deleteAiChatMessage = (chatId: string, messageId: string) => {
  void chatId;
  return deleteDto("ChatMessage", messageId);
};

export interface AiRepoMentionPath {
  path: string;
  type: "file" | "dir";
}

export const fetchRepoMentionPaths = (q = "") =>
  api<{ paths: AiRepoMentionPath[] }>(
    `/ai/coding/mention-paths${q ? `?q=${encodeURIComponent(q)}` : ""}`
  );

export type CodingTreeEntry = {
  name: string;
  path: string;
  type: "file" | "dir";
};

export type CodingTreeResponse = {
  path: string;
  root: string;
  entries: CodingTreeEntry[];
  codingDisabled?: boolean;
};

function codingQs(agentId?: string, extra?: Record<string, string>): string {
  const params = new URLSearchParams(extra);
  if (agentId) params.set("agentId", agentId);
  const s = params.toString();
  return s ? `?${s}` : "";
}

export const fetchCodingTree = (path = ".", agentId?: string) =>
  api<CodingTreeResponse>(
    `/ai/coding/tree${codingQs(agentId, { path })}`
  );

/* ----------------------------- Browser stage ----------------------------- */

export type BrowserSession = {
  id: string;
  agentId: string;
  tenantId: string;
  url: string;
  title: string;
  mode: "agent" | "paused" | "human";
  stepCount: number;
  maxSteps: number;
  allowHosts: string[];
  createdAt: string;
  updatedAt: string;
  profileDir: string;
};

export const fetchBrowserStatus = () =>
  api<{ allowed: boolean; message: string | null }>("/ai/browser/status");

export const fetchBrowserSessions = (agentId?: string) =>
  api<{ sessions: BrowserSession[] }>(
    `/ai/browser/sessions${codingQs(agentId)}`
  );

export const fetchBrowserFrame = (sessionId: string) =>
  api<{
    frame: { mimeType: string; dataBase64: string; url: string };
  }>(`/ai/browser/sessions/${encodeURIComponent(sessionId)}/frame`);

export const browserSessionSetMode = (
  sessionId: string,
  mode: "agent" | "paused" | "human"
) =>
  api<{ session: BrowserSession }>(
    `/ai/browser/sessions/${encodeURIComponent(sessionId)}/mode`,
    { method: "POST", body: JSON.stringify({ mode }) }
  );

export const browserSessionClose = (sessionId: string) =>
  api<{ ok: boolean }>(
    `/ai/browser/sessions/${encodeURIComponent(sessionId)}`,
    { method: "DELETE" }
  );

/* ----------------------------- Computer Use ----------------------------- */

export type ComputerSession = {
  id: string;
  agentId: string;
  tenantId: string;
  title: string;
  mode: "agent" | "paused" | "human";
  novncUrl: string | null;
  screenshotDataUrl: string | null;
  createdAt: string;
  updatedAt: string;
};

export const fetchComputerStatus = () =>
  api<{ allowed: boolean; message: string | null }>("/ai/computer/status");

export const fetchComputerSessions = (agentId?: string) =>
  api<{ sessions: ComputerSession[] }>(
    `/ai/computer/sessions${codingQs(agentId)}`
  );

export const computerSessionSetMode = (
  sessionId: string,
  mode: "agent" | "paused" | "human"
) =>
  api<{ session: ComputerSession }>(
    `/ai/computer/sessions/${encodeURIComponent(sessionId)}/mode`,
    { method: "POST", body: JSON.stringify({ mode }) }
  );

export const computerSessionClose = (sessionId: string) =>
  api<{ ok: boolean }>(
    `/ai/computer/sessions/${encodeURIComponent(sessionId)}`,
    { method: "DELETE" }
  );

export type CodingGitStatus = {
  branch: string;
  dirtyCount: number;
  ahead: number;
  behind: number;
  porcelain: string;
  branches: string[];
  remotes: string[];
  summary: string;
};

export const fetchCodingGitStatus = (agentId?: string) =>
  api<CodingGitStatus>(`/ai/coding/git/status${codingQs(agentId)}`);

export const fetchCodingGitDiff = (opts?: {
  staged?: boolean;
  path?: string;
  agentId?: string;
}) => {
  const extra: Record<string, string> = {};
  if (opts?.staged) extra.staged = "1";
  if (opts?.path) extra.path = opts.path;
  return api<{ diff: string; staged: boolean }>(
    `/ai/coding/git/diff${codingQs(opts?.agentId, extra)}`
  );
};

export const fetchCodingFile = (path: string, agentId?: string) =>
  api<{ path: string; content: string }>(
    `/ai/coding/file${codingQs(agentId, { path })}`
  );

export const saveCodingFile = (
  path: string,
  content: string,
  agentId?: string
) =>
  api<{ path: string; bytes: number; created: boolean }>("/ai/coding/file", {
    method: "PUT",
    body: JSON.stringify({ path, content, agentId }),
  });

export const createCodingFile = (
  path: string,
  content = "",
  agentId?: string
) =>
  api<{ path: string; bytes: number; created: boolean }>("/ai/coding/file", {
    method: "POST",
    body: JSON.stringify({ path, content, agentId }),
  });

export const createCodingDir = (path: string, agentId?: string) =>
  api<{ path: string; created: boolean }>("/ai/coding/mkdir", {
    method: "POST",
    body: JSON.stringify({ path, agentId }),
  });

export const renameCodingPath = (
  from: string,
  to: string,
  agentId?: string
) =>
  api<{ from: string; to: string }>("/ai/coding/rename", {
    method: "POST",
    body: JSON.stringify({ from, to, agentId }),
  });

export const deleteCodingPath = (path: string, agentId?: string) => {
  const qs = codingQs(agentId, { path });
  return api<{ path: string; deleted: boolean; type: "file" | "dir" | null }>(
    `/ai/coding/file${qs}`,
    { method: "DELETE" }
  );
};

export type CodingTerminalDone = {
  exitCode: number | null;
  signal: string | null;
  cwd: string;
  timedOut: boolean;
  sandboxed: boolean;
  netMode: string | null;
};

export type CodingTerminalSession = {
  sessionId: string;
  name: string;
  cwd: string;
  running: boolean;
  sandboxed: boolean;
  netMode: string;
  lastLine: string;
  attachedClients: number;
  exitCode: number | null;
  createdAt: number;
};

export const listCodingTerminalSessions = (agentId?: string) =>
  api<{ sessions: CodingTerminalSession[] }>(
    `/ai/coding/terminal/sessions${codingQs(agentId)}`
  );

export const createCodingTerminalSession = (
  body: { cwd?: string; name?: string; shell?: string },
  agentId?: string
) =>
  api<CodingTerminalSession>("/ai/coding/terminal/sessions", {
    method: "POST",
    body: JSON.stringify({ ...body, agentId }),
  });

export const closeCodingTerminalSession = (
  sessionId: string,
  agentId?: string
) =>
  api<{ sessionId: string; closed: boolean }>(
    `/ai/coding/terminal/sessions/${encodeURIComponent(sessionId)}${codingQs(agentId)}`,
    { method: "DELETE" }
  );

/** Authenticated WS for shared PTY attach (#162). */
export function connectCodingTerminalWs(handlers: {
  onMessage?: (msg: unknown) => void;
  onOpen?: () => void;
  onClose?: (ev: CloseEvent, meta: { closedByClient: boolean }) => void;
  onError?: () => void;
}): { send: (msg: object) => void; close: () => void } {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const host = window.location.host;
  const tenantId = getActiveTenantId();
  const params = new URLSearchParams();
  if (tenantId) params.set("tenantId", tenantId);
  const sessionToken = allowSessionTokenFallback ? readSessionToken() : null;
  if (sessionToken) params.set("session", sessionToken);
  const qs = params.size ? `?${params.toString()}` : "";
  const ws = new WebSocket(`${protocol}//${host}/ws/terminal${qs}`);
  let closedByClient = false;

  ws.onopen = () => handlers.onOpen?.();
  ws.onmessage = (ev) => {
    try {
      handlers.onMessage?.(JSON.parse(String(ev.data)));
    } catch {
      /* ignore */
    }
  };
  ws.onerror = () => {
    if (!closedByClient) handlers.onError?.();
  };
  ws.onclose = (ev) => {
    handlers.onClose?.(ev, { closedByClient });
  };

  return {
    send: (msg) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
      else {
        ws.addEventListener(
          "open",
          () => ws.send(JSON.stringify(msg)),
          { once: true }
        );
      }
    },
    close: () => {
      closedByClient = true;
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "detach" }));
        }
      } catch {
        /* ignore */
      }
      ws.close();
    },
  };
}

/** SSE command runner for Coding workspace Terminal tab (#148). Returns abort fn. */
export function streamCodingTerminal(
  req: { command: string; cwd?: string; timeoutMs?: number; agentId?: string },
  handlers: {
    onOutput?: (chunk: { stream: "stdout" | "stderr"; text: string }) => void;
    onDone?: (done: CodingTerminalDone) => void;
    onError?: (error: string) => void;
  }
): () => void {
  const controller = new AbortController();

  (async () => {
    try {
      const tenantId = getActiveTenantId();
      const sessionToken = allowSessionTokenFallback ? readSessionToken() : null;
      const headers = new Headers({ "Content-Type": "application/json" });
      if (tenantId) headers.set("X-Tenant-Id", tenantId);
      if (sessionToken) {
        headers.set("Authorization", `Bearer ${sessionToken}`);
        headers.set("X-Godmode-Session", sessionToken);
      }
      // Keep first fetch arg statically analyzable for kernel mutation audit.
      const res = await fetch(`${API_BASE}/ai/coding/terminal/run`, {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({
          command: req.command,
          cwd: req.cwd,
          timeoutMs: req.timeoutMs,
          agentId: req.agentId,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: res.statusText }));
        handlers.onError?.(
          (err as { error?: string }).error ?? res.statusText
        );
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";
        for (const block of events) {
          let event = "message";
          let data = "";
          for (const line of block.split("\n")) {
            if (line.startsWith("event: ")) event = line.slice(7).trim();
            else if (line.startsWith("data: ")) data += line.slice(6);
          }
          if (!data) continue;
          let parsed: Record<string, unknown>;
          try {
            parsed = JSON.parse(data);
          } catch {
            continue;
          }
          if (event === "output") {
            handlers.onOutput?.({
              stream: parsed.stream as "stdout" | "stderr",
              text: String(parsed.text ?? ""),
            });
          } else if (event === "done") {
            handlers.onDone?.(parsed as unknown as CodingTerminalDone);
          } else if (event === "error") {
            handlers.onError?.(String(parsed.error ?? "terminal error"));
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        handlers.onError?.(err instanceof Error ? err.message : String(err));
      }
    }
  })();

  return () => controller.abort();
}

export const enqueueAiJob = (body: {
  prompt?: string;
  workflowId?: string;
  priority?: number;
  context?: Record<string, unknown>;
  adapterIds?: string[];
}) => actionDto<AiQueueJob>("PromptQueueJob", "enqueue", {
  prompt: body.prompt,
  workflow_id: body.workflowId,
  priority: body.priority,
  context: body.context,
  adapter_ids: body.adapterIds,
}, undefined, true);
export const cancelAiQueueJob = (id: string) =>
  actionDto<{ ok: boolean }>("PromptQueueJob", "cancel", {}, id, true);
export const fetchAiWorkflows = (agentId = "intelligence") =>
  api<{ workflows: AiWorkflow[] }>(
    `/ai/workflows?agentId=${encodeURIComponent(agentId)}`
  );
export const updateAiWorkflow = (
  id: string,
  patch: { name?: string; config?: unknown; enabled?: boolean }
) => {
  const data: Record<string, unknown> = {};
  if (patch.name !== undefined) data.name = patch.name;
  if (patch.config !== undefined) data.config_json = patch.config;
  if (patch.enabled !== undefined) data.enabled = patch.enabled;
  return updateDto<AiWorkflow>("Workflow", id, data);
};
export const createAiWorkflow = (name: string, config?: unknown, agentId = "intelligence") =>
  createDto<AiWorkflow>("Workflow", {
    name,
    config_json: config ?? { nodes: [], edges: [], triggers: [] },
    agent_id: agentId,
  });
export const deleteAiWorkflow = (id: string) => deleteDto("Workflow", id);

export const fetchActiveAgents = () =>
  api<{ activeAgentIds: string[] }>("/ai/agents/active");
export interface AiWorkflowRun {
  id: string;
  workflow_id: string;
  status: "running" | "awaiting_input" | "done" | "failed";
  card_id: string | null;
  awaiting_node_id: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
  trigger_input?: string | null;
  result_json?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
  workflow_name?: string | null;
}

export const fetchWorkflowRuns = (params?: { status?: string; cardId?: string }) => {
  const q = new URLSearchParams();
  if (params?.status) q.set("status", params.status);
  if (params?.cardId) q.set("cardId", params.cardId);
  const qs = q.toString();
  return api<{ runs: AiWorkflowRun[] }>(`/ai/workflows/runs${qs ? `?${qs}` : ""}`);
};
export const resumeWorkflowRun = (
  id: string,
  decision: "approve" | "request_changes",
  comments?: string
) =>
  actionDto<{ ok: boolean }>(
    "WorkflowRun",
    "resume",
    { decision, comments },
    id,
    true
  );
export const cancelWorkflowRun = (id: string) =>
  actionDto<{ ok: boolean }>("WorkflowRun", "cancel", {}, id, true);

export const fetchAiSchedules = () => api<{ schedules: AiSchedule[] }>("/ai/schedules");
export const createAiSchedule = (body: {
  workflowId: string;
  cronExpr: string;
  timezone?: string;
  enabled?: boolean;
}) => createDto<AiSchedule>("Schedule", {
  workflow_id: body.workflowId,
  cron_expr: body.cronExpr,
  timezone: body.timezone,
  enabled: body.enabled,
});
export const fetchAiProjects = (agentId = "intelligence") =>
  api<AiProjectsSnapshot>(`/ai/projects?agentId=${encodeURIComponent(agentId)}`);
export const createProjectCard = (body: {
  projectId?: string;
  agentId?: string;
  columnId?: string;
  title: string;
  description?: string;
  prompt?: string;
  contextJson?: unknown;
  tags?: string;
  dueAt?: string;
  priority?: number;
  parentCardId?: string;
  status?: string;
  assignedAgentId?: string;
}) =>
  createDto<AiProjectCard>(
    "TaskCard",
    {
      // Ownership via ?agentId= → ensureAgentProject; else personal ensureUserProject.
      column_id: body.columnId,
      title: body.title,
      description: body.description,
      prompt: body.prompt,
      context_json: body.contextJson,
      tags_json: body.tags,
      due_at: body.dueAt,
      priority: body.priority,
      parent_card_id: body.parentCardId,
      status: body.status,
      assigned_agent_id: body.assignedAgentId,
    },
    { agentId: body.agentId }
  );
export const moveProjectCard = (
  id: string,
  columnId: string,
  sortOrder?: number,
  agentId?: string
) =>
  actionDto<RecordRowClient>(
    "TaskCard",
    "move",
    { column_id: columnId, sort_order: sortOrder },
    id,
    false,
    { agentId }
  ).then(rowDto<AiProjectCard>);
export const updateProjectCard = (
  id: string,
  patch: {
    title?: string;
    description?: string;
    prompt?: string;
    contextJson?: unknown;
    tags?: string;
    dueAt?: string | null;
    columnId?: string;
    sortOrder?: number;
    priority?: number;
    parentCardId?: string | null;
    status?: string;
    assignedAgentId?: string | null;
    agentId?: string;
  }
) =>
  updateDto<AiProjectCard>(
    "TaskCard",
    id,
    {
      title: patch.title,
      description: patch.description,
      prompt: patch.prompt,
      context_json: patch.contextJson,
      tags_json: patch.tags,
      due_at: patch.dueAt,
      priority: patch.priority,
      parent_card_id: patch.parentCardId,
      assigned_agent_id: patch.assignedAgentId,
    },
    { agentId: patch.agentId }
  ).then(async (card) => {
    if (patch.columnId) {
      card = rowDto<AiProjectCard>(
        await actionDto<RecordRowClient>(
          "TaskCard",
          "move",
          { column_id: patch.columnId, sort_order: patch.sortOrder },
          id,
          false,
          { agentId: patch.agentId }
        )
      );
    }
    if (patch.status) {
      card = rowDto<AiProjectCard>(
        await actionDto<RecordRowClient>(
          "TaskCard",
          "transition",
          { status: patch.status },
          id,
          false,
          { agentId: patch.agentId }
        )
      );
    }
    return card;
  });
export const deleteProjectCard = (id: string, agentId?: string) =>
  deleteDto("TaskCard", id, { agentId });
export const fetchCardSubtasks = (id: string) =>
  api<AiCardSubtasks>(`/ai/projects/cards/${id}/subtasks`);
export const fetchCardComments = (id: string) =>
  api<{ comments: AiCardComment[] }>(`/ai/projects/cards/${id}/comments`);
export const addCardComment = (id: string, body: string, author: "user" | "agent" = "user") =>
  actionDto<RecordRowClient>("CardComment", "add_comment", {
    card_id: id,
    body,
    author,
  }).then(rowDto<AiCardComment>);
export const fetchWorkflowComments = (id: string) =>
  api<{ comments: AiWorkflowComment[] }>(`/ai/workflows/${id}/comments`);
export const addWorkflowComment = (id: string, body: string, author: "user" | "agent" = "user") =>
  createDto<AiWorkflowComment>("WorkflowComment", {
    workflow_id: id,
    body,
    author,
  });

/* ------------------------------ AI CALENDAR ----------------------------- */

export type AiCalendarKind = "event" | "task" | "appointment";

export interface AiCalendarEvent {
  id: string;
  agent_id: string;
  kind: AiCalendarKind;
  title: string;
  description: string | null;
  start_at: string;
  end_at: string | null;
  all_day: number;
  location: string | null;
  linked_card_id: string | null;
  linked_run_id: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export const fetchCalendarEvents = (
  agentId = "intelligence",
  range?: { from?: string; to?: string }
) => {
  const q = new URLSearchParams({ agentId });
  if (range?.from) q.set("from", range.from);
  if (range?.to) q.set("to", range.to);
  return api<{ events: AiCalendarEvent[] }>(`/ai/calendar/events?${q.toString()}`);
};

export const createCalendarEvent = (body: {
  agentId?: string;
  kind?: AiCalendarKind;
  title: string;
  description?: string;
  start_at: string;
  end_at?: string;
  all_day?: boolean;
  location?: string;
  linked_card_id?: string;
  linked_run_id?: string;
  status?: string;
}) =>
  createDto<AiCalendarEvent>(
    "CalendarEvent",
    {
      // Ownership via ?agentId= scope, not a writable CalendarEvent field.
      kind: body.kind,
      title: body.title,
      description: body.description,
      start_at: body.start_at,
      end_at: body.end_at,
      all_day: body.all_day,
      location: body.location,
      linked_card_id: body.linked_card_id,
      linked_run_id: body.linked_run_id,
      status: body.status,
    },
    { agentId: body.agentId }
  );

export const updateCalendarEvent = (
  id: string,
  patch: {
    title?: string;
    description?: string | null;
    start_at?: string;
    end_at?: string | null;
    all_day?: boolean;
    location?: string | null;
    kind?: AiCalendarKind;
    status?: string;
    agentId?: string;
  }
) => {
  const { agentId, ...data } = patch;
  return updateDto<AiCalendarEvent>("CalendarEvent", id, data, { agentId });
};

export const deleteCalendarEvent = (id: string, agentId?: string) =>
  deleteDto("CalendarEvent", id, { agentId });

export const fetchCalendarActivity = (
  agentId = "intelligence",
  range?: { from?: string; to?: string }
) => {
  const q = new URLSearchParams({ agentId });
  if (range?.from) q.set("from", range.from);
  if (range?.to) q.set("to", range.to);
  return api<{ runs: AiWorkflowRun[]; cards: AiProjectCard[] }>(
    `/ai/calendar/activity?${q.toString()}`
  );
};

// --- Per-user calendar & tasks (owner workspace tenant) ---

export type UserProductivityRole = "owner" | "viewer" | "editor";

export const fetchUserCalendarEvents = (
  range?: { from?: string; to?: string },
  userId?: string
) => {
  const q = new URLSearchParams();
  if (range?.from) q.set("from", range.from);
  if (range?.to) q.set("to", range.to);
  if (userId) q.set("userId", userId);
  const qs = q.toString();
  return api<{ events: AiCalendarEvent[]; role: UserProductivityRole; ownerUserId: string }>(
    `/user/calendar/events${qs ? `?${qs}` : ""}`
  );
};

export const createUserCalendarEvent = (body: {
  kind?: AiCalendarKind;
  title: string;
  description?: string;
  start_at: string;
  end_at?: string;
  all_day?: boolean;
  location?: string;
  linked_card_id?: string;
  linked_run_id?: string;
  status?: string;
}) =>
  createDto<AiCalendarEvent>("CalendarEvent", body);

export const updateUserCalendarEvent = (
  id: string,
  patch: {
    title?: string;
    description?: string | null;
    start_at?: string;
    end_at?: string | null;
    all_day?: boolean;
    location?: string | null;
    kind?: AiCalendarKind;
    status?: string;
  }
) =>
  updateDto<AiCalendarEvent>("CalendarEvent", id, patch);

export const deleteUserCalendarEvent = (id: string) =>
  deleteDto("CalendarEvent", id);

export const fetchUserCalendarActivity = (
  range?: { from?: string; to?: string },
  userId?: string
) => {
  const q = new URLSearchParams();
  if (range?.from) q.set("from", range.from);
  if (range?.to) q.set("to", range.to);
  if (userId) q.set("userId", userId);
  const qs = q.toString();
  return api<{
    runs: AiWorkflowRun[];
    cards: AiProjectCard[];
    role: UserProductivityRole;
    ownerUserId: string;
  }>(`/user/calendar/activity${qs ? `?${qs}` : ""}`);
};

export const fetchUserProjects = (userId?: string, projectId?: string) => {
  const params = new URLSearchParams();
  if (userId) params.set("userId", userId);
  if (projectId) params.set("projectId", projectId);
  const q = params.toString() ? `?${params}` : "";
  return api<
    AiProjectsSnapshot & {
      role: UserProductivityRole;
      ownerUserId: string;
      activeProjectId?: string;
    }
  >(`/user/projects${q}`);
};

export type UserTaskBoard = {
  id: string;
  name: string;
  user_id: string | null;
  archived_at: string | null;
  github_project_node_id: string | null;
  github_project_url: string | null;
  github_status_map_json: string | null;
  columns_json?: string | null;
  sync_enabled: number;
  last_synced_at: string | null;
  last_sync_error?: string | null;
  sync_started_at?: string | null;
  last_sync_attempt_at?: string | null;
};

export const createUserTaskBoard = (name: string) =>
  api<{ project: UserTaskBoard }>("/user/projects", {
    method: "POST",
    body: JSON.stringify({ name }),
  });

export const renameUserTaskBoard = (id: string, name: string) =>
  api<{ project: UserTaskBoard }>(`/user/projects/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });

export const archiveUserTaskBoard = (id: string) =>
  api<{ project: UserTaskBoard }>(
    `/user/projects/${encodeURIComponent(id)}/archive`,
    { method: "POST" }
  );

export const fetchGithubProjectsList = () =>
  api<{
    projects: Array<{
      id: string;
      title: string;
      url: string;
      number: number;
      owner: string;
    }>;
  }>("/user/github/projects");

export const fetchGithubReposList = () =>
  api<{
    repos: Array<{ fullName: string; private: boolean }>;
  }>("/user/github/repos");

/** Archive linked Project item (Issue/PR kept), then remove local card. */
export const archiveUserProjectCard = (id: string) =>
  actionDto<{ ok: boolean; archived?: boolean }>(
    "TaskCard",
    "archive_from_project",
    {},
    id,
    true
  );

export const linkUserBoardGithub = (
  boardId: string,
  body: { projectNodeId: string; statusMap?: Record<string, string> }
) =>
  api<{ project: UserTaskBoard }>(
    `/user/projects/${encodeURIComponent(boardId)}/github/link`,
    { method: "POST", body: JSON.stringify(body) }
  );

export const unlinkUserBoardGithub = (boardId: string) =>
  api<{ project: UserTaskBoard }>(
    `/user/projects/${encodeURIComponent(boardId)}/github/unlink`,
    { method: "POST" }
  );

export const syncUserBoardGithub = (boardId: string) =>
  api<{
    project: UserTaskBoard;
    pulled: number;
    created: number;
    updated: number;
  }>(`/user/projects/${encodeURIComponent(boardId)}/github/sync`, {
    method: "POST",
  });

export const fetchGithubProjectMeta = (projectNodeId: string) =>
  api<{
    id: string;
    title: string;
    url: string;
    statusOptions: Array<{ id: string; name: string }>;
    statusFieldId: string | null;
    defaultStatusMap: Record<string, string>;
  }>(
    `/user/github/projects/meta?projectNodeId=${encodeURIComponent(projectNodeId)}`
  );

export const updateUserBoardStatusMap = (
  boardId: string,
  statusMap: Record<string, string>
) =>
  api<{ project: UserTaskBoard }>(
    `/user/projects/${encodeURIComponent(boardId)}/github/status-map`,
    { method: "POST", body: JSON.stringify({ statusMap }) }
  );

export const updateUserBoardColumns = (
  boardId: string,
  columns: BoardColumnDef[],
  fallbackColumnId?: string
) =>
  api<{ project: UserTaskBoard; columns: AiProjectColumn[] }>(
    `/user/projects/${encodeURIComponent(boardId)}/columns`,
    {
      method: "PUT",
      body: JSON.stringify({ columns, fallbackColumnId }),
    }
  );

export const fetchGithubIntegrationStatus = () =>
  actionDto<{
    connected: boolean;
    login: string | null;
    configured: boolean;
    githubApp?: boolean;
    installationId?: number | null;
    installUrl?: string | null;
  }>("GithubIntegration", "status", {});

export const startGithubIntegrationConnect = (opts?: { returnPath?: string }) =>
  actionDto<{ url: string }>(
    "GithubIntegration",
    "start_connect",
    opts?.returnPath ? { returnPath: opts.returnPath } : {},
    undefined,
    true
  );

export const disconnectGithubIntegration = () =>
  actionDto<{ ok: boolean }>(
    "GithubIntegration",
    "disconnect",
    {},
    undefined,
    true
  );

export type ReleaseSubmission = {
  id: string;
  target: string;
  owner: string;
  repo: string;
  tag: string;
  title: string | null;
  status: "draft" | "published" | "failed" | "staged";
  github_release_id: number | null;
  html_url: string | null;
  download_count: number;
  metrics_json: string | null;
  error: string | null;
  support_ticket_id: string | null;
  task_card_id: string | null;
  created_at: string;
  updated_at: string;
};

export type ReleaseSubmissionMetrics = {
  total: number;
  draft: number;
  published: number;
  failed: number;
  staged: number;
  downloadCount: number;
};

export const fetchReleaseSubmissions = (limit = 50) =>
  api<{
    submissions: ReleaseSubmission[];
    metrics: ReleaseSubmissionMetrics;
    target: string;
  }>(`/release-submissions?limit=${limit}`);

export type PublisherConnector = {
  id: string;
  title: string;
  description: string;
  kind: "store" | "channel";
  source: "core" | "plugin";
  pluginId?: string;
  installHint: string;
  vaultConnect?: string;
  tools: {
    prepare?: string;
    submit: string;
    publish?: string;
    list?: string;
  };
  pagePath?: string;
  docsPath?: string;
};

export const fetchPublisherConnectors = () =>
  api<{ connectors: PublisherConnector[] }>("/publisher-connectors");

export const refreshReleaseSubmission = (id: string) =>
  api<{ submission: ReleaseSubmission }>(`/release-submissions/${id}/refresh`, {
    method: "POST",
  });

export const promoteSupportTicketToKanban = (
  ticketId: string,
  body?: { title?: string }
) =>
  actionDto<{
    ok: boolean;
    cardId: string;
    projectId: string;
    columnId: string;
    title: string;
    supportTicketId: string;
  }>("SupportTicket", "promote_to_card", body ?? {}, ticketId, true);

export const createUserProjectCard = (body: {
  columnId?: string;
  title: string;
  description?: string;
  prompt?: string;
  contextJson?: unknown;
  tags?: string;
  dueAt?: string;
  priority?: number;
  parentCardId?: string;
  status?: string;
  assignedAgentId?: string;
  projectId?: string;
  /** Linked boards: draft (default), issue (needs githubRepo), or none (local only). */
  githubCreateMode?: "draft" | "issue" | "none";
  githubRepo?: string;
}) => {
  const data: Record<string, unknown> = {
    column_id: body.columnId,
    title: body.title,
    description: body.description,
    prompt: body.prompt,
    context_json: body.contextJson,
    tags_json: body.tags,
    due_at: body.dueAt,
    priority: body.priority,
    parent_card_id: body.parentCardId,
    status: body.status,
    assigned_agent_id: body.assignedAgentId,
    project_id: body.projectId,
  };
  if (body.githubCreateMode != null) {
    data.github_create_mode = body.githubCreateMode;
  }
  if (body.githubRepo != null) {
    data.github_repo = body.githubRepo;
  }
  return createDto<AiProjectCard>("TaskCard", data);
};

export const moveUserProjectCard = (id: string, columnId: string, sortOrder?: number) =>
  actionDto<RecordRowClient>(
    "TaskCard",
    "move",
    { column_id: columnId, sort_order: sortOrder },
    id
  ).then(rowDto<AiProjectCard>);

export const updateUserProjectCard = (
  id: string,
  patch: {
    title?: string;
    description?: string;
    prompt?: string;
    contextJson?: unknown;
    tags?: string;
    dueAt?: string | null;
    columnId?: string;
    sortOrder?: number;
    priority?: number;
    parentCardId?: string | null;
    status?: string;
    assignedAgentId?: string | null;
  }
) =>
  updateProjectCard(id, patch);

export const deleteUserProjectCard = (id: string) =>
  deleteDto("TaskCard", id);

export const fetchUserCardSubtasks = (id: string, userId?: string) => {
  const q = userId ? `?userId=${encodeURIComponent(userId)}` : "";
  return api<AiCardSubtasks>(`/user/projects/cards/${id}/subtasks${q}`);
};

export const fetchUserCardComments = (id: string, userId?: string) => {
  const q = userId ? `?userId=${encodeURIComponent(userId)}` : "";
  return api<{ comments: AiCardComment[] }>(`/user/projects/cards/${id}/comments${q}`);
};

export const addUserCardComment = (
  id: string,
  body: string,
  author: "user" | "agent" = "user",
  userId?: string
) => {
  void userId;
  return addCardComment(id, body, author);
};

export type GithubIssueComment = {
  id: number;
  body: string;
  createdAt: string;
  updatedAt: string;
  url: string;
  authorLogin: string;
  authorAvatarUrl: string | null;
};

export const fetchUserCardGithubComments = (id: string) =>
  api<{
    linked: boolean;
    repo: string | null;
    issueNumber: number | null;
    url: string | null;
    comments: GithubIssueComment[];
  }>(`/user/projects/cards/${encodeURIComponent(id)}/github/comments`);

export const postUserCardGithubComment = (id: string, body: string) =>
  api<{ comment: GithubIssueComment }>(
    `/user/projects/cards/${encodeURIComponent(id)}/github/comments`,
    { method: "POST", body: JSON.stringify({ body }) }
  );

export type GithubIssueTimelineEvent = {
  id: number;
  event: string;
  createdAt: string;
  actorLogin: string;
  actorAvatarUrl: string | null;
  summary: string;
};

export const fetchUserCardGithubTimeline = (id: string) =>
  api<{
    linked: boolean;
    repo: string | null;
    issueNumber: number | null;
    url: string | null;
    events: GithubIssueTimelineEvent[];
  }>(`/user/projects/cards/${encodeURIComponent(id)}/github/timeline`);

export function slugifyStructureId(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-+/g, "-");
}

export function isValidStructureSlug(s: string): boolean {
  return /^[a-z][a-z0-9-]*$/.test(s);
}

export async function createStructureDepartment(body: {
  id: string;
  label: string;
  icon?: string;
}) {
  return createDto<{ id: string; label: string; icon: string }>("StructureNode", {
    id: body.id,
    parent_id: null,
    label: body.label,
    icon: body.icon,
    kind: "department",
  });
}

export async function updateStructureDepartment(
  id: string,
  patch: { label?: string; icon?: string }
) {
  await updateRecordApi("StructureNode", id, patch);
  return { ok: true };
}

export async function deleteStructureDepartment(id: string) {
  return deleteDto("StructureNode", id);
}

export async function createStructureDivision(
  departmentId: string,
  body: { id: string; label: string; icon?: string; rightSidebar?: string | null }
) {
  return createDto<{ id: string }>("StructureNode", {
    id: body.id,
    parent_id: departmentId,
    label: body.label,
    icon: body.icon,
    kind: "division",
    right_sidebar: body.rightSidebar,
  });
}

export async function updateStructureDivision(
  departmentId: string,
  divisionId: string,
  patch: { label?: string; icon?: string; rightSidebar?: string | null }
) {
  await updateRecordApi("StructureNode", `${departmentId}-${divisionId}`, {
    label: patch.label,
    icon: patch.icon,
    right_sidebar: patch.rightSidebar,
  });
  return { ok: true };
}

export async function deleteStructureDivision(departmentId: string, divisionId: string) {
  return deleteDto("StructureNode", `${departmentId}-${divisionId}`);
}

export async function createStructurePage(
  departmentId: string,
  divisionId: string,
  body: { id: string; label: string; icon?: string; segment?: string }
) {
  return createDto<{ id: string }>("StructureNode", {
    id: body.id,
    parent_id: `${departmentId}-${divisionId}`,
    label: body.label,
    icon: body.icon,
    segment: body.segment,
    kind: "page",
  });
}

export async function updateStructurePage(
  departmentId: string,
  divisionId: string,
  pageId: string,
  patch: { label?: string; icon?: string; segment?: string }
) {
  await updateRecordApi(
    "StructureNode",
    `${departmentId}-${divisionId}-${pageId}`,
    patch
  );
  return { ok: true };
}

export async function deleteStructurePage(
  departmentId: string,
  divisionId: string,
  pageId: string
) {
  return deleteDto("StructureNode", `${departmentId}-${divisionId}-${pageId}`);
}

/* --------------------- Flattened structure node helpers --------------------- */

export interface StructureNodeDto {
  id: string;
  parentId: string | null;
  label: string;
  icon: string;
  segment: string;
  path: string;
  kind: string;
  objectType: string | null;
  rightSidebar: string | null;
  agentId: string | null;
  ownerKind: "person" | "agent" | "system";
  ownerId: string | null;
  builtIn: boolean;
  sortOrder: number;
  children: StructureNodeDto[];
}

export async function createStructureNode(body: {
  id: string;
  parentId?: string | null;
  label: string;
  icon?: string;
  segment?: string;
  kind?: string;
  rightSidebar?: string | null;
  objectType?: string | null;
  ownerKind?: "person" | "agent" | "system";
  ownerId?: string | null;
}) {
  const row = await createRecordApi("StructureNode", {
    id: body.id,
    // Omitting these lets the kernel apply the current user's Resources owner.
    ...(body.parentId !== undefined ? { parent_id: body.parentId } : {}),
    label: body.label,
    icon: body.icon ?? "folder",
    segment: body.segment,
    kind: body.kind,
    right_sidebar: body.rightSidebar,
    object_type: body.objectType,
    ...(body.ownerKind !== undefined ? { owner_kind: body.ownerKind } : {}),
    ...(body.ownerId !== undefined ? { owner_id: body.ownerId } : {}),
  });
  return {
    id: row.id,
    parentId: (row.data.parent_id as string | null) ?? null,
    label: String(row.data.label ?? ""),
    icon: String(row.data.icon ?? "folder"),
    segment: String(row.data.segment ?? ""),
    path: String(row.data.path ?? ""),
    kind: String(row.data.kind ?? "placeholder"),
    objectType: (row.data.object_type as string | null) ?? null,
    rightSidebar: (row.data.right_sidebar as string | null) ?? null,
    agentId: (row.data.agent_id as string | null) ?? null,
    ownerKind:
      row.data.owner_kind === "agent" || row.data.owner_kind === "system"
        ? row.data.owner_kind
        : "person",
    ownerId: (row.data.owner_id as string | null) ?? "self",
    builtIn: Boolean(row.data.built_in),
    sortOrder: Number(row.data.sort_order ?? 0),
    children: [],
  } satisfies StructureNodeDto;
}

export async function updateStructureNode(
  id: string,
  patch: {
    label?: string;
    icon?: string;
    segment?: string;
    kind?: string;
    rightSidebar?: string | null;
    parentId?: string | null;
    objectType?: string | null;
    ownerKind?: "person" | "agent" | "system";
    ownerId?: string | null;
  }
) {
  return updateRecordApi("StructureNode", id, {
    ...(patch.label !== undefined ? { label: patch.label } : {}),
    ...(patch.icon !== undefined ? { icon: patch.icon } : {}),
    ...(patch.segment !== undefined ? { segment: patch.segment } : {}),
    ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
    ...(patch.rightSidebar !== undefined
      ? { right_sidebar: patch.rightSidebar }
      : {}),
    ...(patch.parentId !== undefined ? { parent_id: patch.parentId } : {}),
    ...(patch.objectType !== undefined
      ? { object_type: patch.objectType }
      : {}),
    ...(patch.ownerKind !== undefined ? { owner_kind: patch.ownerKind } : {}),
    ...(patch.ownerId !== undefined ? { owner_id: patch.ownerId } : {}),
  });
}

export async function deleteStructureNode(id: string) {
  return deleteDto("StructureNode", id);
}

/** Move a node under a new parent (or to top-level with `null`). */
export async function reparentStructureNode(id: string, parentId: string | null) {
  return updateStructureNode(id, { parentId });
}

export async function reorderStructureNodes(
  parentId: string | null,
  orderedIds: string[]
) {
  return actionDto<{ ok: boolean }>("StructureNode", "reorder", {
    parent_id: parentId,
    ordered_ids: orderedIds,
  });
}

export interface StructureGraphLayoutDto {
  version: number;
  viewport?: { x: number; y: number; zoom: number };
  positions: Record<string, { x: number; y: number }>;
  collapsed: string[];
}

export async function fetchStructureGraph() {
  return api<{
    tree: { nodes: StructureNodeDto[] };
    layout: StructureGraphLayoutDto | null;
  }>("/structure/graph");
}

export async function saveStructureGraphLayout(layout: StructureGraphLayoutDto) {
  return actionDto<{ ok: boolean }>("StructureNode", "save_layout", { layout });
}

/** Attach (or detach with `null`) an agent on a structure node. */
export async function setNodeAgent(nodeId: string, agentId: string | null) {
  return actionDto<{ ok: boolean }>("StructureNode", "set_agent", {
    agent_id: agentId,
  }, nodeId);
}

export function connectWebSocket(onMessage: (data: unknown) => void): () => void {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const host = window.location.host;
  const tenantId = getActiveTenantId();
  const params = new URLSearchParams();
  if (tenantId) params.set("tenantId", tenantId);
  const sessionToken = allowSessionTokenFallback ? readSessionToken() : null;
  if (sessionToken) params.set("session", sessionToken);
  const qs = params.size ? `?${params.toString()}` : "";
  const ws = new WebSocket(`${protocol}//${host}/ws${qs}`);

  ws.onopen = () => {
    const tenantId = getActiveTenantId();
    if (tenantId) {
      ws.send(JSON.stringify({ type: "join_room", room: `tenant:${tenantId}` }));
    }
  };

  ws.onmessage = (ev) => {
    try {
      onMessage(JSON.parse(ev.data));
    } catch {
      /* ignore */
    }
  };

  return () => ws.close();
}

export interface StorageUsageEntry {
  id: string;
  label: string;
  path: string;
  bytes: number;
  bytesLabel: string;
  kind: string;
  detail?: string;
}

export interface StorageUsageReport {
  entries: StorageUsageEntry[];
  totalBytes: number;
  totalBytesLabel: string;
  diskFreeBytes: number | null;
  diskTotalBytes: number | null;
  diskFreeBytesLabel: string | null;
  diskTotalBytesLabel: string | null;
  largestTables: Array<{ name: string; bytes: number; rows: number }>;
  parquetDatasets: Array<{ dataset: string; bytes: number; files: number }>;
}

export function fetchStorageUsage() {
  return api<StorageUsageReport>("/storage/usage");
}

/* ----------------------------- Auth & tenants ----------------------------- */

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  isAdmin?: boolean;
  emailVerified?: boolean;
  mfaEnabled?: boolean;
  /** True for a public-graph visitor before Local or Cloud signup. */
  temporary?: boolean;
}

export interface TenantSummary {
  id: string;
  name: string;
  slug: string;
  role: string;
  is_operator: number;
}

export interface AuthSessionResponse {
  authenticated: boolean;
  visitor?: boolean;
  user?: AuthUser;
  tenantId?: string;
  tenantRole?: string;
  sessionToken?: string;
}

export function fetchAuthSession() {
  return api<AuthSessionResponse>("/auth/session").then((res) => {
    if (allowSessionTokenFallback && res.sessionToken) {
      writeSessionToken(res.sessionToken);
    }
    return res;
  });
}

export interface AdminUserRow {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  isAdmin: boolean;
  complimentaryCloudAccess?: boolean;
  complimentarySellerAccess?: boolean;
  createdAt: string;
  tenants: TenantSummary[];
}

export function loginPassword(email: string, password: string) {
  return api<{
    user: AuthUser;
    sessionToken?: string;
    mfaRequired?: boolean;
    mfaToken?: string;
    mfaSetupRequired?: boolean;
  }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  }).then((res) => {
    if (res.mfaRequired) return res;
    if (allowSessionTokenFallback && res.sessionToken) {
      clearActiveTenant();
      writeSessionToken(res.sessionToken);
    }
    return res;
  });
}

export function verifyMfaLogin(mfaToken: string, code: string) {
  return api<{ user: AuthUser; sessionToken?: string }>("/auth/mfa/verify-login", {
    method: "POST",
    body: JSON.stringify({ mfaToken, code }),
  }).then((res) => {
    if (allowSessionTokenFallback && res.sessionToken) {
      clearActiveTenant();
      writeSessionToken(res.sessionToken);
    }
    return res;
  });
}

export function requestEmailVerification(email: string) {
  return api<{ ok: boolean }>("/auth/request-verification", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

/** Authenticated resend for the current session user. Surfaces mail config/send errors. */
export function resendEmailVerification() {
  return api<{ ok: boolean; alreadyVerified?: boolean }>("/auth/resend-verification", {
    method: "POST",
    body: "{}",
  });
}

export function verifyEmailToken(token: string) {
  return api<{ ok: boolean }>("/auth/verify-email", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
}

export function forgotPassword(email: string) {
  return api<{ ok: boolean }>("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function resetPassword(token: string, newPassword: string) {
  return api<{ ok: boolean }>("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, newPassword }),
  });
}

export function fetchMfaStatus() {
  return api<{ enabled: boolean; required: boolean }>("/auth/mfa/status");
}

export function beginMfaEnroll() {
  return api<{
    secretBase32: string;
    otpauthUrl: string;
    recoveryCodes: string[];
  }>("/auth/mfa/begin", { method: "POST", body: "{}" });
}

export function confirmMfaEnroll(code: string) {
  return api<{ ok: boolean }>("/auth/mfa/confirm", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

export function disableMfa(code: string) {
  return api<{ ok: boolean }>("/auth/mfa/disable", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

export function fetchOauthProviders() {
  return api<{ google: boolean; github: boolean }>("/auth/oauth/providers");
}

export function startOauth(provider: "google" | "github") {
  return api<{ url: string }>(`/auth/oauth/${provider}/start`);
}

export function fetchAdminMarketplaceFees() {
  return api<{
    orders: Array<{
      id: string;
      amountCents: number;
      platformFeeCents: number;
      status: string;
      provider: string;
      sellerUserId: string | null;
      createdAt: string;
      deliveredAt: string | null;
    }>;
    totals: {
      paidCount: number;
      deliveredCount: number;
      amountCents: number;
      platformFeeCents: number;
    };
  }>("/admin/marketplace/fees");
}

export type AdminMarketplaceSellerRow = {
  id: string;
  userId: string;
  email: string | null;
  onboardingStatus: string;
  verifiedSeller: boolean;
  verifiedFrozen?: boolean;
  earnedTier?: number;
  verifiedTier?: number;
  listingCount?: number;
  updatedAt: string;
};

export function fetchAdminMarketplaceSellers(limit = 200) {
  const qs = new URLSearchParams({ limit: String(limit) });
  return api<{ sellers: AdminMarketplaceSellerRow[] }>(
    `/admin/marketplace/sellers?${qs}`
  );
}

export function setAdminMarketplaceSellerVerified(body: {
  userId: string;
  verifiedSeller: boolean;
}) {
  return api<{
    seller: {
      id: string;
      userId: string;
      verifiedSeller: boolean;
      verifiedFrozen?: boolean;
      earnedTier?: number;
      verifiedTier?: number;
      listingCount?: number;
      onboardingStatus: string;
      updatedAt: string;
    };
  }>("/admin/marketplace/sellers/verified", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function setAdminMarketplaceSellerFrozen(body: {
  userId: string;
  verifiedFrozen: boolean;
}) {
  return api<{
    seller: {
      id: string;
      userId: string;
      verifiedSeller: boolean;
      verifiedFrozen?: boolean;
      earnedTier?: number;
      verifiedTier?: number;
      listingCount?: number;
      onboardingStatus: string;
      updatedAt: string;
    };
  }>("/admin/marketplace/sellers/frozen", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function fetchAdminMarketplaceReviewQueue() {
  return actionDto<{ listings: MarketplaceListing[] }>(
    "MarketplaceListing",
    "list_review",
    {},
    undefined,
    true
  );
}

export function reviewAdminMarketplaceListing(
  listingId: string,
  action: "approve" | "reject"
) {
  return actionDto<{ listing: MarketplaceListing }>(
    "MarketplaceListing",
    "review",
    { action },
    listingId,
    true
  );
}

export type AdminRequestLogRow = {
  id: string;
  level: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  ip: string | null;
  userId: string | null;
  error: string | null;
  createdAt: string;
};

export function fetchAdminObservabilityRequests(opts?: {
  limit?: number;
  level?: "warn" | "error" | "all";
}) {
  const params = new URLSearchParams();
  if (opts?.limit) params.set("limit", String(opts.limit));
  if (opts?.level && opts.level !== "all") params.set("level", opts.level);
  const q = params.toString();
  return api<{ requests: AdminRequestLogRow[] }>(
    `/admin/observability/requests${q ? `?${q}` : ""}`
  );
}

export function fetchAdminBackupStatus() {
  return api<{
    backup: {
      status: string;
      localPath: string | null;
      remoteUri: string | null;
      error: string | null;
      updatedAt: string;
    } | null;
  }>("/admin/marketplace/backup-status");
}

export function triggerAdminPlatformBackup() {
  return api<{
    backup: {
      status: string;
      localPath: string | null;
      remoteUri: string | null;
      error: string | null;
      updatedAt: string;
    };
  }>("/admin/marketplace/backup", { method: "POST", body: "{}" });
}

export type AdminBackupStamp = {
  stamp: string;
  createdAt: string | null;
  hasManifest: boolean;
  bytes: number;
};

export function fetchAdminBackupStamps(limit = 30) {
  const q = new URLSearchParams({ limit: String(limit) });
  return api<{ stamps: AdminBackupStamp[] }>(
    `/admin/marketplace/backup/stamps?${q}`
  );
}

/** Download a closed backup stamp as tar.gz (platform admin only). */
export async function downloadAdminPlatformBackup(stamp?: string): Promise<void> {
  const tenantId = getActiveTenantId();
  const headers = new Headers();
  if (tenantId) headers.set("X-Tenant-Id", tenantId);
  const sessionToken = allowSessionTokenFallback ? readSessionToken() : null;
  if (sessionToken) {
    headers.set("Authorization", `Bearer ${sessionToken}`);
    headers.set("X-Godmode-Session", sessionToken);
  }
  const params = new URLSearchParams();
  if (stamp && stamp !== "latest") params.set("stamp", stamp);
  const q = params.toString();
  const apiPath = withSessionQuery(
    `/admin/marketplace/backup/download${q ? `?${q}` : ""}`,
    sessionToken
  );
  const res = await fetch(`${API_BASE}${apiPath}`, {
    credentials: "include",
    headers,
  });
  if (!res.ok) {
    if (res.status === 401) clearSessionToken();
    const payload = await res.json().catch(() => ({ error: res.statusText }));
    const error = (payload as { error?: unknown }).error;
    throw new ApiError(
      res.status,
      typeof error === "string" ? error : res.statusText
    );
  }
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition") ?? "";
  const match = /filename="([^"]+)"/i.exec(cd);
  const filename = match?.[1] ?? "godmode-backup.tar.gz";
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Download the active tenant workspace SQLite snapshot (owner only; #235). */
export async function downloadTenantDatabase(): Promise<void> {
  const tenantId = getActiveTenantId();
  const headers = new Headers();
  if (tenantId) headers.set("X-Tenant-Id", tenantId);
  const sessionToken = allowSessionTokenFallback ? readSessionToken() : null;
  if (sessionToken) {
    headers.set("Authorization", `Bearer ${sessionToken}`);
    headers.set("X-Godmode-Session", sessionToken);
  }
  const apiPath = withSessionQuery(`/tenant/database/download`, sessionToken);
  const res = await fetch(`${API_BASE}${apiPath}`, {
    credentials: "include",
    headers,
  });
  if (!res.ok) {
    if (res.status === 401) clearSessionToken();
    const payload = await res.json().catch(() => ({ error: res.statusText }));
    const error = (payload as { error?: unknown }).error;
    throw new ApiError(
      res.status,
      typeof error === "string" ? error : res.statusText
    );
  }
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition") ?? "";
  const match = /filename="([^"]+)"/i.exec(cd);
  const filename = match?.[1] ?? "godmode-workspace.sqlite";
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
}

export type AdminCodingAuthorityStatus = {
  kills: {
    global: { codingDisabled: boolean; buildsDisabled: boolean };
    tenants: Record<
      string,
      { codingDisabled: boolean; buildsDisabled: boolean }
    >;
  };
  quota: {
    limits: {
      terminalGlobal: number;
      terminalTenant: number;
      ptyMaxPerTenant: number;
      buildGlobal: number;
      buildTenant: number;
      buildMode: "off" | "ephemeral";
    };
    live: {
      terminalGlobalActive: number;
      terminalByTenant: Record<string, number>;
    };
  };
  tenants: Array<{
    id: string;
    name: string;
    isOperator: boolean;
    openPtySessions: number;
    terminalActive: number;
    codingDisabled: boolean;
    buildsDisabled: boolean;
  }>;
  supervisor: {
    ok: boolean;
    reachable: boolean;
    error?: string;
    concurrency?: {
      globalActive?: number;
      globalLimit?: number;
      tenantActive?: Record<string, number>;
      tenantLimit?: number;
    };
    defaultNet?: string;
    egressNetwork?: string;
  } | null;
  platform: {
    isSaas: boolean;
    saasAllowCodeAccess: boolean;
  };
};

export type AdminCodingAuthorityEvent = {
  tenantId: string;
  tenantName: string | null;
  agentId: string;
  userId: string | null;
  action: string;
  result: string;
  command: string | null;
  createdAt: string;
};

export function fetchAdminCodingStatus() {
  return api<AdminCodingAuthorityStatus>("/admin/authority/coding-status");
}

export function fetchAdminCodingEvents(opts?: { limit?: number }) {
  const params = new URLSearchParams();
  if (opts?.limit) params.set("limit", String(opts.limit));
  const q = params.toString();
  return api<{ events: AdminCodingAuthorityEvent[] }>(
    `/admin/authority/coding-events${q ? `?${q}` : ""}`
  );
}

export function setAdminCodingKillGlobal(body: {
  codingDisabled?: boolean;
  buildsDisabled?: boolean;
}) {
  return api<AdminCodingAuthorityStatus["kills"]>(
    "/admin/authority/coding-kills/global",
    { method: "POST", body: JSON.stringify(body) }
  );
}

export function setAdminCodingKillTenant(
  tenantId: string,
  body: { codingDisabled?: boolean; buildsDisabled?: boolean }
) {
  return api<AdminCodingAuthorityStatus["kills"]>(
    `/admin/authority/coding-kills/tenant/${encodeURIComponent(tenantId)}`,
    { method: "POST", body: JSON.stringify(body) }
  );
}

export type AdminSpendAuthorityStatus = {
  kills: {
    envDisabled: boolean;
    global: { spendDisabled: boolean };
    tenants: Record<string, { spendDisabled: boolean }>;
  };
  tenants: Array<{
    id: string;
    name: string;
    isOperator: boolean;
    spendDisabled: boolean;
  }>;
};

export type AdminSpendAuthorityEvent = {
  tenantId: string;
  tenantName: string | null;
  agentId: string;
  userId: string | null;
  action: string;
  result: string;
  command: string | null;
  createdAt: string;
};

export function fetchAdminSpendStatus() {
  return api<AdminSpendAuthorityStatus>("/admin/authority/spend-status");
}

export function fetchAdminSpendEvents(opts?: { limit?: number }) {
  const params = new URLSearchParams();
  if (opts?.limit) params.set("limit", String(opts.limit));
  const q = params.toString();
  return api<{ events: AdminSpendAuthorityEvent[] }>(
    `/admin/authority/spend-events${q ? `?${q}` : ""}`
  );
}

export function setAdminSpendKillGlobal(body: { spendDisabled: boolean }) {
  return api<AdminSpendAuthorityStatus["kills"]>(
    "/admin/authority/spend-kills/global",
    { method: "POST", body: JSON.stringify(body) }
  );
}

export function setAdminSpendKillTenant(
  tenantId: string,
  body: { spendDisabled: boolean }
) {
  return api<AdminSpendAuthorityStatus["kills"]>(
    `/admin/authority/spend-kills/tenant/${encodeURIComponent(tenantId)}`,
    { method: "POST", body: JSON.stringify(body) }
  );
}

export type AdminDeployAuthorityStatus = {
  kills: {
    envDisabled: boolean;
    global: { deployDisabled: boolean };
    tenants: Record<string, { deployDisabled: boolean }>;
  };
  tenants: Array<{
    id: string;
    name: string;
    isOperator: boolean;
    deployDisabled: boolean;
  }>;
};

export type AdminDeployAuthorityEvent = {
  tenantId: string;
  tenantName: string | null;
  agentId: string;
  userId: string | null;
  action: string;
  result: string;
  command: string | null;
  createdAt: string;
};

export function fetchAdminDeployStatus() {
  return api<AdminDeployAuthorityStatus>("/admin/authority/deploy-status");
}

export function fetchAdminDeployEvents(opts?: { limit?: number }) {
  const params = new URLSearchParams();
  if (opts?.limit) params.set("limit", String(opts.limit));
  const q = params.toString();
  return api<{ events: AdminDeployAuthorityEvent[] }>(
    `/admin/authority/deploy-events${q ? `?${q}` : ""}`
  );
}

export function setAdminDeployKillGlobal(body: { deployDisabled: boolean }) {
  return api<AdminDeployAuthorityStatus["kills"]>(
    "/admin/authority/deploy-kills/global",
    { method: "POST", body: JSON.stringify(body) }
  );
}

export function setAdminDeployKillTenant(
  tenantId: string,
  body: { deployDisabled: boolean }
) {
  return api<AdminDeployAuthorityStatus["kills"]>(
    `/admin/authority/deploy-kills/tenant/${encodeURIComponent(tenantId)}`,
    { method: "POST", body: JSON.stringify(body) }
  );
}

export type AdminDeleteAuthorityStatus = {
  kills: {
    envDisabled: boolean;
    global: { deleteDisabled: boolean };
    tenants: Record<string, { deleteDisabled: boolean }>;
  };
  tenants: Array<{
    id: string;
    name: string;
    isOperator: boolean;
    deleteDisabled: boolean;
  }>;
};

export type AdminDeleteAuthorityEvent = {
  tenantId: string;
  tenantName: string | null;
  agentId: string;
  userId: string | null;
  action: string;
  result: string;
  command: string | null;
  createdAt: string;
};

export function fetchAdminDeleteStatus() {
  return api<AdminDeleteAuthorityStatus>("/admin/authority/delete-status");
}

export function fetchAdminDeleteEvents(opts?: { limit?: number }) {
  const params = new URLSearchParams();
  if (opts?.limit) params.set("limit", String(opts.limit));
  const q = params.toString();
  return api<{ events: AdminDeleteAuthorityEvent[] }>(
    `/admin/authority/delete-events${q ? `?${q}` : ""}`
  );
}

export function setAdminDeleteKillGlobal(body: { deleteDisabled: boolean }) {
  return api<AdminDeleteAuthorityStatus["kills"]>(
    "/admin/authority/delete-kills/global",
    { method: "POST", body: JSON.stringify(body) }
  );
}

export function setAdminDeleteKillTenant(
  tenantId: string,
  body: { deleteDisabled: boolean }
) {
  return api<AdminDeleteAuthorityStatus["kills"]>(
    `/admin/authority/delete-kills/tenant/${encodeURIComponent(tenantId)}`,
    { method: "POST", body: JSON.stringify(body) }
  );
}

export type AdminSendAuthorityStatus = {
  kills: {
    envDisabled: boolean;
    global: { sendDisabled: boolean };
    tenants: Record<string, { sendDisabled: boolean }>;
  };
  tenants: Array<{
    id: string;
    name: string;
    isOperator: boolean;
    sendDisabled: boolean;
  }>;
};

export type AdminSendAuthorityEvent = {
  tenantId: string;
  tenantName: string | null;
  agentId: string;
  userId: string | null;
  action: string;
  result: string;
  command: string | null;
  createdAt: string;
};

export function fetchAdminSendStatus() {
  return api<AdminSendAuthorityStatus>("/admin/authority/send-status");
}

export function fetchAdminSendEvents(opts?: { limit?: number }) {
  const params = new URLSearchParams();
  if (opts?.limit) params.set("limit", String(opts.limit));
  const q = params.toString();
  return api<{ events: AdminSendAuthorityEvent[] }>(
    `/admin/authority/send-events${q ? `?${q}` : ""}`
  );
}

export function setAdminSendKillGlobal(body: { sendDisabled: boolean }) {
  return api<AdminSendAuthorityStatus["kills"]>(
    "/admin/authority/send-kills/global",
    { method: "POST", body: JSON.stringify(body) }
  );
}

export function setAdminSendKillTenant(
  tenantId: string,
  body: { sendDisabled: boolean }
) {
  return api<AdminSendAuthorityStatus["kills"]>(
    `/admin/authority/send-kills/tenant/${encodeURIComponent(tenantId)}`,
    { method: "POST", body: JSON.stringify(body) }
  );
}

export type AdminAuthorityAuditEvent = {
  domain: "coding" | "spend" | "deploy" | "delete" | "send" | "agent";
  tenantId: string;
  tenantName: string | null;
  agentId: string;
  userId: string | null;
  action: string;
  result: string;
  command: string | null;
  createdAt: string;
};

export function fetchAdminAuthorityAuditEvents(opts?: {
  limit?: number;
  domain?: string;
  tenantId?: string;
}) {
  const params = new URLSearchParams();
  if (opts?.limit) params.set("limit", String(opts.limit));
  if (opts?.domain) params.set("domain", opts.domain);
  if (opts?.tenantId) params.set("tenantId", opts.tenantId);
  const q = params.toString();
  return api<{ events: AdminAuthorityAuditEvent[] }>(
    `/admin/authority/audit-events${q ? `?${q}` : ""}`
  );
}

export type AdminAgentPauseAuthorityStatus = {
  kills: {
    envDisabled: boolean;
    global: { agentsPaused: boolean };
    tenants: Record<string, { agentsPaused: boolean }>;
  };
  tenants: Array<{
    id: string;
    name: string;
    isOperator: boolean;
    agentsPaused: boolean;
    agents: Array<{
      id: string;
      name: string;
      enabled: boolean;
      paused: boolean;
    }>;
  }>;
};

export function fetchAdminAgentPauseStatus() {
  return api<AdminAgentPauseAuthorityStatus>(
    "/admin/authority/agent-pause-status"
  );
}

export function setAdminAgentPauseKillGlobal(body: { agentsPaused: boolean }) {
  return api<AdminAgentPauseAuthorityStatus["kills"]>(
    "/admin/authority/agent-pause-kills/global",
    { method: "POST", body: JSON.stringify(body) }
  );
}

export function setAdminAgentPauseKillTenant(
  tenantId: string,
  body: { agentsPaused: boolean }
) {
  return api<AdminAgentPauseAuthorityStatus["kills"]>(
    `/admin/authority/agent-pause-kills/tenant/${encodeURIComponent(tenantId)}`,
    { method: "POST", body: JSON.stringify(body) }
  );
}

export function setAdminAgentPauseAgent(
  tenantId: string,
  agentId: string,
  body: { paused: boolean }
) {
  return api<AdminAgentPauseAuthorityStatus["kills"]>(
    `/admin/authority/agent-pause-kills/tenant/${encodeURIComponent(tenantId)}/agent/${encodeURIComponent(agentId)}`,
    { method: "POST", body: JSON.stringify(body) }
  );
}

export function signupPassword(
  email: string,
  password: string,
  name: string,
  opts?: { inviteCode?: string; checkoutSessionId?: string }
) {
  return api<{
    user: AuthUser;
    sessionToken?: string;
    verificationEmailSent?: boolean;
  }>("/auth/signup", {
    method: "POST",
    body: JSON.stringify({
      email,
      password,
      name,
      ...(opts?.inviteCode ? { inviteCode: opts.inviteCode } : {}),
      ...(opts?.checkoutSessionId
        ? { checkoutSessionId: opts.checkoutSessionId }
        : {}),
    }),
  }).then((res) => {
    if (allowSessionTokenFallback && res.sessionToken) {
      clearActiveTenant();
      writeSessionToken(res.sessionToken);
    }
    return res;
  });
}

export function fetchUsers() {
  return api<{ users: AdminUserRow[] }>("/admin/users");
}

export interface AdminCreateUserInput {
  email: string;
  password: string;
  displayName?: string;
  isAdmin?: boolean;
  provisionDefaultTenant?: boolean;
}

export interface AdminUpdateUserInput {
  email?: string;
  displayName?: string;
  isAdmin?: boolean;
  password?: string;
}

export function createAdminUser(input: AdminCreateUserInput) {
  return actionDto<RecordRowClient>(
    "User",
    "create_account",
    {
      email: input.email,
      password: input.password,
      display_name: input.displayName,
      is_admin: input.isAdmin,
      provision_default_tenant: input.provisionDefaultTenant !== false,
    },
    undefined,
    true
  ).then(async (row) => {
    const { users } = await fetchUsers();
    const user = users.find((candidate) => candidate.id === row.id);
    if (!user) {
      throw new ApiError(404, "Created user was not returned by admin list");
    }
    return { user };
  });
}

export async function updateAdminUser(
  userId: string,
  input: AdminUpdateUserInput
) {
  await updateDto("User", userId, {
    email: input.email,
    display_name: input.displayName,
    is_admin: input.isAdmin,
  });
  if (input.password) {
    if (input.password.length < 6) {
      throw new ApiError(400, "password must be at least 6 characters");
    }
    await actionDto(
      "User",
      "reset_password",
      { new_password: input.password },
      userId,
      true
    );
  }
  const { users } = await fetchUsers();
  const user = users.find((candidate) => candidate.id === userId);
  if (!user) {
    throw new ApiError(404, "Updated user was not returned by admin list");
  }
  return { user };
}

export function deleteAdminUser(userId: string) {
  return deleteDto("User", userId);
}

export function createAdminTenantForUser(
  userId: string,
  name: string,
  slug?: string
) {
  return createDto<{ id: string; name: string; slug: string }>("Tenant", {
    name,
    slug,
    owner_user_id: userId,
  }).then(async (tenant) => {
    const { users } = await fetchUsers();
    const user = users.find((candidate) => candidate.id === userId);
    if (!user) {
      throw new ApiError(404, "Tenant owner was not returned after provisioning");
    }
    return { tenant, user };
  });
}

export function updateAdminTenant(
  tenantId: string,
  input: { name?: string; slug?: string }
) {
  return updateDto<{ id: string; name: string; slug: string; isOperator: boolean }>(
    "Tenant",
    tenantId,
    input
  ).then((tenant) => ({ tenant }));
}

export function deleteAdminTenant(tenantId: string) {
  return deleteDto("Tenant", tenantId);
}

export function fetchAuthTenants() {
  return api<{ tenants: TenantSummary[]; operatorTenantId: string }>("/auth/tenants");
}

export function createAuthTenant(name: string, slug?: string) {
  // Auth-scoped create works with zero existing workspaces. Kernel Tenant.create
  // requires tenantDbMiddleware / resolveTenant, which 403s without membership.
  return api<{ id: string; name: string; slug: string }>("/auth/tenants", {
    method: "POST",
    body: JSON.stringify({ name, slug }),
  });
}

export function logoutAuth() {
  return api<{ ok: boolean; sessionToken?: string }>("/auth/logout", {
    method: "POST",
  }).then((res) => {
    clearActiveTenant();
    if (allowSessionTokenFallback && res.sessionToken) {
      writeSessionToken(res.sessionToken);
    } else {
      clearSessionToken();
    }
    return res;
  });
}

export function changePasswordAuth(currentPassword: string, newPassword: string) {
  return api<{ ok: boolean }>("/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  /** Cloud-wide @username when claimed. */
  username?: string | null;
  avatarUrl: string | null;
  headline: string | null;
  bio: string | null;
  pronouns: string | null;
  location: string | null;
  timezone: string | null;
  phone: string | null;
  company: string | null;
  jobTitle: string | null;
  website: string | null;
  twitter: string | null;
  github: string | null;
  linkedin: string | null;
  emoji: string | null;
  birthday: string | null;
  languages: string | null;
  interests: string | null;
  values: string | null;
  goals: string | null;
  personalityNotes: string | null;
  decisionStyle: string | null;
  riskTolerance: string | null;
}

export type UserProfileUpdate = Partial<Omit<UserProfile, "id" | "email">>;

export function fetchProfile() {
  return api<{ profile: UserProfile }>("/auth/profile");
}

export function checkUsernameAvailable(handle: string) {
  const q = new URLSearchParams({ handle });
  return api<{ ok: boolean; available: boolean; handle?: string; error?: string }>(
    `/handles/check?${q}`
  );
}

export function searchPublicHandles(q: string, limit = 20) {
  const params = new URLSearchParams({ q, limit: String(limit) });
  return api<{
    handles: Array<{ handle: string; kind: "user" | "agent"; subjectId: string }>;
  }>(`/handles?${params}`);
}

export function updateProfile(patch: UserProfileUpdate) {
  return fetchProfile().then(({ profile: current }) =>
    updateDto<UserProfile>("UserProfile", current.id, {
      display_name: patch.displayName,
      username: patch.username,
      avatar_url: patch.avatarUrl,
      headline: patch.headline,
      bio: patch.bio,
      pronouns: patch.pronouns,
      location: patch.location,
      timezone: patch.timezone,
      phone: patch.phone,
      company: patch.company,
      job_title: patch.jobTitle,
      website: patch.website,
      twitter: patch.twitter,
      github: patch.github,
      linkedin: patch.linkedin,
      emoji: patch.emoji,
      birthday: patch.birthday,
      languages: patch.languages,
      interests: patch.interests,
      values: patch.values,
      goals: patch.goals,
      personality_notes: patch.personalityNotes,
      decision_style: patch.decisionStyle,
      risk_tolerance: patch.riskTolerance,
    }).then((profile) => ({ profile }))
  );
}

/* --------------------------- Bridge connections --------------------------- */

export interface BridgeConnection {
  id: string;
  owner_tenant_id: string;
  owner_user_id: string;
  label: string;
  mode: "local" | "remote";
  remote_bridge_url: string | null;
  remote_bridge_token: string | null;
  status: string;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
}

export function fetchBridgeConnections() {
  return api<{ connections: BridgeConnection[] }>("/connections");
}

export function createBridgeConnection(input: {
  label: string;
  mode: "local" | "remote";
  remoteBridgeUrl?: string;
  remoteBridgeToken?: string;
}) {
  return actionDto<RecordRowClient>("BridgeConnection", "register", {
    label: input.label,
    mode: input.mode,
    remote_bridge_url: input.remoteBridgeUrl,
    remote_bridge_token: input.remoteBridgeToken,
  }, undefined, true).then((row) => ({ connection: rowDto<BridgeConnection>(row) }));
}

export function deleteBridgeConnection(id: string) {
  return deleteDto("BridgeConnection", id);
}

/* ----------------------------- Marketplace ----------------------------- */

export interface MarketplaceListing {
  id: string;
  seller_user_id: string;
  seller_tenant_id: string;
  kind: string;
  resource_id: string;
  title: string;
  description: string | null;
  price_credits: number;
  price_cents?: number;
  currency?: string;
  seller_kind?: string;
  visibility: string;
  status: string;
  delivery_mode?: string;
  pricing_model?: string;
  price_period?: string | null;
  meter_unit?: string | null;
  meter_rate?: number | null;
  license?: string | null;
  inference_endpoint_id?: string | null;
  catalog_entry_id?: string | null;
  payout_ready?: number | boolean;
  /** Community seller verified signal (#311/#313); 1/true when verified_tier > 0. */
  verified_publisher?: number | boolean;
  /** Community earned/admin-resolved tier 0–3 (#313). */
  verified_tier?: number;
  /** Opaque public storefront handle (`s_…`); marketing `/marketplace/{handle}`. */
  seller_public_handle?: string | null;
  /** Cloud overlay listings on Local/hub (this host is not the commerce authority). */
  commerce_host?: string;
  created_at: string;
  updated_at?: string;
}

export interface MarketplaceEntitlement {
  id: string;
  listing_id: string;
  listing_title?: string;
  buyer_user_id: string;
  kind: string;
  resource_kind: string;
  resource_id: string;
  pricing_model: string;
  delivery_mode?: string;
  status: string;
  expires_at: string | null;
  price_credits?: number;
  created_at: string;
}

export interface InferenceEndpoint {
  id: string;
  name: string;
  base_model_path: string;
  adapter_ids_json: string;
  meter_unit: string;
  meter_rate: number;
  capacity_hint: number;
  status: string;
  created_at: string;
}

export function fetchMarketplaceListings(params?: {
  q?: string;
  kind?: string;
  sellerKind?: string;
}) {
  const qs = new URLSearchParams();
  if (params?.q) qs.set("q", params.q);
  if (params?.kind) qs.set("kind", params.kind);
  if (params?.sellerKind) qs.set("seller_kind", params.sellerKind);
  const suffix = qs.toString() ? `?${qs}` : "";
  return api<{ listings: MarketplaceListing[] }>(`/marketplace/listings${suffix}`);
}

export interface CatalogEntry {
  id: string;
  kind: string;
  installType: "clone" | "plugin";
  /** clone (default) or live Shared grant on seller host (#596). */
  deliveryMode?: "clone" | "live";
  title: string;
  description: string;
  version: string;
  author: string;
  tags?: string[];
  pluginRepo?: string;
  sourceCatalog?: string;
  sourceName?: string;
  priceCents?: number;
  currency?: string;
  listingId?: string;
  listingStatus?: string;
  commerceHost?: string;
  /** Official curated publisher identity signal (#309). */
  verifiedPublisher?: boolean;
}

export interface DiscoveredPlugin {
  id: string;
  version: string;
  name: string;
  pluginRoot: string;
  loaded: boolean;
  installed: boolean;
  source: "env" | "marketplace";
}

export interface TenantPluginRow {
  plugin_id: string;
  version: string;
  installed_at: string;
  plugin_root?: string | null;
}

export function fetchOfficialCatalog() {
  return api<{ catalogUrl: string; entries: CatalogEntry[] }>("/marketplace/catalog/official");
}

export function fetchCommunityCatalog() {
  return api<{ catalogUrl: string; entries: CatalogEntry[] }>("/marketplace/catalog/community");
}

export type CommunityCatalogSubmissionPrepareResult = {
  entry: Record<string, unknown>;
  blockers: Array<{ code: string; message: string }>;
  readyToSubmit: boolean;
  githubLogin: string | null;
};

export type CommunityCatalogSubmissionSubmitResult = {
  catalogEntryId: string;
  prNumber: number;
  prUrl: string;
  branch: string;
  forkOwner: string;
};

export function prepareCommunityCatalogSubmission(body: {
  id: string;
  title: string;
  description: string;
  installType: "plugin" | "clone";
  kind?: string;
  version?: string;
  pluginRepo?: string;
  pluginRef?: string;
  bundlePath?: string;
  ciRunUrl?: string;
  deliveryMode?: "clone" | "live";
  stripeConnectAttestation?: boolean;
}) {
  return actionDto<CommunityCatalogSubmissionPrepareResult>(
    "MarketplaceCatalog",
    "prepare_submission",
    {
      id: body.id,
      title: body.title,
      description: body.description,
      install_type: body.installType,
      kind: body.kind,
      version: body.version,
      plugin_repo: body.pluginRepo,
      plugin_ref: body.pluginRef,
      bundle_path: body.bundlePath,
      ci_run_url: body.ciRunUrl,
      delivery_mode: body.deliveryMode,
      stripe_connect_attestation: body.stripeConnectAttestation,
    }
  );
}

export function submitCommunityCatalogSubmission(body: {
  id: string;
  title: string;
  description: string;
  installType: "plugin" | "clone";
  kind?: string;
  version?: string;
  pluginRepo?: string;
  pluginRef?: string;
  bundlePath?: string;
  ciRunUrl?: string;
  deliveryMode?: "clone" | "live";
  stripeConnectAttestation?: boolean;
}) {
  return actionDto<CommunityCatalogSubmissionSubmitResult>(
    "MarketplaceCatalog",
    "submit_submission",
    {
      id: body.id,
      title: body.title,
      description: body.description,
      install_type: body.installType,
      kind: body.kind,
      version: body.version,
      plugin_repo: body.pluginRepo,
      plugin_ref: body.pluginRef,
      bundle_path: body.bundlePath,
      ci_run_url: body.ciRunUrl,
      delivery_mode: body.deliveryMode,
      stripe_connect_attestation: body.stripeConnectAttestation,
    },
    undefined,
    true
  );
}

export function fetchUnofficialCatalog() {
  return api<{
    sources: Array<{ id: string; name: string; url: string; created_at: string }>;
    entries: CatalogEntry[];
    discovered: DiscoveredPlugin[];
    localPaths: string[];
  }>("/marketplace/catalog/unofficial");
}

export function addCatalogSource(name: string, url: string) {
  return actionDto<{ id: string }>("CatalogSource", "add", { name, url });
}

export function removeCatalogSource(id: string) {
  return actionDto<{ ok: boolean }>("CatalogSource", "remove", {}, id, true);
}

export function installCatalogEntry(entryId: string, sourceCatalog?: string) {
  return actionDto<Record<string, unknown>>(
    "CatalogInstall",
    "install_entry",
    { entry_id: entryId, source_catalog: sourceCatalog },
    undefined,
    true
  );
}

export function fetchInstalledCatalog() {
  return api<{
    catalogInstalls: Array<Record<string, unknown>>;
    plugins: TenantPluginRow[];
    available: DiscoveredPlugin[];
    discovered: DiscoveredPlugin[];
    contributions?: Array<{
      pluginId: string;
      objectType: string;
      objectId: string;
      role: "owner" | "shared";
    }>;
  }>("/marketplace/catalog/installed");
}

export function registerLocalPlugin(path: string) {
  return actionDto<{
    pluginId: string;
    pluginRoot: string;
    name: string;
    version: string;
    installed: boolean;
    built: boolean;
  }>("CatalogInstall", "register_local_plugin", { path }, undefined, true);
}

export function removeLocalPlugin(path: string) {
  return actionDto<{ ok: boolean }>(
    "CatalogInstall",
    "unregister_local_plugin",
    { path },
    undefined,
    true
  );
}

export function installWorkspacePlugin(pluginId: string) {
  return actionDto<{ ok: boolean; pluginId: string }>(
    "CatalogInstall",
    "install_plugin",
    { plugin_id: pluginId },
    undefined,
    true
  );
}

export function uninstallWorkspacePlugin(pluginId: string) {
  return actionDto<{ ok: boolean; pluginId: string }>(
    "CatalogInstall",
    "uninstall_plugin",
    { plugin_id: pluginId },
    undefined,
    true
  );
}

export function fetchNetworkStatus() {
  return api<Record<string, unknown>>("/network/status");
}

export function enableTailscaleFederation() {
  return actionDto<{
    federationUrl: string | null;
    error?: string;
  }>("PeerConnection", "enable_tailscale", {}, undefined, true);
}

export function fetchNetworkPeers() {
  return api<{ peers: Array<Record<string, unknown>> }>("/network/peers");
}

export function inviteNetworkPeer(email: string, remoteBridgeUrl?: string) {
  return actionDto<{ inviteId: string }>("PeerConnection", "invite", {
    email,
    remote_bridge_url: remoteBridgeUrl,
  }, undefined, true);
}

export function refreshNetworkPeers() {
  return actionDto<{ peers: Array<Record<string, unknown>> }>(
    "PeerConnection",
    "refresh_health",
    {}
  );
}

export function acceptFederatedShareInvite(inviteToken: string, ownerBridgeUrl: string) {
  void ownerBridgeUrl;
  return actionDto<Record<string, unknown>>(
    "FederatedShareInvite",
    "accept",
    { invite_token: inviteToken },
    undefined,
    true
  );
}

export function fetchBridgeHealth() {
  return api<{
    ok: boolean;
    hub: boolean;
    deploymentMode: string;
    client?: boolean;
    saas?: boolean;
    installationSurface?: string;
    email?: {
      provider: string;
      ready: boolean;
      detail: string;
    };
  }>("/health");
}

export function fetchSaasPaywall() {
  return api<{
    enabled: boolean;
    paymentsConfigured: boolean;
    priceConfigured: boolean;
    publishableKey: string | null;
    checkoutMode: "payment" | "subscription";
    plans: Array<{
      id: string;
      priceId: string;
      label: string;
      amountLabel: string;
      interval: "month" | "year" | "one_time";
      includedInferenceBudgetUsd?: number;
    }>;
  }>("/saas/paywall");
}

export function startSaasCheckout(input: {
  email: string;
  plan?: string;
  successUrl?: string;
  cancelUrl?: string;
}) {
  return api<{ url: string; sessionId: string; planId: string; priceId: string }>(
    "/saas/checkout",
    {
      method: "POST",
      body: JSON.stringify(input),
    }
  );
}

export function fetchSaasCheckoutStatus(sessionId: string) {
  return api<{
    paid: boolean;
    email: string | null;
    status: string;
    sessionId: string;
  }>(`/saas/checkout/status?session_id=${encodeURIComponent(sessionId)}`);
}

export type SaasSubscriptionPublic = {
  planId: string | null;
  planLabel: string | null;
  amountLabel: string | null;
  status: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  hasCustomer: boolean;
  accessRevoked?: boolean;
  pastDueSince?: string | null;
  graceEndsAt?: string | null;
  graceDaysRemaining?: number | null;
};

export function fetchSaasSubscription() {
  return api<{ subscription: SaasSubscriptionPublic | null }>("/saas/subscription");
}

export function startSaasBillingPortal(input?: { returnUrl?: string }) {
  return api<{ url: string }>("/saas/portal", {
    method: "POST",
    body: JSON.stringify(input ?? {}),
  });
}

export type AdminSaasCustomerRow = {
  userId: string | null;
  email: string | null;
  displayName: string | null;
  ownedWorkspaces: Array<{ id: string; name: string }>;
  isAdmin: boolean;
  accessDisabled: boolean;
  accessDisabledReason?: string | null;
  deletionStatus?: string | null;
  lastSeenAt: string | null;
  planId: string | null;
  planLabel: string | null;
  amountLabel: string | null;
  priceId: string | null;
  status: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  accessRevoked: boolean;
  complimentaryAccess: boolean;
  complimentarySellerAccess: boolean;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  stripeDashboardUrl: string | null;
  createdAt: string | null;
};

export function fetchAdminSaasCustomers() {
  return api<{ customers: AdminSaasCustomerRow[] }>("/admin/saas/customers");
}

export function setAdminSaasCustomerAccess(
  userId: string,
  disabled: boolean,
  reason?: string | null
) {
  return api<{
    userId: string;
    accessDisabled: boolean;
    accessDisabledReason?: string | null;
  }>(`/admin/saas/customers/${encodeURIComponent(userId)}/access`, {
    method: "POST",
    body: JSON.stringify({ disabled, reason: reason ?? null }),
  });
}

export function fetchAccountDeletionStatus() {
  return api<{
    pending: {
      id: string;
      status: string;
      reason: string | null;
      requestedAt: string;
    } | null;
    deletedAt: string | null;
    deletionStatus: string | null;
    retentionDays: number;
  }>("/saas/account/deletion");
}

export function requestAccountDeletion(reason?: string) {
  return api<{
    request: {
      id: string;
      status: string;
      reason: string | null;
      requestedAt: string;
      fulfilledAt: string | null;
    };
  }>("/saas/account/deletion", {
    method: "POST",
    body: JSON.stringify({ reason: reason ?? null }),
  });
}

export function fetchAdminDeletionRequests(status?: string) {
  const q = status ? `?status=${encodeURIComponent(status)}` : "";
  return api<{
    requests: Array<{
      id: string;
      userId: string;
      email: string | null;
      displayName: string | null;
      status: string;
      reason: string | null;
      requestedAt: string;
      fulfilledAt: string | null;
      fulfilledByUserId: string | null;
      notes: string | null;
    }>;
  }>(`/admin/saas/deletion-requests${q}`);
}

export function fulfillAdminDeletionRequest(id: string) {
  return api<{
    userId: string;
    deletedAt: string | null;
    deletionStatus: string | null;
  }>(`/admin/saas/deletion-requests/${encodeURIComponent(id)}/fulfill`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function softDeleteAdminSaasCustomer(userId: string, reason?: string) {
  return api<{
    userId: string;
    deletedAt: string | null;
    deletionStatus: string | null;
  }>(`/admin/saas/customers/${encodeURIComponent(userId)}/soft-delete`, {
    method: "POST",
    body: JSON.stringify({ reason: reason ?? null }),
  });
}

export function setAdminSaasComplimentaryAccess(
  userId: string,
  grant: boolean,
  opts?: { expiresAt?: string | null; kind?: "workspace" | "seller" }
) {
  return api<{
    userId: string;
    grant: boolean;
    kind?: "workspace" | "seller";
    complimentaryAccess: boolean;
    complimentarySellerAccess: boolean;
    accessGranted: boolean;
    planId: string | null;
    status: string;
    currentPeriodEnd: string | null;
  }>(`/admin/saas/customers/${encodeURIComponent(userId)}/complimentary`, {
    method: "POST",
    body: JSON.stringify({
      grant,
      ...(opts?.kind ? { kind: opts.kind } : {}),
      ...(opts?.expiresAt !== undefined ? { expiresAt: opts.expiresAt } : {}),
    }),
  });
}

export function fetchOnboardingStatus() {
  return api<{
    completed: boolean;
    llmReady: boolean;
    llmStatus: Record<string, unknown>;
  }>("/onboarding/status");
}

export function fetchOnboardingDetect() {
  return api<{
    ollama: { available: boolean; models: string[] };
    localModels: string[];
  }>("/onboarding/detect");
}

export type ChatUnlockStatus = {
  canCloseResize: boolean;
  canCreateChat: boolean;
  stripeConfigured: boolean;
  canAdminGrant?: boolean;
  unlockables: Array<{
    id: string;
    label: string;
    description: string;
    tutorial_id: string;
    skip_price_cents: number;
    stripe_price_id: string;
    gates: string[];
    entitled: boolean;
    method: "tutorial" | "purchase" | "admin" | null;
    tutorialSteps: string[];
    tutorialProgress: Record<string, boolean>;
  }>;
};

export function fetchChatUnlockStatus() {
  return api<ChatUnlockStatus>("/chat-unlock/status");
}

/** Exact first-land Intelligence greeting (also returned by Bridge trial status). */
export const FIRST_LAND_GREETING =
  "Hey. I have a tiny GodMode Inference allowance to show you around. This is your GodMode welcome tour. Ask about the Graph, buying more Inference, or connecting DeepSeek / Z.AI / Qwen. When you are ready, create your account or top up.";

/** Supported BYOK path (DeepSeek / Z.AI / Qwen). */
export const TRIAL_PASTE_KEY_PATH = "Vault → Inference → Supported";

/** GodMode Inference packs and subscriptions. */
export const TRIAL_PAY_GODMODE_PATH =
  "/vault?tab=inference&sub=godmode";

export const TRIAL_PRIMARY_CTA_LABEL = "Get GodMode Inference";
export const TRIAL_PAY_CTA_LABEL = "Buy $1 more";

/** Follow-on steering after the greeting: free tutorial over pay-to-skip. */
export const FIRST_LAND_CONTROLS_HINT =
  "Those flashing controls (X, resize, +) are locked on purpose. Do not stress about them. Finish the free tutorial with me and they unlock. Paying only skips the tutorial. I want you to take the free path.";

export const CHAT_WINDOW_TUTORIAL_LINES: string[] = [
  "Tutorial time. This chat window is your home base. The X closes it into the universe graph. Resize restores or maximizes. Plus starts another thread once unlocked.",
  "When you click X after we finish, this chat becomes a node in 3D space, connected to me (your Agent) and to you (User). That graph is GodMode.",
  "I just explained the controls. They are unlocked now. Click X when you are ready to see the universe. Then click the User node to finish your profile.",
];

export type TrialInferenceStatus = {
  ready: boolean;
  mechanism:
    | "mgmtApi"
    | "platformShared"
    | "browser"
    | "computerUse"
    | "terminal"
    | "none";
  modelId: string;
  greeting: string;
  status:
    | "active"
    | "converted"
    | "expired"
    | "revoked"
    | "failed"
    | "unconfigured"
    | "deferred_until_auth"
    | "deferred_mechanism";
  expiresAt: string | null;
  promptThreshold: number;
  ttlDays: number;
  detail?: string;
  primaryCtaLabel: string;
  payGodModePath: string;
  payCtaLabel: string;
  deploymentSurface?: "saas" | "local";
  convertHint?: string;
  cloudSeatPath?: string;
  cloudSeatCtaLabel?: string;
  /** Advanced BYOK: personal OpenRouter keys / credit top-up (secondary). */
  affiliateSignupUrl: string;
  /** Best-effort personal OpenRouter signup deep-link (advanced BYOK). */
  personalSignupUrl: string;
  signupInitiation: "deep_link" | "unavailable" | "deferred_until_email";
  signupEmail: string | null;
  /** Null until personal OpenRouter OAuth / probeable personal key. Not used in greeting. */
  openRouterUserName: string | null;
  pasteKeyPath: string;
  configured: {
    mgmtApi: boolean;
    platformShared: boolean;
  };
  remainingOps: string[];
};

const TRIAL_GREETING_STORAGE_KEY = "gm_trial_greeting_v1";

/** Persist + broadcast trial greeting so ether chat / Intelligence can seed it. */
export function publishTrialGreeting(status: TrialInferenceStatus): void {
  if (typeof window === "undefined") return;
  const payload = {
    greeting: status.greeting,
    primaryCtaLabel: status.primaryCtaLabel || TRIAL_PRIMARY_CTA_LABEL,
    payGodModePath: status.payGodModePath || TRIAL_PAY_GODMODE_PATH,
    payCtaLabel: status.payCtaLabel || TRIAL_PAY_CTA_LABEL,
    convertHint: status.convertHint ?? "",
    cloudSeatPath: status.cloudSeatPath ?? "",
    cloudSeatCtaLabel: status.cloudSeatCtaLabel ?? "",
    deploymentSurface: status.deploymentSurface ?? "local",
    personalSignupUrl: status.personalSignupUrl,
    affiliateSignupUrl: status.affiliateSignupUrl,
    pasteKeyPath: status.pasteKeyPath || TRIAL_PASTE_KEY_PATH,
    signupEmail: status.signupEmail,
    ready: status.ready,
    at: Date.now(),
  };
  try {
    sessionStorage.setItem(TRIAL_GREETING_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    /* private mode */
  }
  window.dispatchEvent(
    new CustomEvent("godmode:trial-greeting", { detail: payload })
  );
  if (status.ready) {
    window.dispatchEvent(new CustomEvent("godmode:model-selected"));
  }
  const exhausted =
    status.status === "expired" ||
    status.status === "revoked" ||
    /\b(used up|exhausted|spent out|no (active )?allowance|budget)\b/i.test(
      status.detail ?? ""
    );
  const notice = exhausted
    ? "GodMode Inference trial is used up. Buy more in Vault, or connect Supported BYOK / a local model."
    : status.ready
      ? "GodMode Inference trial is ready. Keep chatting. When free runs out, pay through GodMode."
      : status.status === "unconfigured"
        ? "GodMode Inference is not configured on this Bridge yet. Chat will work after the platform OpenRouter key is set."
        : status.status === "deferred_until_auth"
          ? "Sign in to attach GodMode Inference to your workspace, then keep chatting."
          : "GodMode Inference is warming up. Keep chatting when ready. When free runs out, pay through GodMode.";
  window.dispatchEvent(
    new CustomEvent("godmode:system-notice", {
      detail: {
        message: notice,
      },
    })
  );
}

export function readStoredTrialGreeting(): {
  greeting: string;
  primaryCtaLabel?: string;
  payGodModePath?: string;
  payCtaLabel?: string;
  convertHint?: string;
  cloudSeatPath?: string;
  cloudSeatCtaLabel?: string;
  deploymentSurface?: "saas" | "local";
  personalSignupUrl?: string;
  affiliateSignupUrl?: string;
  pasteKeyPath?: string;
} | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(TRIAL_GREETING_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { greeting?: string };
    if (!parsed?.greeting || typeof parsed.greeting !== "string") return null;
    return parsed as {
      greeting: string;
      primaryCtaLabel?: string;
      payGodModePath?: string;
      payCtaLabel?: string;
      convertHint?: string;
      cloudSeatPath?: string;
      cloudSeatCtaLabel?: string;
      deploymentSurface?: "saas" | "local";
      personalSignupUrl?: string;
      affiliateSignupUrl?: string;
      pasteKeyPath?: string;
    };
  } catch {
    return null;
  }
}

export function fetchTrialInferenceStatus() {
  return api<TrialInferenceStatus>("/trial-inference/status");
}

export function ensureTrialInference(opts?: {
  email?: string;
  displayName?: string;
}) {
  return api<TrialInferenceStatus>("/trial-inference/ensure", {
    method: "POST",
    body: JSON.stringify(opts ?? {}),
  }).then((status) => {
    publishTrialGreeting(status);
    return status;
  });
}

export function startChatUnlockCheckout(opts: {
  unlockableId: string;
  successUrl: string;
  cancelUrl: string;
}) {
  return api<{ url: string; sessionId: string; transactionId: string }>(
    "/chat-unlock/checkout",
    {
      method: "POST",
      body: JSON.stringify(opts),
    }
  );
}

export function startChatUnlockTutorial(unlockableId: string) {
  return api("/chat-unlock/tutorial/start", {
    method: "POST",
    body: JSON.stringify({ unlockableId }),
  });
}

export function markChatUnlockTutorialStep(
  unlockableId: string,
  step: string
) {
  return api("/chat-unlock/tutorial/step", {
    method: "POST",
    body: JSON.stringify({ unlockableId, step }),
  });
}

export function completeChatUnlockTutorial(unlockableId: string) {
  return api("/chat-unlock/tutorial/complete", {
    method: "POST",
    body: JSON.stringify({ unlockableId }),
  });
}

/** Admin / local-preview: grant unlocks without tutorial or Stripe. */
export function adminGrantChatUnlock(unlockableIds: string[]) {
  return api<ChatUnlockStatus & { ok: boolean }>("/chat-unlock/admin/grant", {
    method: "POST",
    body: JSON.stringify({ unlockableIds }),
  });
}

export type ChatGraphDoc = {
  nodes: Array<{
    id: string;
    chatId: string;
    label: string;
    position: { x: number; y: number };
  }>;
  edges: Array<{ id: string; source: string; target: string }>;
};

export function fetchChatGraph() {
  return api<ChatGraphDoc>("/chat-unlock/graph");
}

export function saveChatGraph(doc: ChatGraphDoc) {
  return api<ChatGraphDoc>("/chat-unlock/graph", {
    method: "PUT",
    body: JSON.stringify(doc),
  });
}

export function dockChatOnGraph(opts: { chatId: string; label?: string }) {
  return api<ChatGraphDoc>("/chat-unlock/graph/dock", {
    method: "POST",
    body: JSON.stringify(opts),
  });
}

export type GraphCtaAction =
  | { type: "open_chat" }
  | { type: "open_panel"; tab: string }
  | { type: "navigate"; path: string }
  | { type: "open_auth" }
  | { type: "open_unlock"; capability?: string }
  | { type: "none" };

export type GraphWindowSpec = {
  kind: "chat" | "information" | "canvas" | string;
  width?: number;
  height?: number;
  placement?: "left" | "right" | "center";
  agentId?: string;
  title?: string;
};

export type GraphProjectionNode = {
  id: string;
  kind:
    | "chat"
    | "agent"
    | "user"
    | "memory"
    | "skill"
    | "tool"
    | "workflow"
    | "schedule"
    | "page"
    | "unlock"
    | "system";
  label: string;
  objectType?: string;
  refId?: string;
  position?: { x: number; y: number; z?: number };
  description?: string;
  securityNote?: string;
  connectionLabels?: string[];
  ctaLabel?: string;
  cta?: GraphCtaAction;
  openImmediate?: boolean;
  windows?: GraphWindowSpec[];
  status?: Record<string, boolean | string | number>;
};

export type GraphProjectionEdge = {
  id: string;
  source: string;
  target: string;
  kind: string;
};

export type GraphProjection = {
  focusType: string;
  focusId: string;
  nodes: GraphProjectionNode[];
  edges: GraphProjectionEdge[];
  truncated: boolean;
  catalogVersion?: number;
};

export function fetchGraphProjection(opts: {
  focusType: "chat" | "agent" | "user" | "architecture";
  focusId?: string;
}) {
  const q = new URLSearchParams({
    focusType: opts.focusType,
  });
  if (opts.focusId) q.set("focusId", opts.focusId);
  return api<GraphProjection>(`/graph/projection?${q.toString()}`);
}

export type GraphMissionView = {
  id: string;
  nodeId: string;
  title: string;
  description: string;
  kind: string;
  completeWhen: string;
  completeKey?: string;
  basePoints: number;
  points: number;
  degree: number;
  done: boolean;
  open: boolean;
  completedAt: string | null;
};

export type GraphMissionsStatus = {
  catalogVersion: number;
  totalPoints: number;
  missionsCompleted: number;
  missions: GraphMissionView[];
  attentionByNode: Record<string, number>;
  scoreByNode?: Record<
    string,
    { earned: number; available: number; open: number; done: number }
  >;
  autoAwarded?: Array<{ missionId: string; points: number }>;
};

export function fetchGraphMissions() {
  return api<GraphMissionsStatus>("/graph-missions");
}

export function syncGraphMissions() {
  return api<
    GraphMissionsStatus & {
      ok: true;
      awarded: Array<{ missionId: string; points: number }>;
    }
  >("/graph-missions/sync", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function completeGraphMission(missionId: string) {
  return api<{
    ok: true;
    alreadyDone: boolean;
    pointsAwarded: number;
    totalPoints: number;
    mission: GraphMissionView;
  }>(`/graph-missions/${encodeURIComponent(missionId)}/complete`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export type GraphLeaderboardTimeframe =
  | "hour"
  | "day"
  | "week"
  | "month"
  | "year"
  | "decade"
  | "all";

export type GraphLeaderboardEntry = {
  rank: number;
  userId: string;
  displayName: string;
  totalPoints: number;
  missionsCompleted: number;
  updatedAt: string;
};

export function fetchGraphLeaderboard(
  limit = 50,
  timeframe?: GraphLeaderboardTimeframe
) {
  const qs = new URLSearchParams();
  qs.set("limit", String(limit));
  if (timeframe && timeframe !== "all") {
    qs.set("timeframe", timeframe);
  }
  return api<{ entries: GraphLeaderboardEntry[] }>(
    `/graph-missions/leaderboard?${qs.toString()}`
  );
}

export function startOnboardingLocalLlm(modelPath: string) {
  return actionDto(
    "ModelRuntime",
    "select_model",
    { model_id: `local:${modelPath}` },
    "runtime",
    true
  ).then(() => ({ ok: true }));
}

export function markOnboardingCloudReady() {
  return actionDto<RecordRowClient>(
    "TenantOnboardingConfig",
    "mark_llm_ready",
    {},
    getActiveTenantId() ?? undefined
  ).then(() => ({ ok: true }));
}

export function completeOnboarding() {
  return actionDto<RecordRowClient>(
    "TenantOnboardingConfig",
    "complete",
    {},
    getActiveTenantId() ?? undefined
  ).then(() => ({ ok: true }));
}

export function resetOnboarding() {
  return actionDto<RecordRowClient>(
    "TenantOnboardingConfig",
    "reset",
    {},
    getActiveTenantId() ?? undefined
  ).then(() => ({ ok: true }));
}

export function fetchMarketplaceWallet() {
  return api<{
    balance: number;
    ledger: Array<Record<string, unknown>>;
  }>("/marketplace/wallet");
}

export interface MarketplaceBillingConfig {
  publishableKey: string | null;
  creditsPerUsd: number;
  paymentsEnabled: boolean;
}

export function fetchMarketplaceBillingConfig() {
  return api<MarketplaceBillingConfig>("/marketplace/billing/config");
}

export interface PlatformBillingConfig {
  configured: boolean;
  publishableKey: string | null;
  creditsPerUsd: number;
  hasSecretKey: boolean;
}

export function fetchAdminBillingConfig() {
  return api<PlatformBillingConfig>("/admin/billing");
}

export function updateAdminBillingConfig(body: {
  secretKey?: string;
  publishableKey?: string;
  creditsPerUsd?: number;
}) {
  return actionDto<RecordRowClient>(
    "PlatformBillingConfig",
    "configure",
    {
      secret_key: body.secretKey,
      publishable_key: body.publishableKey,
      credits_per_usd: body.creditsPerUsd,
    },
    "platform-billing",
    true
  ).then(rowDto<PlatformBillingConfig>);
}

export function testAdminBillingConnection() {
  return actionDto<{ ok: boolean; detail?: string }>(
    "PlatformBillingConfig",
    "test_connection",
    {},
    "platform-billing",
    true
  );
}

export type GodModeInferenceProviderStatus = {
  connected: boolean;
  source: "platform" | "env" | "none";
  masked?: string | null;
};

export interface GodModeInferenceConfig {
  configured: boolean;
  deepseek: GodModeInferenceProviderStatus;
  zai: GodModeInferenceProviderStatus;
  zaiCoding: GodModeInferenceProviderStatus;
  dashscope: GodModeInferenceProviderStatus;
  openrouter: GodModeInferenceProviderStatus;
  groq: GodModeInferenceProviderStatus;
  googleAi: GodModeInferenceProviderStatus;
  bag: Record<string, GodModeInferenceProviderStatus>;
  local: GodModeInferenceProviderStatus & { ready: boolean };
  defaultTrialBudgetUsd: number;
}

function mapGodModeInferenceConfig(
  raw: Record<string, unknown>
): GodModeInferenceConfig {
  const asStatus = (v: unknown): GodModeInferenceProviderStatus => {
    const o = (v ?? {}) as Record<string, unknown>;
    return {
      connected: Boolean(o.connected),
      source:
        o.source === "platform" || o.source === "env" ? o.source : "none",
      masked: typeof o.masked === "string" ? o.masked : null,
    };
  };
  const budgetRaw = Number(
    raw.default_trial_budget_usd ?? raw.defaultTrialBudgetUsd ?? 0.1
  );
  const bagRaw =
    raw.bag && typeof raw.bag === "object" && !Array.isArray(raw.bag)
      ? (raw.bag as Record<string, unknown>)
      : {};
  const bag: Record<string, GodModeInferenceProviderStatus> = {};
  for (const [id, st] of Object.entries(bagRaw)) {
    bag[id] = asStatus(st);
  }
  const localRaw = (raw.local ?? {}) as Record<string, unknown>;
  return {
    configured: Boolean(raw.configured),
    deepseek: asStatus(raw.deepseek),
    zai: asStatus(raw.zai),
    zaiCoding: asStatus(raw.zai_coding ?? raw.zaiCoding),
    dashscope: asStatus(raw.dashscope),
    openrouter: asStatus(raw.openrouter),
    groq: asStatus(raw.groq),
    googleAi: asStatus(raw.google_ai ?? raw.googleAi),
    bag,
    local: {
      ...asStatus(localRaw),
      ready: Boolean(localRaw.ready),
    },
    defaultTrialBudgetUsd:
      Number.isFinite(budgetRaw) && budgetRaw > 0 ? budgetRaw : 0.1,
  };
}

export function fetchGodModeInferenceConfig() {
  return fetchRecord("GodModeInferenceConfig", "godmode-inference").then(
    (row) => mapGodModeInferenceConfig((row?.data ?? {}) as Record<string, unknown>)
  );
}

export function updateGodModeInferenceConfig(body: {
  deepseekApiKey?: string;
  zaiApiKey?: string;
  zaiCodingApiKey?: string;
  dashscopeApiKey?: string;
  openrouterApiKey?: string;
  groqApiKey?: string;
  googleAiApiKey?: string;
  freeProviderKeys?: Record<string, string>;
  defaultTrialBudgetUsd?: number;
}) {
  return actionDto<RecordRowClient>(
    "GodModeInferenceConfig",
    "configure",
    {
      deepseek_api_key: body.deepseekApiKey,
      zai_api_key: body.zaiApiKey,
      zai_coding_api_key: body.zaiCodingApiKey,
      dashscope_api_key: body.dashscopeApiKey,
      openrouter_api_key: body.openrouterApiKey,
      groq_api_key: body.groqApiKey,
      google_ai_api_key: body.googleAiApiKey,
      free_provider_keys: body.freeProviderKeys,
      default_trial_budget_usd: body.defaultTrialBudgetUsd,
    },
    "godmode-inference",
    true
  ).then((row) =>
    mapGodModeInferenceConfig((row?.data ?? {}) as Record<string, unknown>)
  );
}

export type AdminFreeProvider = {
  id: string;
  label: string;
  signupUrl: string;
  docsUrl?: string | null;
  modelsDevId?: string | null;
  baseUrl: string;
  auth: string;
  freeSlot: boolean;
  paidSlot: boolean;
  wave: string;
  typedAdmin: boolean;
  note: string | null;
};

export type AdminCatalogModelRow = {
  providerId: string;
  providerLabel: string;
  modelId: string;
  label: string;
  free: boolean | null;
  context: number | null;
  maxOutput: number | null;
  toolCall: boolean | null;
  reasoning: boolean | null;
  structuredOutput: boolean | null;
  openWeights: boolean | null;
  costInputPerMillion: number | null;
  costOutputPerMillion: number | null;
  releaseDate: string | null;
  docUrl: string | null;
  source: "probe" | "models_dev" | "both";
  capabilities: string[];
  rpmLimit: number | null;
  rpmRemaining: number | null;
  tpmLimit: number | null;
  tpmRemaining: number | null;
  probedAt: string;
  enrichedAt: string;
};

export function fetchAdminInferenceModels(opts?: {
  provider?: string;
  freeOnly?: boolean;
}) {
  const q = new URLSearchParams();
  if (opts?.provider) q.set("provider", opts.provider);
  if (opts?.freeOnly) q.set("free", "1");
  const qs = q.toString();
  return api<{
    models: AdminCatalogModelRow[];
    providerProbes: Array<{
      providerId: string;
      label: string;
      ok: boolean;
      latencyMs: number | null;
      error: string | null;
      probedAt: string;
      rateLimits: unknown;
    }>;
  }>(`/godmode-inference/admin/models${qs ? `?${qs}` : ""}`);
}

export function syncAdminInferenceModels(opts?: { probe?: boolean }) {
  return api<{
    modelsDev: { fetchedAt: string; fromCache: boolean };
    probes: AdminProviderProbe[];
    models: AdminCatalogModelRow[];
    providerProbes: Array<{
      providerId: string;
      label: string;
      ok: boolean;
      latencyMs: number | null;
      error: string | null;
      probedAt: string;
      rateLimits: unknown;
    }>;
  }>("/godmode-inference/admin/models/sync", {
    method: "POST",
    body: JSON.stringify({ probe: opts?.probe === true }),
  });
}

export type AdminFreeModelsResult = {
  providerId: string;
  label: string;
  connected: boolean;
  models: Array<{ id: string; label: string }>;
  strategy: string;
};

export function fetchAdminFreeProviders() {
  return api<{ providers: AdminFreeProvider[] }>(
    "/godmode-inference/admin/free-providers"
  );
}

export function fetchAdminFreeModels(provider?: string) {
  const q = provider
    ? `?provider=${encodeURIComponent(provider)}`
    : "";
  return api<AdminFreeModelsResult | { providers: AdminFreeModelsResult[] }>(
    `/godmode-inference/admin/free-models${q}`
  );
}

export type AdminAutoRouterSystemOneAxis = {
  choice: string;
  confidence: number;
  scores?: Array<{ key: string; score: number }>;
};

export type AdminAutoRouterSnapshot = {
  roster: Array<{
    id: string;
    provider: string;
    model: string;
    band: string;
    costPer1kIn: number;
    costPer1kOut: number;
    caps: Record<string, number | undefined>;
    capabilities: string[];
    classifier?: boolean;
    enabled?: boolean;
    capabilityScore?: number;
    tags?: string[];
    blurb?: string;
  }>;
  available: Array<{ id: string; provider: string; model: string; band: string }>;
  quotas: Array<{
    provider: string;
    day: string;
    requests: number;
    tokens: number;
    rpmWindow: number;
    tpmWindow?: number;
    exhausted: boolean;
  }>;
  decisions: Array<{
    at: string;
    band: string;
    classifySource: string;
    classifyReason: string;
    chosenRosterId: string | null;
    chosenModel: string | null;
    chosenProvider: string | null;
    attempts: string[];
    error?: string;
    complexityScore?: number;
    enableThinking?: boolean;
    maxTokens?: number;
    toolPolicy?: string;
    toolSet?: string;
    confidence?: number;
    source?: string;
    reasons?: string[];
    failover?: string[];
    systemOne?: {
      band?: AdminAutoRouterSystemOneAxis;
      thinking?: AdminAutoRouterSystemOneAxis;
      toolPolicy?: AdminAutoRouterSystemOneAxis;
      toolSet?: AdminAutoRouterSystemOneAxis;
      rosterFitTop?: Array<{ id: string; score: number }>;
    };
  }>;
};

export function fetchAdminAutoRouter() {
  return api<AdminAutoRouterSnapshot>("/godmode-inference/admin/auto-router");
}

export function resetAdminAutoRouterRoster() {
  return api<AdminAutoRouterSnapshot>(
    "/godmode-inference/admin/auto-router/roster",
    { method: "PUT", body: JSON.stringify({ reset: true }) }
  );
}

export type AdminAutoRouterCatalogSyncResult = {
  sync: {
    proposed: number;
    added: number;
    updated: number;
    preserved: number;
    roster: AdminAutoRouterSnapshot["roster"];
  };
  autoRouter: AdminAutoRouterSnapshot;
};

/** Merge Probe/models.dev catalog into Auto roster (Systems‑1 blurbs). */
export function syncAdminAutoRouterFromCatalog(opts?: {
  dryRun?: boolean;
  freeOnly?: boolean;
  connectedOnly?: boolean;
  replaceAll?: boolean;
  preserveCustomCaps?: boolean;
}) {
  return api<AdminAutoRouterCatalogSyncResult>(
    "/godmode-inference/admin/auto-router/roster/sync-from-catalog",
    {
      method: "POST",
      body: JSON.stringify({
        dryRun: opts?.dryRun === true,
        freeOnly: opts?.freeOnly !== false,
        connectedOnly: opts?.connectedOnly !== false,
        replaceAll: opts?.replaceAll === true,
        preserveCustomCaps: opts?.preserveCustomCaps !== false,
      }),
    }
  );
}

export type AdminBenchScoreRecord = {
  rosterId: string;
  provider: string;
  model: string;
  suiteId: string;
  score: number;
  ok: boolean;
  measuredAt: string;
  latencyMs?: number;
  gates?: Record<string, boolean | string | number>;
  error?: string;
};

export type AdminBenchEvent = {
  at: string;
  kind:
    | "ok"
    | "quality_fail"
    | "provider_error"
    | "dogfood_fail"
    | "tool_gate_fail";
  suiteId: string;
  rosterId: string;
  provider: string;
  model: string;
  score: number;
  ok: boolean;
  latencyMs?: number;
  cause: string;
  error?: string;
  gates?: Record<string, boolean | string | number>;
};

export type AdminBenchSkillScore = {
  rosterId: string;
  provider: string;
  model: string;
  skillId: string;
  score: number;
  ok: boolean;
  measuredAt: string;
  chatId?: string;
  latencyMs?: number;
  gates?: Record<string, boolean | string | number>;
  error?: string;
  evidence?: string;
  workflowId?: string;
  experiment?: "fresh" | "harness" | "scaffold";
  harnessProfile?: string;
  scaffoldHash?: string;
  mode?: "pinned" | "auto";
  chosenRosterId?: string;
  routeDecision?: Record<string, unknown>;
};

export type AdminBenchAutoSummary = {
  skillId: string;
  auto: {
    score: number;
    ok: boolean;
    latencyMs?: number;
    chosenRosterId: string | null;
    chatId?: string;
    routeDecision?: Record<string, unknown>;
  } | null;
  bestPinned: { rosterId: string; score: number; ok: boolean } | null;
  executionRank: number | null;
  regretVsBest: number | null;
};

export type AdminBenchRosterRow = {
  id: string;
  provider: string;
  model: string;
  band: string;
  capabilityScore?: number;
  costPer1kIn?: number;
  costPer1kOut?: number;
  capabilities?: string[];
};

export type AdminAutoRouterBenchSnapshot = {
  updatedAt: string;
  skillsUpdatedAt?: string;
  /** platform = GodMode Inference (Admin); user = Vault Inference. */
  plane?: "platform" | "user";
  /** Active agent that owns these missions / priors. */
  agentId?: string;
  suites: Array<{
    id: string;
    label: string;
    workflowId: string;
    mode?: "dogfood" | "health";
    skillId?: string | null;
    /** Dogfood tool surface; drives suite-fit free model pool. */
    toolSet?: string | null;
    agentId?: string;
  }>;
  skillIds?: string[];
  skillScores?: AdminBenchSkillScore[];
  records: AdminBenchScoreRecord[];
  /** Rolling history (esp. failures) for operator tracking. */
  events?: AdminBenchEvent[];
  roster: AdminBenchRosterRow[];
  /** Selected free bench pool (catalog-backed; empty selection = all). */
  availableFree?: AdminBenchRosterRow[];
  /** Full free keyed catalog pool for the picker. */
  catalogFree?: AdminBenchRosterRow[];
  selectedRosterIds?: string[];
  selectionUpdatedAt?: string;
  freeProviders?: Array<{
    provider: string;
    count: number;
    modelIds: string[];
  }>;
  bestBySkill?: Record<
    string,
    Array<{ rosterId: string; score: number; source: string }>
  >;
  autoSummary?: Record<string, AdminBenchAutoSummary>;
};

function benchAgentQuery(opts?: {
  agentId?: string;
  suiteId?: string;
  toolSet?: string | null;
}) {
  const params = new URLSearchParams();
  if (opts?.agentId?.trim()) params.set("agentId", opts.agentId.trim());
  if (opts?.suiteId?.trim()) params.set("suiteId", opts.suiteId.trim());
  if (opts?.toolSet?.trim()) params.set("toolSet", opts.toolSet.trim());
  const q = params.toString();
  return q ? `?${q}` : "";
}

export function fetchAdminAutoRouterBench(opts?: {
  suiteId?: string;
  agentId?: string;
  toolSet?: string | null;
}) {
  return api<AdminAutoRouterBenchSnapshot>(
    `/godmode-inference/admin/auto-router/bench${benchAgentQuery(opts)}`
  );
}

export function runAdminAutoRouterBench(opts: {
  suiteId: string;
  agentId?: string;
  rosterIds?: string[];
  mode?: "dogfood" | "health";
  candidate?: "roster" | "auto" | "compare";
  experiment?: "fresh" | "harness" | "scaffold";
  harnessProfile?: string;
  scaffoldHint?: string;
}) {
  return api<{
    mode?: string;
    plane?: string;
    agentId?: string;
    suiteId: string;
    skillId?: string;
    records: AdminBenchScoreRecord[] | AdminBenchSkillScore[];
    ranAt: string;
    autoSummary?: unknown;
    autoRouter: AdminAutoRouterSnapshot;
    bench: Partial<AdminAutoRouterBenchSnapshot> & {
      updatedAt: string;
      events?: AdminBenchEvent[];
    };
  }>("/godmode-inference/admin/auto-router/bench/run", {
    method: "POST",
    body: JSON.stringify({
      suiteId: opts.suiteId,
      mode: opts.mode ?? "dogfood",
      candidate: opts.candidate ?? "roster",
      experiment: opts.experiment ?? "fresh",
      ...(opts.agentId ? { agentId: opts.agentId } : {}),
      ...(opts.rosterIds ? { rosterIds: opts.rosterIds } : {}),
      ...(opts.harnessProfile
        ? { harnessProfile: opts.harnessProfile }
        : {}),
      ...(opts.scaffoldHint ? { scaffoldHint: opts.scaffoldHint } : {}),
    }),
  });
}

/** User Inference · Auto dogfood (Vault keys; private scores). */
export function fetchUserAutoRouterBench(opts?: {
  suiteId?: string;
  agentId?: string;
  toolSet?: string | null;
}) {
  return api<AdminAutoRouterBenchSnapshot>(
    `/godmode-inference/user/auto-router/bench${benchAgentQuery(opts)}`
  );
}

export function runUserAutoRouterBench(opts: {
  suiteId: string;
  agentId?: string;
  rosterIds?: string[];
  candidate?: "roster" | "auto" | "compare";
  experiment?: "fresh" | "harness" | "scaffold";
  harnessProfile?: string;
  scaffoldHint?: string;
}) {
  return api<{
    mode?: string;
    plane?: string;
    agentId?: string;
    suiteId: string;
    skillId?: string;
    records: AdminBenchSkillScore[];
    ranAt: string;
    autoSummary?: unknown;
    bench: Partial<AdminAutoRouterBenchSnapshot> & {
      updatedAt: string;
      events?: AdminBenchEvent[];
    };
  }>("/godmode-inference/user/auto-router/bench/run", {
    method: "POST",
    body: JSON.stringify({
      suiteId: opts.suiteId,
      candidate: opts.candidate ?? "roster",
      experiment: opts.experiment ?? "fresh",
      ...(opts.agentId ? { agentId: opts.agentId } : {}),
      ...(opts.rosterIds ? { rosterIds: opts.rosterIds } : {}),
      ...(opts.harnessProfile
        ? { harnessProfile: opts.harnessProfile }
        : {}),
      ...(opts.scaffoldHint ? { scaffoldHint: opts.scaffoldHint } : {}),
    }),
  });
}

export function saveAdminBenchFreeSelection(
  rosterIds: string[],
  opts?: { toolSet?: string | null }
) {
  return api<{
    selection: { updatedAt: string; rosterIds: string[] };
    availableFree: AdminBenchRosterRow[];
    catalogFree: AdminBenchRosterRow[];
    freeProviders: Array<{
      provider: string;
      count: number;
      modelIds: string[];
    }>;
  }>("/godmode-inference/admin/auto-router/bench/selection", {
    method: "PUT",
    body: JSON.stringify({
      rosterIds,
      ...(opts?.toolSet ? { toolSet: opts.toolSet } : {}),
    }),
  });
}

export function saveUserBenchFreeSelection(
  rosterIds: string[],
  opts?: { toolSet?: string | null }
) {
  return api<{
    selection: { updatedAt: string; rosterIds: string[] };
    availableFree: AdminBenchRosterRow[];
    catalogFree: AdminBenchRosterRow[];
    freeProviders: Array<{
      provider: string;
      count: number;
      modelIds: string[];
    }>;
  }>("/godmode-inference/user/auto-router/bench/selection", {
    method: "PUT",
    body: JSON.stringify({
      rosterIds,
      ...(opts?.toolSet ? { toolSet: opts.toolSet } : {}),
    }),
  });
}

export type GodModeInferencePlan = {
  id: string;
  priceId: string;
  label: string;
  amountLabel: string;
  interval: string;
  budgetUsd: number;
};

export type GodModeInferenceUserStatus = {
  supplyReady: boolean;
  paymentsConfigured: boolean;
  canCheckout?: boolean;
  plans: GodModeInferencePlan[];
  grant: {
    kind: string;
    status: string;
    remainingUsd: number | null;
    budgetUsd: number | null;
    spentUsd: number;
    promptCount: number;
  } | null;
};

export function fetchGodModeInferenceStatus() {
  return api<GodModeInferenceUserStatus>("/godmode-inference/status");
}

export type GodModeInferenceBillingConfig = {
  supplyReady: boolean;
  paymentsConfigured: boolean;
  publishableKey: string | null;
  plans: GodModeInferencePlan[];
  payPath: string;
};

export function fetchGodModeInferenceBilling() {
  return api<GodModeInferenceBillingConfig>("/godmode-inference/config");
}

export function completeGodModeInferenceCheckout(sessionId: string) {
  return api<{ ok: true; remainingUsd: number | null }>(
    "/godmode-inference/checkout/complete",
    { method: "POST", body: JSON.stringify({ sessionId }) }
  );
}

export function createGodModeInferenceCheckout(
  planId = "pack_10",
  urls?: { successUrl?: string; cancelUrl?: string }
) {
  return api<{ url: string; sessionId: string; planId: string }>(
    "/godmode-inference/checkout",
    {
      method: "POST",
      body: JSON.stringify({
        planId,
        successUrl: urls?.successUrl,
        cancelUrl: urls?.cancelUrl,
      }),
    }
  );
}

export function fetchAdminGodModeInferenceHealth() {
  return api<{
    activeGrants: number;
    totalSpentUsd: number;
    totalBudgetUsd: number;
    supplyReady: boolean;
    plansConfigured: number;
    defaultTrialBudgetUsd?: number;
    deploymentSurface?: "saas" | "local";
  }>("/godmode-inference/admin/health");
}

export type AdminGodModeInferenceGrant = {
  id: string;
  subject_key: string;
  user_id: string | null;
  visitor_key: string | null;
  provider: string;
  mechanism: string;
  status: string;
  kind: string;
  spent_usd: number;
  budget_usd: number | null;
  remaining_usd: number | null;
  prompt_count: number;
  updated_at: string | null;
  provider_key_id: string | null;
  provider_key_hash_masked: string | null;
};

export function fetchAdminGodModeInferenceGrants(opts?: {
  limit?: number;
  status?: string;
}) {
  const q = new URLSearchParams();
  if (opts?.limit) q.set("limit", String(opts.limit));
  if (opts?.status) q.set("status", opts.status);
  const suffix = q.toString() ? `?${q}` : "";
  return api<{
    grants: AdminGodModeInferenceGrant[];
    defaultTrialBudgetUsd: number;
  }>(`/godmode-inference/admin/grants${suffix}`);
}

export function createAdminGodModeInferenceGrant(input: {
  userId: string;
  budgetUsd: number;
}) {
  return api<{ grant: AdminGodModeInferenceGrant }>(
    "/godmode-inference/admin/grants",
    {
      method: "POST",
      body: JSON.stringify(input),
    }
  );
}

export function revokeAdminGodModeInferenceGrant(id: string) {
  return api<{ grant: AdminGodModeInferenceGrant }>(
    `/godmode-inference/admin/grants/${encodeURIComponent(id)}/revoke`,
    { method: "POST", body: "{}" }
  );
}

export function revokeAllAdminGodModeInferenceGrants() {
  return api<{ revoked: number; remainingActive: number }>(
    "/godmode-inference/admin/grants/revoke-all",
    { method: "POST", body: "{}" }
  );
}

export type AdminProviderProbe = {
  providerId: string;
  label: string;
  ok: boolean;
  status?: number;
  error?: string;
  baseUrl: string;
  modelsUrl: string;
  latencyMs: number;
  models: Array<{
    id: string;
    label: string;
    ownedBy?: string;
    contextLength?: number;
    capabilities: string[];
    /** true = probe-confirmed free; false = paid; null = unknown. */
    free: boolean | null;
  }>;
  rateLimits: {
    limitRequests?: number;
    remainingRequests?: number;
    resetRequests?: string;
    limitTokens?: number;
    remainingTokens?: number;
    resetTokens?: string;
    retryAfterSec?: number;
    raw: Record<string, string>;
  };
  docsUrl?: string;
  probedAt: string;
};

export type ModelAcceptProbeRow = {
  provider: string;
  model: string;
  rosterId: string;
  ok: boolean;
  latencyMs: number;
  error?: string;
  textPreview?: string;
};

export type ModelAcceptProbeResult = {
  ranAt: string;
  plane: "platform" | "user";
  okCount: number;
  failCount: number;
  results: ModelAcceptProbeRow[];
};

export function probeAdminInferenceProviders(
  provider?: string,
  opts?: { acceptModels?: boolean; concurrency?: number }
) {
  return api<{
    probes: AdminProviderProbe[];
    catalogRows?: AdminCatalogModelRow[];
    accept?: ModelAcceptProbeResult | null;
  }>("/godmode-inference/admin/probe", {
    method: "POST",
    body: JSON.stringify({
      ...(provider ? { provider } : {}),
      ...(opts?.acceptModels === false ? { acceptModels: false } : {}),
      ...(opts?.concurrency != null ? { concurrency: opts.concurrency } : {}),
    }),
  });
}

export function runAdminModelAcceptProbe(opts?: {
  provider?: string;
  rosterIds?: string[];
  concurrency?: number;
}) {
  return api<{ accept: ModelAcceptProbeResult }>(
    "/godmode-inference/admin/models/accept-probe",
    {
      method: "POST",
      body: JSON.stringify({
        ...(opts?.provider ? { provider: opts.provider } : {}),
        ...(opts?.rosterIds ? { rosterIds: opts.rosterIds } : {}),
        ...(opts?.concurrency != null
          ? { concurrency: opts.concurrency }
          : {}),
      }),
    }
  );
}

export function runUserModelAcceptProbe(opts?: {
  provider?: string;
  rosterIds?: string[];
  concurrency?: number;
}) {
  return api<{ accept: ModelAcceptProbeResult }>(
    "/godmode-inference/user/models/accept-probe",
    {
      method: "POST",
      body: JSON.stringify({
        ...(opts?.provider ? { provider: opts.provider } : {}),
        ...(opts?.rosterIds ? { rosterIds: opts.rosterIds } : {}),
        ...(opts?.concurrency != null
          ? { concurrency: opts.concurrency }
          : {}),
      }),
    }
  );
}

export function patchAdminGodModeInferenceGrantBudget(
  id: string,
  budgetUsd: number
) {
  return api<{ grant: AdminGodModeInferenceGrant }>(
    `/godmode-inference/admin/grants/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify({ budgetUsd }) }
  );
}

export function setAdminDefaultTrialBudget(budgetUsd: number) {
  return api<{ defaultTrialBudgetUsd: number }>(
    "/godmode-inference/admin/default-trial-budget",
    { method: "PUT", body: JSON.stringify({ budgetUsd }) }
  );
}

export interface WorkspaceTemplateNode {
  id: string;
  label: string;
  icon: string;
  segment?: string;
  kind: string;
  children?: WorkspaceTemplateNode[];
}

export function fetchAdminWorkspaceTemplate() {
  return api<{
    structure: WorkspaceTemplateNode | null;
    sidebarPages: string[];
    agents: Array<{ id: string; label: string; note: string }>;
    welcomeWiki: { slug: string; title: string; space: string };
    bootstrapNote: string;
    editable: boolean;
    source: string;
  }>("/admin/workspace-template");
}

export function createMarketplaceListing(body: {
  kind: string;
  resourceId?: string;
  title?: string;
  description?: string;
  priceCredits?: number;
  priceCents?: number;
  currency?: string;
  sellerKind?: "official" | "user";
  deliveryMode?: "clone" | "live";
  pricingModel?: "one_time" | "subscription" | "metered";
  pricePeriod?: string;
  meterUnit?: string;
  meterRate?: number;
  license?: string;
  inferenceEndpointId?: string;
  catalogEntryId?: string;
  bundleChildren?: unknown[];
  stripeConnectAttestation?: boolean;
}) {
  return actionDto<{ id: string }>("MarketplaceListing", "publish", {
    kind: body.kind,
    resource_id: body.resourceId,
    title: body.title,
    description: body.description,
    price_credits: body.priceCredits,
    price_cents: body.priceCents,
    currency: body.currency,
    seller_kind: body.sellerKind,
    delivery_mode: body.deliveryMode,
    pricing_model: body.pricingModel,
    price_period: body.pricePeriod,
    meter_unit: body.meterUnit,
    meter_rate: body.meterRate,
    license: body.license,
    inference_endpoint_id: body.inferenceEndpointId,
    catalog_entry_id: body.catalogEntryId,
    bundle_children: body.bundleChildren,
    stripe_connect_attestation: body.stripeConnectAttestation,
  }, undefined, true);
}

/** Bind a live workspace resource to a Community catalog pin (#596). */
export function bindMarketplaceLiveListing(body: {
  catalogEntryId: string;
  resourceId: string;
  kind?: string;
  title?: string;
  description?: string;
  priceCents?: number;
  stripeConnectAttestation?: boolean;
}) {
  return actionDto<{ id: string }>(
    "MarketplaceListing",
    "bind_live",
    {
      catalog_entry_id: body.catalogEntryId,
      resource_id: body.resourceId,
      kind: body.kind,
      title: body.title,
      description: body.description,
      price_cents: body.priceCents,
      stripe_connect_attestation: body.stripeConnectAttestation,
    },
    undefined,
    true
  );
}

export function acceptMarketplaceTos() {
  return actionDto<{ tosVersion: string; acceptedAt: string }>(
    "MarketplaceSellerAccount",
    "accept_tos",
    {},
    undefined,
    true
  );
}

export function connectMarketplacePayout(body: {
  stripeConnectAccountId?: string | null;
  paypalMerchantId?: string | null;
  metamaskAddress?: string | null;
  payoutPreference?: "stripe" | "paypal" | "crypto";
}) {
  return actionDto<Record<string, unknown>>(
    "MarketplaceSellerAccount",
    "connect_payout",
    {
      stripe_connect_account_id: body.stripeConnectAccountId,
      paypal_merchant_id: body.paypalMerchantId,
      metamask_address: body.metamaskAddress,
      payout_preference: body.payoutPreference,
    },
    undefined,
    true
  );
}

export function startMarketplaceStripeConnect(body?: { returnUrl?: string; refreshUrl?: string }) {
  return actionDto<{
    url: string;
    accountId: string;
    onboardingStatus: string;
    publicHandle?: string;
    storefrontUrl?: string;
  }>(
    "MarketplaceSellerAccount",
    "start_stripe_connect",
    {
      return_url: body?.returnUrl,
      refresh_url: body?.refreshUrl,
    },
    undefined,
    true
  );
}

export function refreshMarketplaceStripeConnect() {
  return actionDto<Record<string, unknown>>(
    "MarketplaceSellerAccount",
    "refresh_stripe_connect",
    {},
    undefined,
    true
  );
}

export function fetchMarketplaceCommerceConfig() {
  return actionDto<{
    tosVersion: string;
    platformFeeBps: number;
    tosAccepted?: boolean;
    stripeConnectAccountId?: string | null;
    paypalMerchantId?: string | null;
    metamaskAddress?: string | null;
    onboardingStatus?: string | null;
    payoutReady?: boolean;
    stripePayoutsEnabled?: boolean;
    publicHandle?: string | null;
    storefrontUrl?: string | null;
    providers: { stripe: boolean; paypal: boolean; crypto: boolean };
    cryptoTreasuryAddress: string | null;
    cryptoChainId: number;
    cryptoAsset: string;
  }>("MarketplaceSellerAccount", "commerce_config", {});
}

export function startCloudMarketplaceCheckout(body: {
  listingId: string;
  successUrl: string;
  cancelUrl: string;
  email?: string;
  tosAccepted: boolean;
}) {
  return api<{ url: string; sessionId: string; orderId: string }>(
    "/marketplace/cloud-checkout",
    {
      method: "POST",
      body: JSON.stringify(body),
    }
  );
}

export function completeCloudMarketplaceCheckout(sessionId: string) {
  return api<{
    ok: true;
    deliveryKind: "plugin" | "clone";
    install?: Record<string, unknown>;
    import?: Record<string, unknown>;
    alreadyInstalled?: boolean;
    entryId?: string;
  }>("/marketplace/cloud-checkout/complete", {
    method: "POST",
    body: JSON.stringify({ sessionId }),
  });
}

/** Link a paid guest Checkout session to the signed-in Cloud buyer (#726). */
export function reclaimCloudMarketplacePurchase(body: {
  sessionId: string;
  email?: string;
}) {
  return api<{
    linked: boolean;
    listingId: string | null;
    catalogEntryId: string | null;
    order: {
      id: string;
      status: string;
      listing_id: string | null;
      catalog_entry_id: string | null;
    };
  }>("/marketplace/commerce/reclaim", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export type SellerLinkStatus = {
  linked: boolean;
  sellerActive: boolean;
  planId: string | null;
  source: string | null;
  cloudUserHint: string | null;
  linkedAt: string | null;
  githubConnected: boolean;
  /** Seller Cloud GitHub login for Local catalog claim/publish (#711). */
  githubLogin: string | null;
  tosAccepted: boolean;
  stripePayoutReady: boolean;
};

export function fetchSellerLinkStatus() {
  return api<SellerLinkStatus>("/marketplace/seller-link/status");
}

export function startSellerLink() {
  return api<{
    deviceCode: string;
    userCode: string;
    verificationUrl: string;
    expiresIn: number;
    interval: number;
  }>("/marketplace/seller-link/start", { method: "POST", body: "{}" });
}

export function startSellerLinkRedirect(returnUrl: string) {
  return api<{ state: string; connectUrl: string; expiresIn: number }>(
    "/marketplace/seller-link/start-redirect",
    {
      method: "POST",
      body: JSON.stringify({ returnUrl }),
    }
  );
}

export function exchangeSellerLink(code: string) {
  return api<{ status: string } & SellerLinkStatus>("/marketplace/seller-link/exchange", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

export function pollSellerLink(deviceCode: string) {
  return api<{ status: string } & Partial<SellerLinkStatus>>(
    "/marketplace/seller-link/poll",
    {
      method: "POST",
      body: JSON.stringify({ deviceCode }),
    }
  );
}

export function unlinkSellerLink() {
  return api<{ ok: true; linked: false }>("/marketplace/seller-link", {
    method: "DELETE",
  });
}

export function fetchSellerLinkRedirectSession(state: string) {
  return api<{
    state: string;
    returnUrl: string;
    status: string;
    expiresAt: string;
  }>(`/saas/seller-link/redirect?state=${encodeURIComponent(state)}`);
}

export function completeSellerLinkRedirect(state: string) {
  return api<{ ok: true; redirectUrl: string; sellerActive: boolean }>(
    "/saas/seller-link/redirect/complete",
    {
      method: "POST",
      body: JSON.stringify({ state }),
    }
  );
}

export function fetchSellerEntitlement() {
  return api<{
    sellerActive: boolean;
    planId: string | null;
    source: string | null;
    githubConnected?: boolean;
    githubLogin?: string | null;
    tosAccepted?: boolean;
    stripePayoutReady?: boolean;
  }>("/saas/seller-entitlement");
}

export function startSellerGithubRedirect(returnUrl: string) {
  return api<{ state: string; connectUrl: string; expiresIn: number }>(
    "/marketplace/seller-link/github-redirect",
    {
      method: "POST",
      body: JSON.stringify({ returnUrl }),
    }
  );
}

export function fetchSellerGithubRedirectSession(state: string) {
  return api<{
    state: string;
    returnUrl: string;
    status: string;
    expiresAt: string;
  }>(`/saas/seller-link/github-redirect?state=${encodeURIComponent(state)}`);
}

export function completeSellerGithubRedirect(state: string) {
  return api<{ ok: true; redirectUrl: string; sellerActive: boolean }>(
    "/saas/seller-link/github-redirect/complete",
    {
      method: "POST",
      body: JSON.stringify({ state }),
    }
  );
}

/** Workspace-optional GitHub OAuth for complimentary Seller-only Cloud logins (#711). */
export function startSellerGithubConnect(returnPath: string) {
  return api<{ url: string }>("/saas/seller-link/github-connect", {
    method: "POST",
    body: JSON.stringify({ returnPath }),
  });
}

export function startSellerStripeRedirect(returnUrl: string) {
  return api<{ state: string; connectUrl: string; expiresIn: number }>(
    "/marketplace/seller-link/stripe-redirect",
    {
      method: "POST",
      body: JSON.stringify({ returnUrl }),
    }
  );
}

export function fetchSellerStripeRedirectSession(state: string) {
  return api<{
    state: string;
    returnUrl: string;
    status: string;
    expiresAt: string;
  }>(`/saas/seller-link/stripe-redirect?state=${encodeURIComponent(state)}`);
}

export function startSellerStripeConnect(state: string) {
  return api<{
    url: string;
    accountId: string;
    onboardingStatus: string;
    publicHandle: string;
    storefrontUrl: string;
  }>("/saas/seller-link/stripe-connect", {
    method: "POST",
    body: JSON.stringify({ state }),
  });
}

export function refreshSellerStripeConnect() {
  return api<Record<string, unknown>>("/saas/seller-link/stripe-refresh", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function completeSellerStripeRedirect(state: string) {
  return api<{ ok: true; redirectUrl: string; sellerActive: boolean }>(
    "/saas/seller-link/stripe-redirect/complete",
    {
      method: "POST",
      body: JSON.stringify({ state }),
    }
  );
}

export function approveCloudSellerLink(userCode: string) {
  return api<{ ok: true; userCode: string; expiresAt: string }>(
    "/saas/seller-link/approve",
    {
      method: "POST",
      body: JSON.stringify({ user_code: userCode }),
    }
  );
}

export function denyCloudSellerLink(userCode: string) {
  return api<{ ok: true }>("/saas/seller-link/deny", {
    method: "POST",
    body: JSON.stringify({ user_code: userCode }),
  });
}

export function startMarketplaceCheckout(body: {
  provider: "stripe" | "paypal" | "crypto";
  listingId?: string;
  catalogEntryId?: string;
  successUrl: string;
  cancelUrl: string;
}) {
  return actionDto<{
    order: { id: string; status: string };
    checkout: {
      provider: string;
      url?: string;
      sessionId?: string;
      paypalOrderId?: string;
      crypto?: {
        treasuryAddress: string;
        chainId: number;
        asset: string;
        amountCents: number;
        orderId: string;
        memo: string;
      };
    };
  }>(
    "MarketplaceOrder",
    "start_checkout",
    {
      provider: body.provider,
      listing_id: body.listingId,
      catalog_entry_id: body.catalogEntryId,
      success_url: body.successUrl,
      cancel_url: body.cancelUrl,
    },
    undefined,
    true
  );
}

export function confirmMarketplaceStripeSession(sessionId: string) {
  return actionDto<Record<string, unknown>>(
    "MarketplaceOrder",
    "confirm_stripe_session",
    { session_id: sessionId },
    undefined,
    true
  );
}

export type MarketplaceOrderRow = {
  id: string;
  listing_id: string | null;
  catalog_entry_id: string | null;
  status: string;
  amount_cents: number;
  platform_fee_cents: number;
  seller_kind: string | null;
  provider: string | null;
  created_at: string;
};

export async function fetchMyMarketplaceOrders(): Promise<MarketplaceOrderRow[]> {
  const res = await fetchRecords("MarketplaceOrder", { limit: 200 });
  return (res.records ?? []).map((row) => {
    const d = row.data;
    return {
      id: row.id,
      listing_id: typeof d.listing_id === "string" ? d.listing_id : null,
      catalog_entry_id:
        typeof d.catalog_entry_id === "string" ? d.catalog_entry_id : null,
      status: String(d.status ?? ""),
      amount_cents: Number(d.amount_cents ?? 0) || 0,
      platform_fee_cents: Number(d.platform_fee_cents ?? 0) || 0,
      seller_kind: typeof d.seller_kind === "string" ? d.seller_kind : null,
      provider: typeof d.provider === "string" ? d.provider : null,
      created_at: String(d.created_at ?? ""),
    };
  });
}

export function confirmMarketplaceCryptoPayment(orderId: string, txHash: string) {
  return actionDto<Record<string, unknown>>(
    "MarketplaceOrder",
    "confirm_crypto",
    { tx_hash: txHash },
    orderId,
    true
  );
}

export function fetchMyMarketplaceListings() {
  return api<{
    listings: MarketplaceListing[];
    catalogOrphans?: Array<{
      id: string;
      title: string;
      author: string;
      priceCents: number;
    }>;
    githubLogin?: string | null;
  }>("/marketplace/my/listings");
}

export function archiveMarketplaceListing(listingId: string) {
  return actionDto<{ id: string; status: string }>(
    "MarketplaceListing",
    "archive",
    {},
    listingId,
    true
  );
}

export function fetchMarketplaceEntitlements() {
  return api<{ entitlements: MarketplaceEntitlement[] }>("/marketplace/entitlements");
}

export function cancelMarketplaceEntitlement(entitlementId: string) {
  return actionDto<{ ok: boolean }>(
    "MarketplaceEntitlement",
    "cancel",
    {},
    entitlementId,
    true
  );
}

export function fetchInferenceEndpoints() {
  return api<{ endpoints: InferenceEndpoint[] }>("/marketplace/inference/endpoints");
}

export function createInferenceEndpoint(body: {
  name: string;
  baseModelPath: string;
  adapterIds?: string[];
  meterUnit?: string;
  meterRate?: number;
  capacityHint?: number;
}) {
  return actionDto<{ id: string }>("InferenceEndpoint", "publish", {
    name: body.name,
    base_model_path: body.baseModelPath,
    adapter_ids_json: body.adapterIds,
    meter_unit: body.meterUnit,
    meter_rate: body.meterRate,
    capacity_hint: body.capacityHint,
  }, undefined, true);
}

export function acquireMarketplaceListing(listingId: string) {
  return actionDto<{
    ok: boolean;
    mode: "clone" | "live";
    import?: { kind: string; newId: string };
    entitlementId?: string;
    shareGrantId?: string;
    balance: number;
  }>("MarketplaceListing", "acquire", {}, listingId, true);
}

export function exportPortableEntity(kind: string, resourceId: string) {
  return actionDto<{ bundle: unknown }>("MarketplaceListing", "export_portable", {
    kind,
    resource_id: resourceId,
  });
}

export function importPortableBundle(bundle: unknown) {
  return actionDto<{ ok: boolean; kind: string; newId: string }>(
    "MarketplaceListing",
    "import_portable",
    { bundle } as Record<string, unknown>,
    undefined,
    true
  );
}

/* ----------------------------- Sharing ----------------------------- */

export interface SharedSidebarDivision {
  grantId: string;
  id: string;
  label: string;
  basePath: string;
  resourceKind: string;
  resourceId: string;
}

export interface SharedSidebarDepartment {
  id: string;
  label: string;
  basePath: string;
  divisions: SharedSidebarDivision[];
}

export interface SharedSidebarOwner {
  ownerUserId: string;
  ownerDisplayName: string;
  departments: SharedSidebarDepartment[];
}

export function fetchShareGrants() {
  return api<{
    grants: Array<Record<string, unknown>>;
    sharedTree: SharedSidebarOwner[];
  }>("/shares/");
}

export function fetchShareGrantsForResource(kind: string, resourceId: string) {
  return api<{ grants: Array<Record<string, unknown>> }>(
    `/shares/resource/${encodeURIComponent(kind)}/${encodeURIComponent(resourceId)}`
  );
}

export function lookupUserByEmail(email: string) {
  const qs = new URLSearchParams({ email });
  return api<{
    user: { id: string; email: string; displayName: string; avatarUrl: string | null; isAdmin: boolean };
  }>(`/auth/users/lookup?${qs}`);
}

export function fetchTenantMembers(tenantId: string) {
  return api<{
    members: Array<{
      id: string;
      email: string;
      displayName: string;
      avatarUrl: string | null;
      role: string;
    }>;
  }>(`/auth/tenants/${encodeURIComponent(tenantId)}/members`);
}

export function createShareGrant(body: {
  resourceKind: string;
  resourceId: string;
  granteeUserId?: string;
  granteeTenantId?: string;
  role?: string;
}) {
  return actionDto<{ id: string }>("ShareGrant", "grant", {
    resource_kind: body.resourceKind,
    resource_id: body.resourceId,
    grantee_user_id: body.granteeUserId,
    grantee_tenant_id: body.granteeTenantId,
    role: body.role,
  }, undefined, true);
}

export function revokeShareGrant(grantId: string) {
  return actionDto<{ ok: boolean }>("ShareGrant", "revoke", {}, grantId, true);
}

/** A model shared with the current user for FREE inference. */
export interface SharedModel {
  grantId: string;
  endpointId: string;
  name: string;
  ownerUserId: string;
  ownerDisplayName: string;
  baseModelName: string;
}

/** Share one of my local models with a friend for free inference. */
export function shareModel(body: {
  modelPath: string;
  granteeUserId?: string;
  granteeEmail?: string;
  name?: string;
}) {
  return actionDto<{ id: string; endpointId: string }>(
    "ShareGrant",
    "share_model",
    {
      model_path: body.modelPath,
      grantee_user_id: body.granteeUserId,
      grantee_email: body.granteeEmail,
      name: body.name,
    },
    undefined,
    true
  );
}

/** Models shared WITH me (incoming free `model` grants). */
export function fetchSharedModels() {
  return api<{ models: SharedModel[] }>("/shares/models");
}

export function cloneSharedResource(kind: string, resourceId: string) {
  return actionDto<{ ok: boolean; kind: string; newId: string }>(
    "ShareGrant",
    "clone_shared",
    { kind, resource_id: resourceId },
    undefined,
    true
  );
}

/* ----------------------------- User-to-user DM chat ----------------------------- */

export interface DmUserSummary {
  id: string;
  email: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  online: boolean;
}

export interface DmContact extends DmUserSummary {
  relationship: "share" | "tenant" | "lookup";
}

export interface DmAgentSummary {
  id: string;
  tenantId: string;
  name: string;
  icon: string | null;
  username: string | null;
}

export interface DmConversationMember {
  memberKind: "user" | "agent";
  userId: string | null;
  role: "owner" | "member";
  joinedAt: string;
  lastReadAt: string | null;
  user: DmUserSummary | null;
  agentId: string | null;
  agentTenantId: string | null;
  agent: DmAgentSummary | null;
}

export interface DmConversation {
  id: string;
  kind: "direct" | "group" | "public";
  title: string | null;
  slug?: string | null;
  plane?: "install" | "cloud";
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  unreadCount: number;
  members: DmConversationMember[];
  displayTitle: string;
}

export type PublicChannelRole =
  | "admin"
  | "moderator"
  | "member"
  | "visitor";

export interface PublicChannelRow {
  id: string;
  slug: string;
  title: string;
  plane: "install" | "cloud";
  kind: "public";
  /** Bound channel agent id (`channel-{slug}`). */
  agentId: string;
  viewerRole?: PublicChannelRole;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  displayTitle: string;
  unreadCount: number;
}

export interface PublicChatEntitlement {
  ok: boolean;
  reason: string;
  cloudSeat: boolean;
  seller: boolean;
  paidInference: boolean;
  /** Signed-in non-temporary users may post in this-install `#local`. */
  installLocalOk?: boolean;
}

export interface DmDirectoryResponse {
  conversations: DmConversation[];
  installChannels: PublicChannelRow[];
  cloudChannels: PublicChannelRow[];
  cloudLobbyOnline: boolean;
  /** True when this Bridge hosts Cloud lobby SoR (SaaS). Local proxies reads only. */
  cloudLobbyHostedHere?: boolean;
  entitlement: PublicChatEntitlement;
}

export interface DmAttachment {
  id: string;
  kind: "image" | "file" | "resource_ref";
  blobId: string | null;
  href: string | null;
  resourceKind: string | null;
  resourceId: string | null;
  label: string | null;
  mime: string | null;
  size: number | null;
}

export interface DmMention {
  handle: string;
  subjectKind: "user" | "agent";
  subjectId: string;
  agentTenantId?: string | null;
}

export interface DmMessage {
  id: string;
  conversationId: string;
  senderKind: "user" | "agent";
  senderUserId: string | null;
  sender: DmUserSummary | null;
  senderAgentId: string | null;
  senderAgent: DmAgentSummary | null;
  bodyText: string;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  attachments: DmAttachment[];
  mentions?: DmMention[];
}

export interface DmAttachmentInput {
  kind: "image" | "file" | "resource_ref";
  blobId?: string;
  resourceKind?: string;
  resourceId?: string;
  label?: string;
  href?: string;
  mime?: string;
  size?: number;
}

export interface DmBlobUpload {
  id: string;
  filename: string;
  mime: string;
  size: number;
  href: string;
}

export function fetchDmContacts(email?: string) {
  const qs = email ? `?email=${encodeURIComponent(email)}` : "";
  return api<{ contacts: DmContact[] }>(`/dm/contacts${qs}`);
}

export function fetchDmUnread() {
  return api<{ unread: number }>("/dm/unread");
}

export function fetchDmConversations() {
  return api<{ conversations: DmConversation[] }>("/dm/conversations");
}

export function fetchDmDirectory() {
  return api<DmDirectoryResponse>("/dm/directory");
}

export function fetchPublicChatEntitlement() {
  return api<{ entitlement: PublicChatEntitlement }>("/dm/public-chat-entitlement");
}

export function ensureAgentDm(agentId: string) {
  return api<{ conversation: DmConversation }>("/dm/agent-dm", {
    method: "POST",
    body: JSON.stringify({ agentId }),
  });
}

export function fetchCloudLobbyMessages(
  slug: string,
  opts?: { before?: string; limit?: number }
) {
  const params = new URLSearchParams();
  if (opts?.before) params.set("before", opts.before);
  if (opts?.limit != null) params.set("limit", String(opts.limit));
  const qs = params.toString();
  return api<{ messages: DmMessage[]; plane: string; slug: string }>(
    `/dm/cloud-lobby/${encodeURIComponent(slug)}/messages${qs ? `?${qs}` : ""}`
  );
}

export function fetchDmConversation(id: string) {
  return api<{ conversation: DmConversation }>(`/dm/conversations/${id}`);
}

export function createDmConversation(body: {
  kind?: "direct" | "group";
  title?: string;
  memberUserIds?: string[];
  memberEmails?: string[];
  memberAgents?: Array<{ agentId: string; agentTenantId?: string }>;
}) {
  return actionDto<RecordRowClient>("DirectConversation", "start", {
    kind: body.kind,
    title: body.title,
    member_user_ids: body.memberUserIds,
    member_agents: body.memberAgents?.map((a) => ({
      agent_id: a.agentId,
      agent_tenant_id: a.agentTenantId,
    })),
  }).then((row) => ({ conversation: rowDto<DmConversation>(row) }));
}

export function fetchDmMessages(
  conversationId: string,
  opts?: { before?: string; limit?: number }
) {
  const params = new URLSearchParams();
  if (opts?.before) params.set("before", opts.before);
  if (opts?.limit != null) params.set("limit", String(opts.limit));
  const qs = params.toString() ? `?${params}` : "";
  return api<{ messages: DmMessage[] }>(
    `/dm/conversations/${conversationId}/messages${qs}`
  );
}

export function sendDmMessage(
  conversationId: string,
  body: { bodyText?: string; attachments?: DmAttachmentInput[] }
) {
  return actionDto<RecordRowClient>("DirectMessage", "send", {
    conversation_id: conversationId,
    body_text: body.bodyText,
    attachments: body.attachments,
  }).then((row) => ({ message: rowDto<DmMessage>(row) }));
}

export function markDmConversationRead(
  conversationId: string,
  messageId?: string
) {
  return actionDto<{ ok: boolean }>(
    "DirectConversation",
    "mark_read",
    { message_id: messageId },
    conversationId
  );
}

export function addDmConversationMember(
  conversationId: string,
  body: { userId?: string; email?: string }
) {
  return actionDto<{ member: DmConversationMember }>(
    "DirectConversation",
    "add_member",
    { user_id: body.userId },
    conversationId
  );
}

export function removeDmConversationMember(
  conversationId: string,
  userId: string
) {
  return actionDto<{ ok: boolean }>(
    "DirectConversation",
    "remove_member",
    { user_id: userId },
    conversationId,
    true
  );
}

export function shareDmResource(
  conversationId: string,
  body: {
    resourceKind: string;
    resourceId: string;
    role?: "viewer" | "editor" | "owner";
  }
) {
  return actionDto<{
    grants: Array<{ granteeUserId: string; grantId: string }>;
  }>("DirectConversation", "share", {
    resource_kind: body.resourceKind,
    resource_id: body.resourceId,
    role: body.role,
  }, conversationId, true);
}

export function sendDmTyping(conversationId: string) {
  return api<{ ok: boolean }>(`/dm/conversations/${conversationId}/typing`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function uploadDmFile(file: File): Promise<DmBlobUpload> {
  const form = new FormData();
  form.append("file", file);
  const tenantId = getActiveTenantId();
  const headers = new Headers();
  if (tenantId) headers.set("X-Tenant-Id", tenantId);
  const res = await fetch(`${API_BASE}/dm/uploads`, {
    method: "POST",
    credentials: "include",
    headers,
    body: form,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error ?? res.statusText);
  }
  const data = (await res.json()) as { blob: DmBlobUpload };
  return data.blob;
}

/* ----------------------------- Notifications ----------------------------- */

export interface AppNotification {
  id: string;
  recipient_kind: "user" | "agent";
  recipient_id: string;
  recipient_tenant_id: string | null;
  category: string;
  title: string;
  body: string | null;
  link: string | null;
  resource_kind: string | null;
  resource_id: string | null;
  read_at: string | null;
  created_at: string;
}

export function fetchNotifications(opts?: { unreadOnly?: boolean; limit?: number }) {
  const qs = new URLSearchParams();
  if (opts?.unreadOnly) qs.set("unread", "1");
  if (opts?.limit) qs.set("limit", String(opts.limit));
  const suffix = qs.toString() ? `?${qs}` : "";
  return api<{ notifications: AppNotification[]; unreadCount: number }>(
    `/notifications${suffix}`
  );
}

export function fetchNotificationUnreadCount() {
  return api<{ unreadCount: number }>("/notifications/unread-count");
}

export function markNotificationsRead(input: { ids?: string[]; all?: boolean }) {
  if (input.all) {
    return actionDto<{ changed: number }>(
      "Notification",
      "mark_all_read",
      {}
    ).then(({ changed }) => ({ updated: changed, unreadCount: 0 }));
  }
  return Promise.all(
    (input.ids ?? []).map((id) =>
      actionDto("Notification", "mark_read", {}, id)
    )
  ).then((rows) => ({ updated: rows.length, unreadCount: 0 }));
}

export function deleteNotification(id: string) {
  return deleteDto("Notification", id).then(() => ({ ok: true, unreadCount: 0 }));
}

export function clearNotifications(input: { readOnly?: boolean } = {}) {
  return actionDto<{ deleted: number }>("Notification", "clear", {
    read_only: input.readOnly,
  }).then(({ deleted }) => ({ deleted, unreadCount: 0 }));
}

/* ----------------------------- Automations (Hooks) ----------------------------- */

export type HookTriggerKind = "event" | "schedule";
export type HookActionKind =
  | "notify"
  | "run_agent"
  | "run_workflow"
  | "send_message"
  | "webhook"
  | "gate";

export interface Hook {
  id: string;
  owner_kind: "user" | "agent";
  owner_id: string;
  owner_tenant_id: string | null;
  name: string;
  enabled: number;
  trigger_kind: HookTriggerKind;
  event_type: string | null;
  schedule_cron: string | null;
  condition_json: string | null;
  action_kind: HookActionKind;
  action_config_json: string | null;
  rate_limit_per_hour: number | null;
  require_approval: number;
  created_at: string;
  updated_at: string;
  last_fired_at: string | null;
}

export interface HookRun {
  id: string;
  hook_id: string;
  event_id: string | null;
  status: "success" | "error" | "skipped" | "pending_approval";
  detail: string | null;
  result_json: string | null;
  created_at: string;
}

export interface AppEvent {
  id: string;
  type: string;
  actor_kind: "user" | "agent" | "system";
  actor_id: string | null;
  tenant_id: string | null;
  payload_json: string | null;
  created_at: string;
}

export interface CreateHookBody {
  ownerKind?: "user" | "agent";
  ownerId?: string;
  name: string;
  enabled?: boolean;
  triggerKind: HookTriggerKind;
  eventType?: string | null;
  scheduleCron?: string | null;
  conditionJson?: string | null;
  actionKind: HookActionKind;
  actionConfigJson?: string | null;
  rateLimitPerHour?: number | null;
  requireApproval?: boolean;
}

export function fetchHooks() {
  return api<{ hooks: Hook[]; agentIds: string[] }>("/hooks/");
}

export function createHook(body: CreateHookBody) {
  return createDto<Hook>("Hook", {
    owner_kind: body.ownerKind,
    owner_id: body.ownerId,
    name: body.name,
    enabled: body.enabled,
    trigger_kind: body.triggerKind,
    event_type: body.eventType,
    schedule_cron: body.scheduleCron,
    condition_json: body.conditionJson,
    action_kind: body.actionKind,
    action_config_json: body.actionConfigJson,
    require_approval: body.requireApproval,
  }).then((hook) => ({ hook }));
}

export function updateHook(id: string, body: Partial<CreateHookBody>) {
  return updateDto<Hook>("Hook", id, {
    owner_kind: body.ownerKind,
    owner_id: body.ownerId,
    name: body.name,
    enabled: body.enabled,
    trigger_kind: body.triggerKind,
    event_type: body.eventType,
    schedule_cron: body.scheduleCron,
    condition_json: body.conditionJson,
    action_kind: body.actionKind,
    action_config_json: body.actionConfigJson,
    require_approval: body.requireApproval,
  }).then((hook) => ({ hook }));
}

export function deleteHook(id: string) {
  return deleteDto("Hook", id);
}

export function fetchHookRuns(id: string) {
  return api<{ runs: HookRun[] }>(`/hooks/${id}/runs`);
}

export function approveHookRun(runId: string) {
  return actionDto<{ ok: boolean }>("HookRun", "approve", {}, runId, true);
}

export function rejectHookRun(runId: string) {
  return actionDto<{ ok: boolean }>("HookRun", "reject", {}, runId, true);
}

export function fetchEvents(limit?: number) {
  const suffix = limit ? `?limit=${limit}` : "";
  return api<{ events: AppEvent[]; eventTypes: string[] }>(`/events/${suffix}`);
}

/* ----------------------------- Support ----------------------------- */

export type SupportTicketStatus = "open" | "in_progress" | "resolved" | "closed";

export interface SupportTicket {
  id: string;
  requester_kind: "user" | "agent";
  requester_id: string;
  requester_tenant_id: string | null;
  subject: string;
  body: string;
  category: string | null;
  status: SupportTicketStatus;
  priority: string | null;
  target_kind?: string | null;
  owner_user_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupportMessage {
  id: string;
  ticket_id: string;
  author_kind: "user" | "agent" | "admin";
  author_id: string;
  body: string;
  created_at: string;
}

export interface SupportGroupMember {
  group_id: string;
  member_kind: "user" | "agent";
  member_id: string;
  tenant_id: string | null;
  created_at: string;
}

export function createSupportTicket(body: {
  subject: string;
  body: string;
  category?: string | null;
  targetKind?: "platform_github" | "platform_admin" | "resource_owner";
  sharedGrantId?: string | null;
  ownerUserId?: string | null;
}): Promise<{
  ticket?: SupportTicket & {
    html_url?: string;
    github_issue_number?: number;
    redirect_url?: string;
  };
  redirectUrl?: string;
  kind?: string;
  htmlUrl?: string;
  number?: number;
}> {
  return actionDto<RecordRowClient>("SupportTicket", "open", {
    subject: body.subject,
    body: body.body,
    category: body.category,
    target_kind: body.targetKind,
    shared_grant_id: body.sharedGrantId,
    owner_user_id: body.ownerUserId,
  }).then((row) => {
    const ticket = rowDto<
      SupportTicket & {
        html_url?: string;
        github_issue_number?: number;
        redirect_url?: string;
      }
    >(row);
    if (ticket.html_url) {
      return {
        ticket,
        htmlUrl: ticket.html_url,
        number: ticket.github_issue_number,
        kind: "platform_github",
      };
    }
    if (ticket.redirect_url) {
      return {
        ticket,
        redirectUrl: ticket.redirect_url,
        kind: "platform_github",
      };
    }
    return { ticket };
  });
}

export function fetchOwnerSupportTickets() {
  return api<{ tickets: SupportTicket[] }>("/support/owner/tickets");
}

export function fetchMySupportTickets() {
  return api<{ tickets: SupportTicket[] }>("/support/tickets");
}

export function fetchStaffSupportTickets(status?: SupportTicketStatus) {
  const suffix = status ? `?status=${status}` : "";
  return api<{ tickets: SupportTicket[] }>(`/support/staff/tickets${suffix}`);
}

export function fetchSupportTicket(id: string) {
  return api<{ ticket: SupportTicket; messages: SupportMessage[] }>(
    `/support/tickets/${id}`
  );
}

export function postSupportMessage(id: string, body: string) {
  return actionDto<RecordRowClient>("SupportMessage", "reply", {
    ticket_id: id,
    body,
  }).then((row) => ({ message: rowDto<SupportMessage>(row) }));
}

export function fetchSupportGroup() {
  return api<{
    group: { id: string; slug: string; name: string; description: string | null };
    members: SupportGroupMember[];
    canManage: boolean;
    isMember: boolean;
  }>("/support/group");
}

export function addSupportGroupMember(body: {
  memberKind: "user" | "agent";
  memberId: string;
  tenantId?: string | null;
}) {
  return actionDto<{ member: SupportGroupMember }>("PlatformGroupMember", "add", {
    group_id: "support",
    member_kind: body.memberKind,
    member_id: body.memberId,
    tenant_id: body.tenantId,
  }, undefined, true);
}

export function removeSupportGroupMember(body: {
  memberKind: "user" | "agent";
  memberId: string;
  tenantId?: string | null;
}) {
  return actionDto<{ ok: boolean }>("PlatformGroupMember", "remove", {
    group_id: "support",
    member_kind: body.memberKind,
    member_id: body.memberId,
    tenant_id: body.tenantId,
  }, undefined, true);
}

export function fetchAdminSupportTickets(status?: SupportTicketStatus) {
  const suffix = status ? `?status=${status}` : "";
  return api<{ tickets: SupportTicket[] }>(`/support/admin/tickets${suffix}`);
}

export function updateAdminSupportTicket(
  id: string,
  body: { status?: SupportTicketStatus; priority?: string | null }
) {
  return actionDto<RecordRowClient>("SupportTicket", "set_status", body, id)
    .then((row) => ({ ticket: rowDto<SupportTicket>(row) }));
}

/* ----------------------------- Wiki ----------------------------- */

export type WikiVisibility = "internal" | "external";

export interface WikiPage {
  id: string;
  tenant_id: string;
  space: string | null;
  slug: string;
  title: string;
  body_markdown: string;
  visibility: WikiVisibility;
  author_user_id: string;
  created_at: string;
  updated_at: string;
}

export interface WikiBacklink {
  id: string;
  slug: string;
  title: string;
}

export function fetchWikiPages(opts?: {
  visibility?: WikiVisibility;
  space?: string;
  q?: string;
}) {
  const qs = new URLSearchParams();
  if (opts?.visibility) qs.set("visibility", opts.visibility);
  if (opts?.space) qs.set("space", opts.space);
  if (opts?.q) qs.set("q", opts.q);
  const suffix = qs.toString() ? `?${qs}` : "";
  return api<{ pages: WikiPage[] }>(`/wiki/pages${suffix}`);
}

export function fetchWikiPage(slug: string) {
  return api<{ page: WikiPage; backlinks: WikiBacklink[] }>(`/wiki/pages/${slug}`);
}

export function createWikiPage(body: {
  title: string;
  bodyMarkdown?: string;
  space?: string | null;
  visibility?: WikiVisibility;
  slug?: string;
}) {
  return createDto<WikiPage>("WikiPage", {
    title: body.title,
    body_markdown: body.bodyMarkdown,
    space: body.space,
    visibility: body.visibility,
    slug: body.slug,
  }).then((page) => ({ page }));
}

export function updateWikiPage(
  id: string,
  body: {
    title?: string;
    bodyMarkdown?: string;
    space?: string | null;
    visibility?: WikiVisibility;
  }
) {
  return updateDto<WikiPage>("WikiPage", id, {
    title: body.title,
    body_markdown: body.bodyMarkdown,
    space: body.space,
    visibility: body.visibility,
  }).then((page) => ({ page }));
}

export function deleteWikiPage(id: string) {
  return deleteDto("WikiPage", id);
}

export interface WikiPageProposal {
  id: string;
  tenant_id: string;
  action: "create" | "update";
  space: string | null;
  slug: string | null;
  title: string;
  body_markdown: string;
  target_page_id: string | null;
  status: "pending" | "approved" | "rejected";
  reason: string | null;
  source: string;
  created_at: string;
  updated_at: string;
}

export function fetchWikiProposals(status: "pending" | "all" = "pending") {
  return api<{ proposals: WikiPageProposal[] }>(
    `/wiki/proposals?status=${status}`
  );
}

export function approveWikiProposal(id: string) {
  return actionDto<{ ok: boolean; pageId?: string }>(
    "WikiProposal",
    "approve",
    {},
    id,
    true
  );
}

export function rejectWikiProposal(id: string) {
  return actionDto<{ ok: boolean }>("WikiProposal", "reject", {}, id, true);
}

export interface Notebook {
  id: string;
  tenant_id: string;
  user_id: string;
  title: string;
  chat_session_id: string | null;
  created_at: string;
  updated_at: string;
}

export type NotebookSourceKind =
  | "wiki_page"
  | "vault_secret"
  | "record"
  | "plugin";

export interface NotebookSource {
  id: string;
  notebook_id: string;
  source_kind: NotebookSourceKind;
  source_id: string;
  label: string | null;
  created_at: string;
}

export interface NotebookNote {
  id: string;
  notebook_id: string;
  title: string;
  body_markdown: string;
  created_at: string;
  updated_at: string;
}

export interface NotebookGrantables {
  wikiPages: Array<{
    id: string;
    title: string;
    slug: string;
    space: string | null;
    visibility: string;
  }>;
  vaultItems: Array<{
    id: string;
    name: string;
    ownerKind: string;
  }>;
}

export function fetchNotebooks() {
  return api<{ notebooks: Notebook[] }>("/notebooks");
}

export function createNotebook(title: string) {
  return api<{ notebook: Notebook }>("/notebooks", {
    method: "POST",
    body: JSON.stringify({ title }),
  });
}

export function fetchNotebook(id: string) {
  return api<{
    notebook: Notebook;
    sources: NotebookSource[];
    notes: NotebookNote[];
  }>(`/notebooks/${id}`);
}

export function deleteNotebook(id: string) {
  return api<void>(`/notebooks/${id}`, { method: "DELETE" });
}

export function fetchNotebookGrantables() {
  return api<NotebookGrantables>("/notebooks/grantables");
}

export function addNotebookSource(
  notebookId: string,
  body: {
    sourceKind: NotebookSourceKind;
    sourceId: string;
    label?: string;
  }
) {
  return api<{ source: NotebookSource }>(`/notebooks/${notebookId}/sources`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function removeNotebookSource(notebookId: string, sourceRowId: string) {
  return api<void>(`/notebooks/${notebookId}/sources/${sourceRowId}`, {
    method: "DELETE",
  });
}

export function createNotebookNote(
  notebookId: string,
  body: { title: string; bodyMarkdown?: string }
) {
  return api<{ note: NotebookNote }>(`/notebooks/${notebookId}/notes`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}
