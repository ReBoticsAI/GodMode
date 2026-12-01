export type AgentBackendKind =
  | "local"
  | "provider"
  | "cli"
  | "acp"
  | "remote"
  | "cursor"
  | "cursor_cloud";

export interface AgentSamplingConfig {
  temperature: number;
  topP: number;
  topK: number;
  minP: number;
  repeatPenalty: number;
  presencePenalty: number;
  frequencyPenalty: number;
  maxTokens: number;
  seed: number;
}

export interface AgentThinkingConfig {
  enableThinking: boolean;
  thinkingEfficiency: "normal" | "low";
  nativeTools: boolean;
}

export interface AgentProviderConfig {
  provider?: "openai" | "anthropic" | "openai_compatible";
  apiKeyRef?: string;
  baseUrl?: string;
  model?: string;
  /** openai_compatible transport (openrouter, groq, zai, godmode_auto, …). */
  transport?: string;
  /** GodMode Inference · Auto (platform onboarding supply). */
  godmodeAuto?: boolean;
  /** Temporary visitor turn: onboarding and public reads only. */
  visitorReadOnly?: boolean;
  /** User Inference · Auto (caller's Vault keys only). */
  userAuto?: boolean;
  /** True when this turn's upstream key is from the user Vault (no grant). */
  userVaultSupply?: boolean;
  godmodeAutoBand?: string;
  godmodeAutoRosterId?: string;
  openrouter?: boolean;
  groq?: boolean;
  google_ai?: boolean;
}

export interface AgentCliConfig {
  command?: string;
  args?: string[];
  cwd?: string;
  timeoutMs?: number;
  /** Catalog id from cli-harness-catalog (opencode, codex, antigravity_cli, …). */
  cliHarnessId?: string;
  /** Model id for harnesses that accept {{model}} (e.g. OpenCode big-pickle). */
  model?: string;
}

export interface AgentAcpConfig {
  command?: string;
  args?: string[];
  cwd?: string;
  timeoutMs?: number;
  cliHarnessId?: string;
}

/**
 * Config for the `cursor` backend, which shells out to the Cursor CLI
 * (`cursor-agent -p`). Unlike `local`/`provider`, this delegates the whole
 * turn to a real Cursor coding agent that can read, write, and run commands.
 */
export interface AgentCursorConfig {
  /** Override the resolved `cursor-agent` command/path. */
  command?: string;
  /** Extra raw args appended after the managed flags. */
  args?: string[];
  /** Model id (default "auto" — the account is metered per-model). */
  model?: string;
  /** Workspace directory cursor-agent runs against (defaults to bridge cwd). */
  workspace?: string;
  /** Run inside an isolated git worktree (name optional). Defaults on for safety. */
  worktree?: boolean | string;
  /** Branch/ref to base a new worktree on. */
  worktreeBase?: string;
  /** Explicit sandbox mode. */
  sandbox?: "enabled" | "disabled";
  /** Allow commands without prompting (headless). Use with care. */
  force?: boolean;
  /** plan = read-only planning, ask = read-only Q&A, omit for full agent mode. */
  mode?: "plan" | "ask";
  /** Hard timeout in ms (default 10 minutes). */
  timeoutMs?: number;
}

/** Cursor subscription via @cursor/sdk — hosted models + GodMode custom tools. */
export interface AgentCursorCloudConfig {
  /** Model id from Cursor.models.list() — e.g. auto, composer-2.5 */
  model?: string;
  /**
   * Optional SDK model params (e.g. `{ fast: true }` → `{ id: "fast", value: "true" }`).
   * Passed to `Agent.create({ model: { id, params } })`. Changing these recreates the cached agent.
   */
  modelParams?: Record<string, unknown>;
  workspace?: string;
  /**
   * Pass workspace MCP (tenant settings, else `.godmode/mcp.json`, else
   * `.cursor/mcp.json`) as inline SDK `mcpServers` (cursor_cloud) or as
   * Bridge MCP host tools (local/provider/cli/…).
   * Default: on for non-SaaS, off on SaaS. Project MCP may still load ambiently via
   * `local.settingSources: ["project"]` when `.cursor/` exists (SDK only).
   */
  mcpFromWorkspace?: boolean;
  /**
   * Server names from coding-root MCP config to skip when passing
   * inline SDK `mcpServers` or Bridge host tools. Ignored when `mcpFromWorkspace` is false.
   */
  mcpDisabledServers?: string[];
}

export interface AiAgentRecord {
  id: string;
  name: string;
  description: string | null;
  icon: string | null;
  backend: AgentBackendKind;
  enabled: number;
  is_template: number;
  system_prompt: string;
  sampling_json: string;
  thinking_json: string;
  tool_allow_json: string;
  auto_approve_json: string;
  model_path: string | null;
  adapter_ids_json: string | null;
  config_json: string;
  parent_id: string | null;
  team: string | null;
  created_at: string;
  updated_at: string;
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
  sampling: AgentSamplingConfig;
  thinking: AgentThinkingConfig;
  toolAllow: string[] | null;
  autoApprove: string[];
  modelPath: string | null;
  adapterIds: string[];
  config: AgentProviderConfig &
    AgentCliConfig &
    AgentAcpConfig &
    AgentCursorConfig &
    AgentCursorCloudConfig &
    Record<string, unknown>;
  parentId: string | null;
  team: string | null;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_SAMPLING: AgentSamplingConfig = {
  temperature: 1.0,
  topP: 0.95,
  topK: 64,
  minP: 0.05,
  repeatPenalty: 1.1,
  presencePenalty: 0,
  frequencyPenalty: 0,
  maxTokens: 2048,
  seed: -1,
};

export const DEFAULT_THINKING: AgentThinkingConfig = {
  enableThinking: false,
  thinkingEfficiency: "normal",
  nativeTools: true,
};
