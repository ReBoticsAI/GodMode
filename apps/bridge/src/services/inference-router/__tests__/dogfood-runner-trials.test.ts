import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "../../../config.js";

const state = vi.hoisted(() => ({
  prepare: vi.fn(),
  run: vi.fn(),
  workspacesByChat: new Map<string, string>(),
  chatCounter: 0,
}));

vi.mock("../../ai-chat-turn.js", () => ({
  getAiChatTurnHandlers: () => ({ prepare: state.prepare, run: state.run }),
}));

vi.mock("../bench-candidates.js", () => ({
  listSelectedFreeBenchCandidates: () => [
    { id: "seat-a", provider: "local", model: "gemma" },
  ],
}));

vi.mock("../roster.js", () => ({
  getInferenceRoster: () => [],
  listAvailableRosterEntries: () => [
    { id: "seat-a", provider: "local", model: "gemma" },
  ],
}));

vi.mock("../bench-events.js", () => ({
  appendBenchEvent: vi.fn(),
}));

vi.mock("../bench-scores.js", () => ({
  recordBenchSkillScore: (input: Record<string, unknown>) => ({
    rosterId: input.rosterId,
    provider: input.provider,
    model: input.model,
    skillId: input.skillId,
    score: input.score,
    ok: input.ok,
    measuredAt: new Date().toISOString(),
    chatId: input.chatId,
    latencyMs: input.latencyMs,
    gates: input.gates,
    error: input.error,
    evidence: input.evidence,
    mode: input.mode,
    trialId: input.trialId,
    workspacePath: input.workspacePath,
    evidencePath: input.evidencePath,
  }),
}));

import { pluginPromptForCase, runDogfoodSuite } from "../dogfood-runner.js";

const FIXED_SOURCE = `export function retryDelayMs(attempt, baseMs = 100, maxMs = 1000) {
  if (!Number.isInteger(attempt) || attempt < 1) {
    throw new Error("attempt must be a positive integer");
  }
  const raw = baseMs * 2 ** (attempt - 1);
  return Math.max(0, Math.min(maxMs, raw));
}
`;

describe("dogfood runner repeated artifact trials", () => {
  let originalRepoRoot: string;
  let scratch: string;

  beforeEach(() => {
    originalRepoRoot = config.repoRoot;
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), "godmode-bench-trials-"));
    config.repoRoot = scratch;
    state.workspacesByChat.clear();
    state.chatCounter = 0;
    state.prepare.mockReset();
    state.run.mockReset();

    state.prepare.mockImplementation(
      async (
        _auth: unknown,
        body: { benchWorkspaceRoot?: string; benchRunId?: string }
      ) => {
        const chatId = `chat-${++state.chatCounter}`;
        state.workspacesByChat.set(chatId, String(body.benchWorkspaceRoot));
        return {
          ok: true,
          status: 200,
          body: {},
          prepared: { activeChatId: chatId, benchRunId: body.benchRunId },
        };
      }
    );
    state.run.mockImplementation(
      async (
        prepared: { activeChatId: string },
        transport: { send: (event: string, data: unknown) => void }
      ) => {
        const root = state.workspacesByChat.get(prepared.activeChatId);
        if (!root) throw new Error("missing bench workspace");
        fs.writeFileSync(path.join(root, "src/retry.mjs"), FIXED_SOURCE, "utf8");
        transport.send("tool_call", {
          name: "run_command",
          arguments: JSON.stringify({ command: "npm test" }),
        });
      }
    );
  });

  afterEach(() => {
    config.repoRoot = originalRepoRoot;
    fs.rmSync(scratch, { recursive: true, force: true });
  });

  it("rewrites held-out plugin case names, ObjectType, and table", () => {
    const base =
      'Create "bench-ledger" named "Bench Ledger" with BenchLedgerItem in bench_ledger_items.';
    const heldout = pluginPromptForCase(base, "bench-audit");
    expect(heldout).toContain('"bench-audit"');
    expect(heldout).toContain('"Bench Audit"');
    expect(heldout).toContain("BenchAuditItem");
    expect(heldout).toContain("bench_audit_items");
    expect(heldout).not.toContain("BenchLedgerItem");
    expect(heldout).not.toContain("bench_ledger_items");
  });

  it("runs isolated workspaces per trial and reports pass rate", async () => {
    const db = {
      prepare: () => ({ all: () => [] }),
    } as never;

    const result = await runDogfoodSuite({
      suiteId: "dogfood-source-edit",
      rosterIds: ["seat-a"],
      freeOnly: false,
      trials: 3,
      benchRunId: "suite-trials",
      auth: {
        user: { id: "admin-1", isAdmin: true },
        tenantId: "tenant-1",
        tenantRole: "owner",
        tenantDb: db,
      },
    });

    expect(state.prepare).toHaveBeenCalledTimes(3);
    expect(new Set(state.workspacesByChat.values()).size).toBe(3);
    expect(result.benchRunId).toBe("suite-trials");
    expect(result.trials).toBe(3);
    expect(result.trialSummary).toEqual({
      total: 3,
      passed: 3,
      passRate: 1,
    });
    expect(result.records[0]?.trialId).toBe("suite-trials-seat-a-1");
    expect(result.records[0]?.workspacePath).toMatch(
      /^artifacts\/agent-bench\/run-[^/]+\/suite-[^/]+\/trial-[^/]+\/workspace$/
    );
    expect(result.records[2]?.trialId).toBe("suite-trials-seat-a-3");
  });
});
