import { beforeEach, describe, expect, it, vi } from "vitest";

const { catalogRows } = vi.hoisted(() => ({
  catalogRows: [
    {
      providerId: "groq",
      providerLabel: "Groq",
      modelId: "llama-3.1-8b-instant",
      label: "Llama 3.1 8B Instant",
      free: true as const,
      toolCall: true,
      reasoning: false,
      context: 128_000,
      costInputPerMillion: 0,
      costOutputPerMillion: 0,
      rpmLimit: 30,
      tpmLimit: 8000,
      capabilities: ["tools"] as string[],
    },
    {
      providerId: "deepseek",
      providerLabel: "DeepSeek",
      modelId: "deepseek-chat",
      label: "DeepSeek Chat",
      free: false as const,
      toolCall: true,
      reasoning: false,
      context: 64_000,
      costInputPerMillion: 140,
      costOutputPerMillion: 280,
      rpmLimit: null,
      tpmLimit: null,
      capabilities: ["tools"] as string[],
    },
  ],
}));

vi.mock("../../free-inference-providers/model-catalog-store.js", () => ({
  listCatalogModelRows: () => catalogRows,
}));

vi.mock("../../free-inference-providers/registry.js", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../free-inference-providers/registry.js")
    >();
  return {
    ...actual,
    getFreeProvider: (id: string) => {
      if (id === "groq" || id === "deepseek") {
        return {
          id,
          retired: false,
          auth: "api_key" as const,
          label: id,
        };
      }
      return actual.getFreeProvider(id);
    },
  };
});

vi.mock("../../godmode-inference-supply.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../godmode-inference-supply.js")>();
  return {
    ...actual,
    resolveGodModeInferenceSupplyKey: (id: string) =>
      id === "groq" ? "k" : null,
  };
});

const rosterState = vi.hoisted(() => {
  let stored: import("../types.js").RosterEntry[] | null = null;
  return {
    get: () => stored,
    set: (entries: import("../types.js").RosterEntry[]) => {
      stored = entries;
    },
    reset: () => {
      stored = null;
    },
  };
});

vi.mock("../roster.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../roster.js")>();
  return {
    ...actual,
    getInferenceRoster: () => {
      const s = rosterState.get();
      if (s) return s;
      return actual.DEFAULT_INFERENCE_ROSTER.map((e) => ({
        ...e,
        tags: e.tags ? [...e.tags] : undefined,
      }));
    },
    setInferenceRoster: (entries: import("../types.js").RosterEntry[]) => {
      rosterState.set(entries);
      return entries;
    },
  };
});

vi.mock("../system-one.js", () => ({
  invalidateRosterBlurbCache: vi.fn(),
  scoreSystemOneDecisions: vi.fn(),
  resetSystemOneCachesForTests: vi.fn(),
}));

describe("roster-from-catalog", () => {
  beforeEach(() => {
    rosterState.reset();
  });

  it("distills a short blurb from catalog facts", async () => {
    const { distillRosterBlurb } = await import("../roster-from-catalog.js");
    const blurb = distillRosterBlurb(catalogRows[0]!);
    expect(blurb).toContain("Groq");
    expect(blurb).toContain("Free");
    expect(blurb).toContain("8000 TPM");
    expect(blurb.length).toBeLessThan(400);
  });

  it("proposes free connected rows only by default", async () => {
    const { proposeRosterFromCatalog } = await import(
      "../roster-from-catalog.js"
    );
    const proposed = proposeRosterFromCatalog();
    expect(proposed.every((e) => e.provider === "groq")).toBe(true);
    expect(proposed.every((e) => e.id.startsWith("cat-"))).toBe(true);
    expect(proposed.some((e) => e.blurb?.includes("Free"))).toBe(true);
  });

  it("merges cat-* without wiping hand roster ids", async () => {
    const { applyRosterFromCatalog } = await import(
      "../roster-from-catalog.js"
    );
    const { getInferenceRoster } = await import("../roster.js");
    const beforeIds = new Set(getInferenceRoster().map((e) => e.id));
    const sync = applyRosterFromCatalog({ dryRun: false });
    expect(sync.added).toBeGreaterThan(0);
    const after = getInferenceRoster();
    for (const id of beforeIds) {
      expect(after.some((e) => e.id === id)).toBe(true);
    }
    expect(after.some((e) => e.id.startsWith("cat-groq-"))).toBe(true);
  });
});
