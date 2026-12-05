/**
 * OpenCode-parity prune + keep + summary preparation.
 */
import { describe, expect, it } from "vitest";
import type { AgentMessage } from "../ai-agent.js";
import {
  applyCompactionSummary,
  CLEARED_TOOL_RESULT,
  compactionBudget,
  DEFAULT_MODEL_CONTEXT_HINT,
  estimateMessagesTokens,
  fingerprintMessages,
  prepareCompactedHistory,
  pruneToolOutputs,
  splitKeepTail,
  workingContextTokens,
} from "../session-compaction.js";

function toolMsg(
  name: string,
  content: string,
  id = "1"
): AgentMessage {
  return { role: "tool", tool_call_id: id, name, content };
}

describe("workingContextTokens / compactionBudget", () => {
  it("caps 262k ctxSize so compaction can still fire", () => {
    expect(workingContextTokens({ ctxSize: 262_144 })).toBe(
      DEFAULT_MODEL_CONTEXT_HINT
    );
    const budget = compactionBudget({ ctxSize: 262_144 });
    expect(budget.workingCtx).toBe(DEFAULT_MODEL_CONTEXT_HINT);
    expect(budget.overflowAtTokens).toBeLessThan(40_000);
  });

  it("prefers modelContextHint when smaller than ctxSize", () => {
    expect(
      workingContextTokens({ ctxSize: 128_000, modelContextHint: 16_384 })
    ).toBe(16_384);
  });
});

describe("pruneToolOutputs", () => {
  it("protects recent tool outputs and clears older ones when reclaimable", () => {
    const big = "x".repeat(80_000); // ~20k tokens each
    const messages: AgentMessage[] = [
      { role: "user", content: "start" },
      toolMsg("read_file", big, "a"),
      toolMsg("read_file", big, "b"),
      toolMsg("read_file", big, "c"),
      { role: "user", content: "continue" },
    ];
    const result = pruneToolOutputs(messages);
    expect(result.prunedCount).toBeGreaterThan(0);
    expect(result.reclaimedTokens).toBeGreaterThanOrEqual(20_000);
    const tools = result.messages.filter((m) => m.role === "tool");
    expect(tools.some((m) => m.content === CLEARED_TOOL_RESULT)).toBe(true);
    expect(tools[tools.length - 1].content).not.toBe(CLEARED_TOOL_RESULT);
  });

  it("never prunes use_skill outputs", () => {
    const big = "y".repeat(100_000);
    const messages: AgentMessage[] = [
      toolMsg("use_skill", big, "s1"),
      toolMsg("read_file", big, "r1"),
      toolMsg("read_file", big, "r2"),
    ];
    const result = pruneToolOutputs(messages);
    const skill = result.messages.find((m) => m.name === "use_skill");
    expect(skill?.content).toBe(big);
  });

  it("no-ops when reclaimable volume is below minimum", () => {
    const messages: AgentMessage[] = [
      toolMsg("read_file", "small", "a"),
      toolMsg("read_file", "also small", "b"),
    ];
    const result = pruneToolOutputs(messages);
    expect(result.prunedCount).toBe(0);
  });
});

describe("splitKeepTail + prepareCompactedHistory", () => {
  it("keeps a recent tail under keepTokens", () => {
    const messages: AgentMessage[] = [];
    for (let i = 0; i < 20; i++) {
      messages.push({ role: "user", content: `u${i} ${"z".repeat(2000)}` });
      messages.push({
        role: "assistant",
        content: `a${i} ${"z".repeat(2000)}`,
      });
    }
    const { head, tail } = splitKeepTail(messages, 2_000);
    expect(tail.length).toBeGreaterThan(0);
    expect(head.length + tail.length).toBe(messages.length);
    expect(estimateMessagesTokens(tail)).toBeLessThanOrEqual(2_500);
  });

  it("does not summarize short history under overflow threshold", () => {
    const result = prepareCompactedHistory({
      messages: [
        { role: "user", content: "hi" },
        { role: "assistant", content: "hello" },
      ],
      ctxSize: 262_144,
    });
    expect(result.needsSummary).toBe(false);
    expect(result.summarized).toBe(false);
    expect(result.messages).toHaveLength(2);
  });

  it("requests summary when history exceeds working budget", () => {
    const messages: AgentMessage[] = [];
    for (let i = 0; i < 40; i++) {
      messages.push({
        role: "user",
        content: `turn ${i} ${"w".repeat(4000)}`,
      });
      messages.push({
        role: "assistant",
        content: `reply ${i} ${"w".repeat(4000)}`,
      });
    }
    const result = prepareCompactedHistory({
      messages,
      ctxSize: 262_144,
      modelContextHint: 16_384,
    });
    expect(result.needsSummary).toBe(true);
    expect(result.headForSummary.length).toBeGreaterThan(0);
    expect(result.tail.length).toBeGreaterThan(0);
  });

  it("reuses a matching compaction boundary without needing a new summary", () => {
    const messages: AgentMessage[] = [];
    for (let i = 0; i < 40; i++) {
      messages.push({
        role: "user",
        content: `turn ${i} ${"w".repeat(4000)}`,
      });
      messages.push({
        role: "assistant",
        content: `reply ${i} ${"w".repeat(4000)}`,
      });
    }
    const pending = prepareCompactedHistory({
      messages,
      ctxSize: 16_384,
      modelContextHint: 16_384,
    });
    expect(pending.needsSummary).toBe(true);
    const applied = applyCompactionSummary({
      summary: "## Goal\nShip compaction parity",
      head: pending.headForSummary,
      tail: pending.tail,
      prunedCount: 0,
    });
    expect(applied.summarized).toBe(true);
    expect(applied.messages[0].content).toContain("godmode_compaction_summary");

    const reused = prepareCompactedHistory({
      messages,
      ctxSize: 16_384,
      modelContextHint: 16_384,
      existingBoundary: applied.boundary,
    });
    expect(reused.needsSummary).toBe(false);
    expect(reused.summarized).toBe(true);
    expect(reused.boundary?.headFingerprint).toBe(
      fingerprintMessages(pending.headForSummary)
    );
  });
});
