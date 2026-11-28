/**
 * OpenCode-parity session compaction: prune old tool outputs, keep a recent
 * token window beside an LLM summary when near the usable context limit.
 */
import { createHash } from "node:crypto";
import type { AgentMessage } from "./ai-agent.js";
import { compactAgentMessages } from "./chat-history.js";

export const KEEP_TOKENS = 15_000;
export const BUFFER_RATIO = 0.15;
export const BUFFER_TOKENS_FLOOR = 16_000;
/** Cap working context so a 262k llama ctxSize cannot disable compaction. */
export const DEFAULT_MODEL_CONTEXT_HINT = 32_768;
export const PRUNE_PROTECT_TOKENS = 40_000;
export const PRUNE_MINIMUM_TOKENS = 20_000;
export const PRUNE_PROTECTED_TOOLS = ["use_skill", "skill"] as const;
export const CLEARED_TOOL_RESULT = "[Old tool result content cleared]";

export type ChatCompactionBoundary = {
  summary: string;
  headFingerprint: string;
  compactedAt: string;
  keepTokens: number;
};

export function estimateTokensFromChars(chars: number): number {
  return Math.ceil(Math.max(0, chars) / 4);
}

export function messageChars(m: AgentMessage): number {
  let n = m.content?.length ?? 0;
  if (m.tool_calls?.length) {
    for (const tc of m.tool_calls) {
      n += tc.function.name.length + (tc.function.arguments?.length ?? 0);
    }
  }
  return n;
}

export function estimateMessagesTokens(messages: AgentMessage[]): number {
  return estimateTokensFromChars(
    messages.reduce((a, m) => a + messageChars(m), 0)
  );
}

export function workingContextTokens(opts: {
  ctxSize: number;
  modelContextHint?: number | null;
}): number {
  const hint =
    opts.modelContextHint != null && opts.modelContextHint > 0
      ? opts.modelContextHint
      : DEFAULT_MODEL_CONTEXT_HINT;
  return Math.max(2048, Math.min(Math.max(1, opts.ctxSize), hint));
}

export function compactionBudget(opts: {
  ctxSize: number;
  modelContextHint?: number | null;
  keepTokens?: number;
}): {
  workingCtx: number;
  bufferTokens: number;
  keepTokens: number;
  usableHistoryTokens: number;
  overflowAtTokens: number;
} {
  const workingCtx = workingContextTokens(opts);
  const bufferTokens = Math.max(
    BUFFER_TOKENS_FLOOR,
    Math.floor(workingCtx * BUFFER_RATIO)
  );
  const keepTokens = opts.keepTokens ?? KEEP_TOKENS;
  const usableHistoryTokens = Math.max(1024, workingCtx - bufferTokens);
  const overflowAtTokens = Math.max(
    keepTokens + 512,
    usableHistoryTokens - keepTokens
  );
  return {
    workingCtx,
    bufferTokens,
    keepTokens,
    usableHistoryTokens,
    overflowAtTokens,
  };
}

function isProtectedToolName(name: string | undefined): boolean {
  if (!name) return false;
  const lower = name.toLowerCase();
  return PRUNE_PROTECTED_TOOLS.some(
    (p) => lower === p || lower.endsWith(`_${p}`) || lower.includes(p)
  );
}

/**
 * OpenCode-style prune: keep newest ~40k tokens of tool outputs; clear older
 * ones in the model-view copy when reclaimable volume ≥ 20k tokens.
 */
