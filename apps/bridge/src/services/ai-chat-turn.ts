/**
 * Shared AI chat turn prepare/run contract for HTTP SSE and `/ws/chat`.
 * Handlers are registered from createAiRouter so both transports share one core.
 */
import type { AppDatabase } from "../db.js";
import type { OperationContext } from "../kernel/adapter-registry.js";
import type { CoreSharedChatSession, ShareGrantRole } from "../core-db.js";
import type { AiAgent } from "./agents/types.js";
import type { CodeAutonomyLevel } from "./agents/agents-db.js";
import type { IntelligenceChatMode } from "./chat-mode.js";
import type { HistoryTurn } from "./chat-history.js";
import type { PlatformContext } from "../types/platform-context.js";

export type AiChatStreamSend = (event: string, data: unknown) => void;

export type AiChatTurnTransport = {
  send: AiChatStreamSend;
  sendPing?: () => void;
  abortSignal: AbortSignal;
  /** true when the client transport is gone (for abort/cancel messaging) */
  isClosed: () => boolean;
};

export type AiChatTurnBody = {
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
  /**
   * Passenger: Agent drives the GodMode shell while the User watches.
   * Never call this takeover.
   */
  passengerMode?: boolean;
  /** Welcome-guide interest. Not stored on the user message. */
  interestId?: string;
  /** Next-step button id. Not stored on the user message. */
  pathId?: string;
  /** Desktop OS hint for the local download offer: windows, macos, or linux. */
  clientOs?: string;
  /** Continue an interrupted turn without inserting another user ChatMessage. */
  resumeInterrupted?: boolean;
  /**
   * Dogfood: pin this Auto roster row for the turn without mutating the
   * workspace Intelligence model picker. Skips Auto re-route.
   * Platform plane requires Admin. User plane requires the caller's Vault key.
   */
  forceRosterId?: string;
  /** Optional toolSet pack when forceRosterId is set (dogfood suites). */
  forceToolSet?: string;
  /** GodMode Inference (platform) vs User Inference (Vault) dogfood plane. */
  forceInferencePlane?: "platform" | "user";
  /**
   * Dogfood Compare Auto: force the Auto router path for this turn
   * (no forceRosterId). Uses forceInferencePlane for supply.
   */
  forceAutoRoute?: boolean;
  /** Optional harness profile id / model hint for experiment=harness. */
  forceHarnessProfileId?: string;
  /** Optional system prompt delta for experiment=scaffold. */
  forceSystemDelta?: string;
  /** Correlation id for bench logs (optional). */
  benchRunId?: string;
  /** Directory Notebook id for grant-scoped chat. */
  notebookId?: string;
};

export type AiChatAuthContext = {
  user: { id: string; isAdmin: boolean; temporary?: boolean };
  tenantId: string;
  tenantRole: string;
  tenantDb: AppDatabase;
};

export type AiChatAgentScope = {
  db: AppDatabase;
  tenantId: string;
  owned: boolean;
  role: ShareGrantRole;
};

export type AiChatWorkScope = {
  db: AppDatabase;
  tenantId: string;
  session: CoreSharedChatSession | null;
};

export type PreparedAiChatTurn = {
  auth: AiChatAuthContext;
  chatMode: IntelligenceChatMode;
  sessionAutonomy: CodeAutonomyLevel;
  passengerMode: boolean;
  resolvedAgentId: string;
  agent: AiAgent;
  scope: AiChatAgentScope;
  engineDb: AppDatabase;
  work: AiChatWorkScope;
  workDb: AppDatabase;
  contributeDb: AppDatabase | undefined;
  /** Tenant ids pinned for this turn; run must unpin in finally (#738). */
  pinnedTenantIds: string[];
  /** When set, toolCtx.contributeDb live-resolves this owner tenant. */
  contributeTenantId?: string;
  activeChatId: string;
  userMsgId: string;
  chatKernelContext: OperationContext;
  images: string[];
  history: HistoryTurn[];
  platformContext?: PlatformContext;
  message: string;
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

export type PrepareAiChatTurnResult =
  | { ok: true; prepared: PreparedAiChatTurn }
  | { ok: false; status: number; body: Record<string, unknown> };

export type AiChatTurnHandlers = {
  prepare: (
    auth: AiChatAuthContext,
    body: AiChatTurnBody
  ) => PrepareAiChatTurnResult | Promise<PrepareAiChatTurnResult>;
  run: (
    prepared: PreparedAiChatTurn,
    transport: AiChatTurnTransport
  ) => Promise<void>;
};

let handlers: AiChatTurnHandlers | null = null;

export function setAiChatTurnHandlers(h: AiChatTurnHandlers): void {
  handlers = h;
}

export function clearAiChatTurnHandlersForTests(): void {
  handlers = null;
}

export function getAiChatTurnHandlers(): AiChatTurnHandlers {
  if (!handlers) {
    throw new Error("AI chat turn handlers not registered yet");
  }
  return handlers;
}

export function tryGetAiChatTurnHandlers(): AiChatTurnHandlers | null {
  return handlers;
}
