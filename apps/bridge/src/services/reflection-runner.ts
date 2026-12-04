import type { EventEmitter } from "node:events";
import type { AppDatabase } from "../db.js";
import { runAgentChat } from "./ai-agent.js";
import { getBackend, resolveAgent } from "./agents/registry.js";
import type { AiAgent } from "./agents/types.js";
import {
  GODMODE_AUTO_MODEL_ID,
  GODMODE_AUTO_SECRET_ID,
  GODMODE_AUTO_TRANSPORT,
} from "./godmode-inference-supply.js";
import {
  USER_AUTO_MODEL_ID,
  USER_AUTO_SECRET_ID,
  USER_AUTO_TRANSPORT,
} from "./user-inference-supply.js";
import type { LlmManager } from "./llm-manager.js";
import {
  getReflectionConfig,
  patchReflectionConfig,
  type ReflectionTrigger,
} from "./reflection-config.js";
import {
  executeReflectionTool,
  getReflectionToolSchemas,
  REFLECTION_TOOL_NAMES,
} from "./reflection-tools.js";
import { isUserAgentId } from "./agents/user-agent-prompt.js";
import type { EmbeddingClient } from "./embeddings/embedding-client.js";
import type { ToolExecContext } from "./ai-tool-executor.js";
import { getTenantDb } from "../tenant-registry.js";
import { visitorGuideMissBrief } from "./visitor-guide-attempts.js";

export interface ReflectionRunDeps {
  db: AppDatabase;
  llm: LlmManager;
  tenantId?: string | null;
  bus?: EventEmitter;
  embedder?: EmbeddingClient | null;
  /** Override the stored reflection mode for this run (RSI autonomy). */
  mode?: "approval" | "auto";
  /** Run even when reflection is disabled for the agent. */
  force?: boolean;
  /** Allow Auto inference fallback when the local server is down (RSI). */
  cloudFallback?: boolean;
  /** Admin workspaces use GodMode Inference Auto; others use User Inference Auto. */
  isAdmin?: boolean;
  userId?: string | null;
  /** Explicit catalog model id for reflection. null keeps Auto/local behavior. */
  modelId?: string | null;
}

export interface ReflectionRunResult {
  ok: boolean;
  agentId: string;
  trigger: ReflectionTrigger;
  summary: string;
  error?: string;
}

function assembleReflectionBrief(db: AppDatabase, agentId: string, watermark: string): string {
  const chats = db
    .prepare(
      `SELECT id, title, updated_at FROM ai_chats
       WHERE updated_at > ? ORDER BY updated_at DESC LIMIT 15`
    )
    .all(watermark) as Array<{ id: string; title: string; updated_at: string }>;

  const cards = db
    .prepare(
      `SELECT c.id, c.title, c.column_id, c.updated_at FROM ai_project_cards c
       JOIN ai_projects p ON p.id = c.project_id
       WHERE p.agent_id = ? AND c.updated_at > ?
       ORDER BY c.updated_at DESC LIMIT 15`
    )
    .all(agentId, watermark) as Array<{
    id: string;
    title: string;
    column_id: string;
    updated_at: string;
  }>;

  const visitorMisses = visitorGuideMissBrief(db);
  const lines = [
    `Agent: ${agentId}`,
    `Activity since watermark: ${watermark}`,
    "",
    "Recent chats:",
    chats.length
      ? chats.map((c) => `- ${c.id}: ${c.title} (${c.updated_at})`).join("\n")
      : "(none)",
    "",
    "Recent project cards:",
    cards.length
      ? cards
          .map((c) => `- ${c.id}: ${c.title} [${c.column_id}] (${c.updated_at})`)
          .join("\n")
      : "(none)",
    ...(visitorMisses ? ["", visitorMisses] : []),
    "",
    "Use tools to read transcripts, inspect current knowledge, and propose CRUD changes.",
    "Be conservative: avoid duplicates, over-broad rules, and one-off memories.",
  ];
  return lines.join("\n");
}

function cloudProviderAgent(
  agent: AiAgent,
  isAdmin: boolean,
  pinned = false
): AiAgent {
  if (pinned) return agent;
  return {
    ...agent,
    backend: "provider",
    config: {
      ...agent.config,
      provider: "openai_compatible",
      ...(isAdmin
        ? {
            model: GODMODE_AUTO_MODEL_ID,
            transport: GODMODE_AUTO_TRANSPORT,
            apiKeyRef: GODMODE_AUTO_SECRET_ID,
            godmodeAuto: true,
            userAuto: false,
            userVaultSupply: false,
          }
        : {
            model: USER_AUTO_MODEL_ID,
            transport: USER_AUTO_TRANSPORT,
            apiKeyRef: USER_AUTO_SECRET_ID,
            godmodeAuto: false,
            userAuto: true,
            userVaultSupply: true,
          }),
      baseUrl: undefined,
    },
  };
}

async function runCloudReflection(opts: {
  db: AppDatabase;
  llm: LlmManager;
  agent: AiAgent;
  agentId: string;
  messages: Array<{ role: "system" | "user"; content: string }>;
  mode: "approval" | "auto";
  watermark: string;
  tenantId?: string | null;
  userId?: string | null;
  isAdmin?: boolean;
  pinned?: boolean;
}): Promise<string> {
  const agent = cloudProviderAgent(
    opts.agent,
    opts.isAdmin === true,
    opts.pinned === true
  );
  const liveDb = opts.tenantId ? getTenantDb(opts.tenantId) : opts.db;
  const toolCtx: ToolExecContext = {
    db: liveDb,
    llm: opts.llm,
    activeAgentId: opts.agentId,
    reflectionMode: opts.mode,
    reflectionWatermark: opts.watermark,
    tenantId: opts.tenantId ?? undefined,
    userId: opts.userId ?? undefined,
    isAdmin: opts.isAdmin,
    sessionAutonomy: "full",
  };
  return getBackend(agent, liveDb, opts.llm).run({
    agent,
    messages: opts.messages,
    toolCtx,
    toolSchemas: getReflectionToolSchemas(),
    toolExecutor: (name, args, ctx) =>
      executeReflectionTool(name, args, {
        ...ctx,
        db: opts.tenantId ? getTenantDb(opts.tenantId) : ctx.db,
        reflectionMode: opts.mode,
        reflectionWatermark: opts.watermark,
      }),
    maxIterations: 16,
    onConfirmRequired: async () => true,
    abortSignal: AbortSignal.timeout(120_000),
  });
}