export function pruneToolOutputs(
  messages: AgentMessage[]
): { messages: AgentMessage[]; prunedCount: number; reclaimedTokens: number } {
  const toolIndexes: number[] = [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m.role === "tool" && !isProtectedToolName(m.name)) {
      toolIndexes.push(i);
    }
  }
  if (toolIndexes.length === 0) {
    return { messages, prunedCount: 0, reclaimedTokens: 0 };
  }

  let protectLeft = PRUNE_PROTECT_TOKENS;
  const toPrune: number[] = [];
  let reclaimable = 0;
  for (let t = toolIndexes.length - 1; t >= 0; t--) {
    const idx = toolIndexes[t];
    const m = messages[idx];
    if (m.content === CLEARED_TOOL_RESULT) continue;
    const tokens = estimateTokensFromChars(m.content?.length ?? 0);
    if (protectLeft > 0) {
      protectLeft -= tokens;
      continue;
    }
    toPrune.push(idx);
    reclaimable += tokens;
  }

  if (reclaimable < PRUNE_MINIMUM_TOKENS || toPrune.length === 0) {
    return { messages, prunedCount: 0, reclaimedTokens: 0 };
  }

  const out = messages.map((m, i) =>
    toPrune.includes(i)
      ? { ...m, content: CLEARED_TOOL_RESULT }
      : m
  );
  return {
    messages: out,
    prunedCount: toPrune.length,
    reclaimedTokens: reclaimable,
  };
}

/** Split into older head + newest tail that fits keepTokens. */
export function splitKeepTail(
  messages: AgentMessage[],
  keepTokens: number = KEEP_TOKENS
): { head: AgentMessage[]; tail: AgentMessage[] } {
  if (messages.length === 0) return { head: [], tail: [] };
  let used = 0;
  let start = messages.length;
  for (let i = messages.length - 1; i >= 0; i--) {
    const t = estimateTokensFromChars(messageChars(messages[i]));
    if (used + t > keepTokens && start < messages.length) break;
    used += t;
    start = i;
  }
  // Prefer starting at a user turn when possible.
  while (start > 0 && start < messages.length && messages[start].role !== "user") {
    start--;
  }
  return {
    head: messages.slice(0, start),
    tail: messages.slice(start),
  };
}

export function fingerprintMessages(messages: AgentMessage[]): string {
  const h = createHash("sha256");
  for (const m of messages) {
    h.update(m.role);
    h.update("\0");
    h.update(m.content ?? "");
    h.update("\0");
    if (m.name) h.update(m.name);
    if (m.tool_calls?.length) {
      for (const tc of m.tool_calls) {
        h.update(tc.function.name);
        h.update(tc.function.arguments ?? "");
      }
    }
    h.update("\n");
  }
  return h.digest("hex").slice(0, 32);
}

export const COMPACTION_SUMMARY_SYSTEM = `You are a helpful AI assistant tasked with summarizing conversations.

When asked to summarize, provide a detailed but concise summary of the conversation.
Focus on information that would be helpful for continuing the conversation, including:
- What was done
- What is currently being worked on
- Which files are being modified
- What needs to be done next
- Key user requests, constraints, or preferences that should persist
- Important technical decisions and why they were made

Your summary should be comprehensive enough to provide context but concise enough to be quickly understood.

Do not respond to any questions in the conversation, only output the summary.`;

export function buildCompactionSummaryUserPrompt(
  serializedHead: string
): string {
  return `Provide a detailed prompt for continuing our conversation above.
Focus on information that would be helpful for continuing the conversation, including what we did,
what we are doing, which files we are working on, and what we are going to do next.
The summary that you construct will be used so that another agent can read it and continue the work.

When constructing the summary, try to stick to this template:
---
## Goal

[What goal(s) is the user trying to accomplish?]

## Instructions

- [What important instructions did the user give you that are relevant]
- [If there is a plan or spec, include information about it so next agent can continue using it]

## Discoveries

[What notable things were learned during this conversation that would be useful for the next agent
to know when continuing the work]

## Accomplished

[What work has been completed, what work is still in progress, and what work is left?]

## Relevant files / directories

[Construct a structured list of relevant files that have been read, edited, or created that pertain
to the task at hand. If all the files in a directory are relevant, include the path to the directory.]
---

Conversation to summarize:
${serializedHead}`;
}

