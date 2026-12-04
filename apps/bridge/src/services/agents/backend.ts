import type { AgentMessage } from "../ai-agent.js";
import type { ToolExecContext } from "../ai-tool-executor.js";
import type { AiAgent } from "./types.js";

export interface AgentRunRequest {
  agent: AiAgent;
  messages: AgentMessage[];
  toolCtx: ToolExecContext;
  /**
   * Optional tool schemas advertised to the model. When omitted the backend
   * derives them from `toolCtx.db`. Callers pass this to keep tool definitions
   * sourced from the engine (agent owner) DB while execution writes go to the
   * actor's work DB (`toolCtx.db`).
   */
  toolSchemas?: Array<{
    type: "function";
    function: { name: string; description: string; parameters: Record<string, unknown> };
  }>;
  /**
   * Recompute advertised tools mid-run (e.g. after install_plugin merges
   * new plugin tools into toolAllow). Provider backends call this before the
   * next model iteration; Cursor Cloud relies on the next user turn + fingerprint.
   */
  refreshToolSchemas?: () => NonNullable<AgentRunRequest["toolSchemas"]>;
  /**
   * Systems‑1 mid-turn tool expand (request_tools + known-miss).
   * Mutates advertised tools for subsequent iterations; capped per turn.
   */
  expandAdvertisedTools?: (opts: {
    packs?: string[];
    names?: string[];
  }) => {
    added: string[];
    available: string[];
    remainingExpansions: number;
    tools: NonNullable<AgentRunRequest["toolSchemas"]>;
  };
  /** Ceiling of tool names the agent may ever advertise this turn (full catalog). */
  toolExpandCeilingNames?: string[] | null;
  /**
   * Force the first model step to call this tool, then fall back to auto.
   * Visitor guide turns use this so a weak free model opens the inferred page.
   */
  forceFirstTool?: string;
  /**
   * Optional tool executor. Backends that support it use this instead of the
   * normal registry executor (for example RSI reflection tools on cloud).
   */
  toolExecutor?: (
    name: string,
    args: Record<string, unknown>,
    toolCtx: ToolExecContext
  ) => Promise<unknown>;
  delegationDepth?: number;
  onToken?: (chunk: string) => void;
  onToolCall?: (
    name: string,
    args: Record<string, unknown>,
    toolCallId?: string
  ) => void;
  onToolResult?: (
    name: string,
    result: unknown,
    toolCallId?: string,
    isError?: boolean
  ) => void;
  onConfirmRequired?: (payload: {
    toolCallId: string;
    name: string;
    args: Record<string, unknown>;
  }) => Promise<boolean>;
  onReasoning?: (chunk: string) => void;
  onToolCallDelta?: (
    toolCallId: string,
    name: string,
    argsPartial: Record<string, unknown>
  ) => void;
  abortSignal?: AbortSignal;
  maxIterations?: number;
  /** Override llama tool mode (native | grammar | none) from harness profile. */
  toolMode?: "native" | "grammar" | "none";
  /** Optional sampling overlay from harness profile (temp / top_p / top_k). */
  samplingOverlay?: { temperature: number; topP: number; topK: number };
  /**
   * OpenAI-compatible extras for hosts like Z.AI GLM Flash
   * (`thinking`, `reasoning_effort`).
   */
  providerExtras?: {
    reasoningEffort?: "low" | "high" | "max";
    clearThinking?: boolean;
    thinkingEnabled?: boolean;
  };
  chatMode?: import("../chat-mode.js").IntelligenceChatMode;
  onTerminalOutput?: (
    toolCallId: string,
    chunk: { stream: "stdout" | "stderr"; text: string }
  ) => void;
  onTerminalMonitor?: (
    toolCallId: string,
    chunk: { sessionId: string; text: string }
  ) => void;
  onUsage?: (usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
    cached_tokens?: number;
    reasoning_tokens?: number;
  }) => void;
}

export interface AgentBackend {
  run(req: AgentRunRequest): Promise<string>;
}