export async function runReflection(
  deps: ReflectionRunDeps,
  agentId: string,
  trigger: ReflectionTrigger
): Promise<ReflectionRunResult> {
  const { db, llm, bus } = deps;
  const config = getReflectionConfig(db, agentId);
  if (!config.enabled && trigger !== "manual" && !deps.force) {
    return {
      ok: false,
      agentId,
      trigger,
      summary: "",
      error: "Reflection disabled for this agent",
    };
  }

  let agent = resolveAgent(db, agentId, {
    tenantId: deps.tenantId,
    action: "reflection",
  });
  const pinned = Boolean(deps.modelId?.trim());
  if (pinned) {
    const modelAgent = resolveAgent(db, "intelligence", {
      tenantId: deps.tenantId,
      action: "reflection",
    });
    agent = {
      ...agent,
      backend: modelAgent.backend,
      config: modelAgent.config,
      sampling: modelAgent.sampling,
      thinking: modelAgent.thinking,
    };
  }
  const pinnedProvider = pinned && agent.backend === "provider";
  const pinnedLocal = pinned && agent.backend !== "provider";

  if (!llm.isReady() && !deps.cloudFallback && !pinnedProvider) {
    return {
      ok: false,
      agentId,
      trigger,
      summary: "",
      error: pinnedLocal
        ? `Selected model ${deps.modelId} is not running`
        : "Main LLM server not running",
    };
  }

  const watermark = config.watermark ?? "1970-01-01 00:00:00";
  const brief = assembleReflectionBrief(db, agentId, watermark);
  const mode = deps.mode ?? config.mode;

  const systemExtra = isUserAgentId(agentId)
    ? [
        "You are running a REFLECTION pass for this user's persona agent.",
        "Review recent chats and extract durable facts about the user: preferences, goals, values, communication style, and personal context.",
        "Use propose_user_profile_update for profile fields and propose_user_memory for free-form personal context.",
        "Be conservative — only propose high-confidence facts.",
        mode === "approval"
          ? "All changes are staged for user approval."
          : "Changes apply immediately — still be conservative.",
      ].join("\n")
    : [
        "You are running a REFLECTION pass for this agent.",
        "Review recent activity and decide whether to create, update, or delete Rules, Memories, Skills, Artifacts, or Workflows.",
        "Skills must be PLAYBOOKS: named procedures with clear steps (\"when X, do Y\") — never chat transcripts or unstructured notes.",
        "Use the provided tools only. Do not invent ids — read knowledge first.",
        mode === "approval"
          ? "Changes are staged for user approval unless they are new pending drafts."
          : "Changes apply immediately — still be conservative.",
      ].join("\n");

  try {
    const messages = [
      {
        role: "system" as const,
        content: `${agent.systemPrompt}\n\n${systemExtra}`,
      },
      { role: "user" as const, content: brief },
    ];
    const useLocal = pinned ? !pinnedProvider : llm.isReady();
    const answer = useLocal
      ? await runAgentChat({
          baseUrl: llm.getServerBaseUrl(),
          messages,
          sampling: {
            temperature: 0.3,
            topP: agent.sampling.topP,
            topK: agent.sampling.topK,
            minP: agent.sampling.minP,
            repeatPenalty: agent.sampling.repeatPenalty,
            presencePenalty: agent.sampling.presencePenalty,
            frequencyPenalty: agent.sampling.frequencyPenalty,
            maxTokens: Math.max(agent.sampling.maxTokens, 2048),
            seed: agent.sampling.seed,
          },
          nativeTools: true,
          maxIterations: 16,
          tools: getReflectionToolSchemas(),
          toolExecutor: executeReflectionTool,
          requiresConfirmation: () => false,
          toolCtx: {
            db,
            llm,
            activeAgentId: agentId,
            reflectionMode: mode,
            reflectionWatermark: watermark,
            embedder: deps.embedder ?? undefined,
          },
        })
      : await runCloudReflection({
          db,
          llm,
          agent,
          agentId,
          messages,
          mode,
          watermark,
          tenantId: deps.tenantId,
          userId: deps.userId,
          isAdmin: deps.isAdmin,
          pinned: pinnedProvider,
        });

    const summary = answer.trim().slice(0, 2000) || "Reflection completed.";
    const now = new Date().toISOString().replace("T", " ").slice(0, 19);
    const liveDb = deps.tenantId ? getTenantDb(deps.tenantId) : db;
    patchReflectionConfig(liveDb, agentId, {
      lastRunAt: now,
      lastSummary: summary,
      watermark: now,
    });

    try {
      bus?.emit("ai_notification", {
        kind: "reflection_complete",
        agentId,
        trigger,
        message: summary.slice(0, 280),
        at: new Date().toISOString(),
      });
    } catch {
      /* optional */
    }

    return { ok: true, agentId, trigger, summary };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, agentId, trigger, summary: "", error: message };
  }
}

export { REFLECTION_TOOL_NAMES };