const TOOL_OUTPUT_MAX_CHARS = 2_000;

export function serializeMessagesForCompaction(
  messages: AgentMessage[]
): string {
  const lines: string[] = [];
  for (const m of messages) {
    if (m.role === "user") {
      lines.push(`[User]: ${m.content ?? ""}`);
    } else if (m.role === "assistant") {
      if (m.content?.trim()) lines.push(`[Assistant]: ${m.content}`);
      if (m.tool_calls?.length) {
        for (const tc of m.tool_calls) {
          const args = (tc.function.arguments ?? "").slice(0, 500);
          lines.push(`[Assistant tool call]: ${tc.function.name}(${args})`);
        }
      }
    } else if (m.role === "tool") {
      const raw =
        m.content === CLEARED_TOOL_RESULT
          ? CLEARED_TOOL_RESULT
          : (m.content ?? "").slice(0, TOOL_OUTPUT_MAX_CHARS);
      lines.push(`[Tool result${m.name ? ` ${m.name}` : ""}]: ${raw}`);
    } else if (m.role === "system") {
      lines.push(`[System]: ${(m.content ?? "").slice(0, 500)}`);
    }
  }
  return lines.join("\n");
}

export function buildSummaryInjection(summary: string): AgentMessage {
  return {
    role: "user",
    content: `<godmode_compaction_summary>\n${summary.trim()}\n</godmode_compaction_summary>`,
  };
}

export function parseCompactionBoundary(
  raw: unknown
): ChatCompactionBoundary | null {
  if (raw == null || raw === "") return null;
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object") return null;
  const o = value as Record<string, unknown>;
  if (typeof o.summary !== "string" || !o.summary.trim()) return null;
  if (typeof o.headFingerprint !== "string" || !o.headFingerprint.trim()) {
    return null;
  }
  return {
    summary: o.summary.trim(),
    headFingerprint: o.headFingerprint.trim(),
    compactedAt:
      typeof o.compactedAt === "string"
        ? o.compactedAt
        : new Date().toISOString(),
    keepTokens:
      typeof o.keepTokens === "number" && o.keepTokens > 0
        ? o.keepTokens
        : KEEP_TOKENS,
  };
}

export type PrepareCompactedHistoryResult = {
  messages: AgentMessage[];
  scratchpad: string;
  droppedTurns: number;
  prunedCount: number;
  summarized: boolean;
  boundary: ChatCompactionBoundary | null;
  /** True when a new LLM summary is needed (caller should call summarize). */
  needsSummary: boolean;
  headForSummary: AgentMessage[];
  tail: AgentMessage[];
};

/**
 * Prune + decide whether to reuse a boundary, request a new summary, or
 * fall back to char-budget turn drop. Does not call the LLM itself.
 */
export function prepareCompactedHistory(opts: {
  messages: AgentMessage[];
  ctxSize: number;
  modelContextHint?: number | null;
  existingBoundary?: ChatCompactionBoundary | null;
}): PrepareCompactedHistoryResult {
  const pruned = pruneToolOutputs(opts.messages);
  const budget = compactionBudget({
    ctxSize: opts.ctxSize,
    modelContextHint: opts.modelContextHint,
  });
  const tokens = estimateMessagesTokens(pruned.messages);

  if (tokens <= budget.overflowAtTokens) {
    return {
      messages: pruned.messages,
      scratchpad: "",
      droppedTurns: 0,
      prunedCount: pruned.prunedCount,
      summarized: false,
      boundary: opts.existingBoundary ?? null,
      needsSummary: false,
      headForSummary: [],
      tail: pruned.messages,
    };
  }

  const { head, tail } = splitKeepTail(pruned.messages, budget.keepTokens);
  const headFp = fingerprintMessages(head);
  const existing = opts.existingBoundary;

  if (
    existing &&
    existing.headFingerprint === headFp &&
    existing.summary.trim()
  ) {
    return {
      messages: [buildSummaryInjection(existing.summary), ...tail],
      scratchpad: "",
      droppedTurns: head.length > 0 ? 1 : 0,
      prunedCount: pruned.prunedCount,
      summarized: true,
      boundary: existing,
      needsSummary: false,
      headForSummary: head,
      tail,
    };
  }

  if (head.length === 0) {
    // Nothing to summarize; fall back to char drop against usable window.
    const maxChars = budget.usableHistoryTokens * 4;
    const fallback = compactAgentMessages(pruned.messages, maxChars);
    return {
      messages: fallback.messages,
      scratchpad: fallback.scratchpad,
      droppedTurns: fallback.droppedTurns,
      prunedCount: pruned.prunedCount,
      summarized: false,
      boundary: null,
      needsSummary: false,
      headForSummary: [],
      tail: fallback.messages,
    };
  }

  return {
    messages: pruned.messages,
    scratchpad: "",
    droppedTurns: 0,
    prunedCount: pruned.prunedCount,
    summarized: false,
    boundary: null,
    needsSummary: true,
    headForSummary: head,
    tail,
  };
}

