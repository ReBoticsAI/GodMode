import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RosterEntry } from "../types.js";

vi.mock("../../godmode-inference-supply.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../godmode-inference-supply.js")>();
  return {
    ...actual,
    resolveGodModeInferenceSupplyKey: () => "k",
    supplyBaseUrlForProvider: () => "http://example.test",
    supplySecretIdForProvider: () => "secret",
  };
});

vi.mock("../quota-ledger.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../quota-ledger.js")>();
  return {
    ...actual,
    isRosterEntryWithinQuota: () => true,
  };
});

const roster: RosterEntry[] = [
  {
    id: "a-chat",
    provider: "groq",
    model: "a",
    band: "chat",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: {},
    capabilities: [],
    capabilityScore: 0.5,
  },
  {
    id: "b-chat",
    provider: "groq",
    model: "b",
    band: "chat",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: {},
    capabilities: ["vision"],
    capabilityScore: 0.5,
  },
  {
    id: "c-tools",
    provider: "groq",
    model: "c",
    band: "tools",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: {},
    capabilities: ["tools"],
    capabilityScore: 0.9,
    tags: ["coding"],
  },
];

describe("selectRosterCandidate + Systems‑1 fit", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("ranks by rosterFit when scores differ", async () => {
    const { selectRosterCandidate, rankScore } = await import("../select.js");
    expect(
      rankScore(roster[1]!, "chat", { "a-chat": 0.1, "b-chat": 0.9 })
    ).toBeGreaterThan(
      rankScore(roster[0]!, "chat", { "a-chat": 0.1, "b-chat": 0.9 })
    );

    const picked = selectRosterCandidate({
      band: "chat",
      classify: {
        band: "chat",
        reason: "test",
        source: "heuristic",
        complexityScore: 0.4,
      },
      roster,
      rosterFitScores: { "a-chat": 0.1, "b-chat": 0.95 },
      decisionSource: "embeddings",
    });
    expect(picked?.rosterId).toBe("b-chat");
    expect(picked?.source).toBe("embeddings");
  });

  it("hard-fact vision forces vision-capable rows", async () => {
    const { selectRosterCandidate } = await import("../select.js");
    const picked = selectRosterCandidate({
      band: "chat",
      classify: {
        band: "chat",
        reason: "test",
        source: "heuristic",
      },
      hasImages: true,
      roster,
      rosterFitScores: { "a-chat": 0.99, "b-chat": 0.1 },
    });
    expect(picked?.rosterId).toBe("b-chat");
  });
});
