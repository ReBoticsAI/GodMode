import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RosterEntry } from "../types.js";

const toolsRow: RosterEntry = {
  id: "groq-tools",
  provider: "groq",
  model: "llama-tools",
  band: "tools",
  costPer1kIn: 0,
  costPer1kOut: 0,
  caps: { rpm: 30 },
  capabilities: ["tools"],
  capabilityScore: 0.8,
  tags: ["coding"],
};

const chatRow: RosterEntry = {
  id: "groq-chat",
  provider: "groq",
  model: "llama-chat",
  band: "chat",
  costPer1kIn: 0,
  costPer1kOut: 0,
  caps: { rpm: 30 },
  capabilities: [],
  capabilityScore: 0.5,
  tags: ["chat"],
};

let available: RosterEntry[] = [toolsRow];

vi.mock("../../godmode-inference-supply.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../godmode-inference-supply.js")>();
  return {
    ...actual,
    resolveGodModeInferenceSupplyKey: (p: string) =>
      p === "groq" ? "k" : null,
    supplyBaseUrlForProvider: () => "http://example.test",
    supplySecretIdForProvider: () => "secret",
    GODMODE_INFERENCE_PROVIDERS: ["groq"],
  };
});

vi.mock("../quota-ledger.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../quota-ledger.js")>();
  return {
    ...actual,
    isRosterEntryWithinQuota: () => true,
    listQuotaSnapshots: () => [],
  };
});

vi.mock("../roster.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../roster.js")>();
  return {
    ...actual,
    listAvailableRosterEntries: () => available,
    getInferenceRoster: () => available,
    setInferenceRoster: (entries: RosterEntry[]) => {
      available = entries;
      return available;
    },
  };
});

vi.mock("../system-one.js", () => ({
  scoreSystemOneDecisions: vi.fn(async () => ({
    band: "tools",
    bandAxis: {
      choice: "tools",
      confidence: 0.9,
      scores: [{ key: "tools", score: 0.8 }],
    },
    enableThinking: false,
    thinkingAxis: null,
    toolPolicy: "full" as const,
    toolPolicyAxis: {
      choice: "full",
      confidence: 0.85,
      scores: [{ key: "full", score: 0.7 }],
    },
    toolSet: "browser" as const,
    toolSetAxis: {
      choice: "browser",
      confidence: 0.88,
      scores: [{ key: "browser", score: 0.8 }],
    },
    needCaps: ["tools"],
    rosterFitScores: {},
    rosterFitTop: [{ id: "groq-tools", score: 0.7 }],
    confidence: 0.9,
    source: "embeddings" as const,
    reasons: ["system1=band:tools"],
  })),
  resetSystemOneCachesForTests: vi.fn(),
  invalidateRosterBlurbCache: vi.fn(),
}));

vi.mock("../classifier.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../classifier.js")>();
  return {
    ...actual,
    classifyComplexity: async () => ({
      band: "chat" as const,
      reason: "friend score",
      source: "heuristic" as const,
      complexityScore: 0.4,
    }),
  };
});

describe("resolveAutoRoute Systems‑1 wire", () => {
  beforeEach(() => {
    available = [toolsRow];
    delete process.env.GODMODE_ROUTER_LLM_CLASSIFIER;
  });

  it("uses Systems‑1 band/knobs and logs systemOne axes", async () => {
    const { resolveAutoRoute, listRouteDecisions } = await import("../index.js");

    const route = await resolveAutoRoute({
      userMessage: "open the browser and fill the form",
      hasTools: true,
      plane: "platform",
    });
    expect(route).not.toBeNull();
    expect(route?.band).toBe("tools");
    expect(route?.toolPolicy).toBe("full");
    expect(route?.toolSet).toBe("browser");
    expect(route?.source).toBe("embeddings");

    const decisions = listRouteDecisions(5);
    const last = decisions[0];
    expect(last?.systemOne?.band?.choice).toBe("tools");
    expect(last?.systemOne?.toolSet?.choice).toBe("browser");
    expect(last?.systemOne?.rosterFitTop?.[0]?.id).toBe("groq-tools");
  });

  it("falls back when Systems‑1 returns heuristic source", async () => {
    available = [chatRow];
    const systemOne = await import("../system-one.js");
    vi.mocked(systemOne.scoreSystemOneDecisions).mockResolvedValueOnce({
      band: "chat",
      bandAxis: null,
      enableThinking: false,
      thinkingAxis: null,
      toolPolicy: "none",
      toolPolicyAxis: null,
      toolSet: "none",
      toolSetAxis: null,
      needCaps: [],
      rosterFitScores: {},
      rosterFitTop: [],
      confidence: 0,
      source: "heuristic",
      reasons: ["system1=unavailable; heuristics kept"],
    });

    const { resolveAutoRoute } = await import("../index.js");
    const route = await resolveAutoRoute({
      userMessage: "hello",
      plane: "platform",
    });
    expect(route).not.toBeNull();
    expect(route?.source).toBe("heuristic");
  });
});