/** Apply a completed summary onto prepareCompactedHistory's pending state. */
export function applyCompactionSummary(opts: {
  summary: string;
  head: AgentMessage[];
  tail: AgentMessage[];
  prunedCount: number;
}): PrepareCompactedHistoryResult {
  const summary = opts.summary.trim();
  const boundary: ChatCompactionBoundary = {
    summary,
    headFingerprint: fingerprintMessages(opts.head),
    compactedAt: new Date().toISOString(),
    keepTokens: KEEP_TOKENS,
  };
  return {
    messages: [buildSummaryInjection(summary), ...opts.tail],
    scratchpad: "",
    droppedTurns: opts.head.length > 0 ? 1 : 0,
    prunedCount: opts.prunedCount,
    summarized: true,
    boundary,
    needsSummary: false,
    headForSummary: opts.head,
    tail: opts.tail,
  };
}

/**
 * When LLM summary fails, drop oldest turns against usable history chars.
 */
export function fallbackCharCompact(
  messages: AgentMessage[],
  opts: { ctxSize: number; modelContextHint?: number | null }
): PrepareCompactedHistoryResult {
  const pruned = pruneToolOutputs(messages);
  const budget = compactionBudget(opts);
  const fallback = compactAgentMessages(
    pruned.messages,
    budget.usableHistoryTokens * 4
  );
  return {
    messages: fallback.messages,
    scratchpad: fallback.scratchpad,
    droppedTurns: fallback.droppedTurns,
    prunedCount: pruned.prunedCount,
    summarized: false,
    boundary: null,
    needsSummary: false,
    headForSummary: [],
    tail: fallback.messages,
  };
}

/** Tool-free OpenAI-compatible completion used for compaction summaries. */
export async function runCompactionSummary(opts: {
  baseUrl: string;
  apiKey?: string | null;
  model: string;
  head: AgentMessage[];
  maxTokens?: number;
}): Promise<string | null> {
  const serialized = serializeMessagesForCompaction(opts.head);
  if (!serialized.trim()) return null;
  const base = opts.baseUrl.replace(/\/$/, "");
  const url = base.endsWith("/v1")
    ? `${base}/chat/completions`
    : `${base}/v1/chat/completions`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (opts.apiKey && opts.apiKey !== "local") {
    headers.Authorization = `Bearer ${opts.apiKey}`;
  }
  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: opts.model || "default",
        temperature: 0,
        max_tokens: opts.maxTokens ?? 2048,
        messages: [
          { role: "system", content: COMPACTION_SUMMARY_SYSTEM },
          {
            role: "user",
            content: buildCompactionSummaryUserPrompt(serialized),
          },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    return text || null;
  } catch (err) {
    console.warn("[compaction] summary call failed", err);
    return null;
  }
}
