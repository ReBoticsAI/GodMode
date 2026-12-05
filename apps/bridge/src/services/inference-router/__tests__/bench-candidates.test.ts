import { beforeEach, describe, expect, it, vi } from "vitest";

const meta = new Map<string, string>();
const catalogEntries: Array<{
  id: string;
  provider: string;
  model: string;
  band: string;
  costPer1kIn: number;
  costPer1kOut: number;
  capabilityScore: number;
  capabilities?: string[];
  tags?: string[];
  blurb?: string;
}> = [];

vi.mock("../../../core-db.js", () => ({
  getCloudDb: () => ({}),
  getPlatformMeta: (_db: unknown, key: string) => meta.get(key) ?? null,
  setPlatformMeta: (_db: unknown, key: string, value: string) => {
    meta.set(key, value);
  },
}));

vi.mock("../../godmode-inference-supply.js", () => ({
  resolveGodModeInferenceSupplyKey: (provider: string) =>
    provider === "groq" ||
    provider === "openrouter" ||
    provider === "cohere" ||
    provider === "nvidia_nim" ||
    provider === "opencode_console" ||
    provider === "local"
      ? "key"
      : null,
}));

vi.mock("../../user-inference-supply.js", () => ({
  resolveUserVaultSupplyKey: () => null,
}));

vi.mock("../roster-from-catalog.js", () => ({
  proposeRosterFromCatalog: () => catalogEntries,
}));

const rosterFreeSeats: Array<{
  id: string;
  provider: string;
  model: string;
  band: string;
  costPer1kIn: number;
  costPer1kOut: number;
  capabilityScore: number;
  capabilities?: string[];
}> = [];

vi.mock("../roster.js", () => ({
  getInferenceRoster: () => [],
  listAvailableFreeRosterEntries: () => rosterFreeSeats,
}));

vi.mock("../bench-events.js", () => ({
  listBenchEvents: () => [],
}));

describe("bench-candidates", () => {
  beforeEach(async () => {
    meta.clear();
    catalogEntries.length = 0;
    rosterFreeSeats.length = 0;
    const { resetModelQuarantineForTests } = await import(
      "../bench-model-quarantine.js"
    );
    resetModelQuarantineForTests();
    catalogEntries.push(
      {
        id: "cat-groq-llama-trivial",
        provider: "groq",
        model: "llama",
        band: "trivial",
        costPer1kIn: 0,
        costPer1kOut: 0,
        capabilityScore: 0.4,
        capabilities: [],
      },
      {
        id: "cat-groq-llama-tools",
        provider: "groq",
        model: "llama",
        band: "tools",
        costPer1kIn: 0,
        costPer1kOut: 0,
        capabilityScore: 0.7,
        capabilities: ["tools"],
      },
      {
        id: "cat-or-free-chat",
        provider: "openrouter",
        model: "free-chat",
        band: "chat",
        costPer1kIn: 0,
        costPer1kOut: 0,
        capabilityScore: 0.5,
        capabilities: [],
      },
      {
        id: "cat-nim-flux",
        provider: "nvidia_nim",
        model: "flux.1-dev",
        band: "chat",
        costPer1kIn: 0,
        costPer1kOut: 0,
        capabilityScore: 0.3,
        capabilities: [],
      },
      {
        id: "cat-cohere-embed",
        provider: "cohere",
        model: "embed-v4",
        band: "chat",
        costPer1kIn: 0,
        costPer1kOut: 0,
        capabilityScore: 0.2,
        capabilities: [],
      },
      {
        id: "cat-cohere-translate",
        provider: "cohere",
        model: "north-small-translate-1.0",
        band: "chat",
        costPer1kIn: 0,
        costPer1kOut: 0,
        capabilityScore: 0.2,
        capabilities: [],
      },
      {
        id: "cat-paid",
        provider: "deepseek",
        model: "paid",
        band: "chat",
        costPer1kIn: 0.1,
        costPer1kOut: 0.2,
        capabilityScore: 0.9,
        capabilities: ["tools"],
      }
    );
  });

  it("dedupes catalog models to one preferred band and drops unkeyed", async () => {
    const { listFreeCatalogBenchCandidates } = await import(
      "../bench-candidates.js"
    );
    const list = listFreeCatalogBenchCandidates({ plane: "platform" });
    expect(list.map((e) => e.id).sort()).toEqual([
      "cat-groq-llama-tools",
      "cat-or-free-chat",
    ]);
  });

  it("excludes flux/embed/translate from browser toolSet pool", async () => {
    const { listFreeCatalogBenchCandidates } = await import(
      "../bench-candidates.js"
    );
    const list = listFreeCatalogBenchCandidates({
      plane: "platform",
      toolSet: "browser",
    });
    expect(list.map((e) => e.model)).not.toContain("flux.1-dev");
    expect(list.map((e) => e.model)).not.toContain("embed-v4");
    expect(list.map((e) => e.model)).not.toContain(
      "north-small-translate-1.0"
    );
    expect(list.map((e) => e.id)).toEqual(["cat-groq-llama-tools"]);
  });

  it("prefers tools-band local roster seat over trivial for same model", async () => {
    rosterFreeSeats.push(
      {
        id: "local-gemma-trivial",
        provider: "local",
        model: "gemma-4",
        band: "trivial",
        costPer1kIn: 0,
        costPer1kOut: 0,
        capabilityScore: 0.72,
        capabilities: ["tools"],
      },
      {
        id: "local-gemma-tools",
        provider: "local",
        model: "gemma-4",
        band: "tools",
        costPer1kIn: 0,
        costPer1kOut: 0,
        capabilityScore: 0.86,
        capabilities: ["tools"],
      }
    );
    const { listFreeCatalogBenchCandidates } = await import(
      "../bench-candidates.js"
    );
    const list = listFreeCatalogBenchCandidates({
      plane: "platform",
      toolSet: "browser",
    });
    const local = list.filter((e) => e.provider === "local");
    expect(local).toHaveLength(1);
    expect(local[0]?.id).toBe("local-gemma-tools");
  });

  it("drops durable-quarantined models from the free pool", async () => {
    const { noteDurableProviderError } = await import(
      "../bench-model-quarantine.js"
    );
    noteDurableProviderError({
      provider: "groq",
      model: "llama",
      error: "HTTP 410 Gone EOL",
    });
    const { listFreeCatalogBenchCandidates } = await import(
      "../bench-candidates.js"
    );
    const list = listFreeCatalogBenchCandidates({
      plane: "platform",
      toolSet: "browser",
    });
    expect(list.map((e) => e.model)).not.toContain("llama");
  });

  it("ranks groq before high-score nvidia_nim and drops OpenCode free models", async () => {
    catalogEntries.push(
      {
        id: "cat-nim-tools",
        provider: "nvidia_nim",
        model: "nim-agent",
        band: "tools",
        costPer1kIn: 0,
        costPer1kOut: 0,
        capabilityScore: 0.99,
        capabilities: ["tools"],
      },
      {
        id: "cat-oc-tools",
        provider: "opencode_console",
        model: "oc-agent",
        band: "tools",
        costPer1kIn: 0,
        costPer1kOut: 0,
        capabilityScore: 0.95,
        capabilities: ["tools"],
      }
    );
    const { listFreeCatalogBenchCandidates } = await import(
      "../bench-candidates.js"
    );
    const list = listFreeCatalogBenchCandidates({
      plane: "platform",
      toolSet: "browser",
    });
    expect(list.map((e) => e.id).slice(0, 2)).toEqual([
      "cat-groq-llama-tools",
      "cat-nim-tools",
    ]);
    expect(list.map((e) => e.provider)).not.toContain("opencode_console");
  });

  it("toolSet none allows chat without requiring tools", async () => {
    const { listFreeCatalogBenchCandidates } = await import(
      "../bench-candidates.js"
    );
    const list = listFreeCatalogBenchCandidates({
      plane: "platform",
      toolSet: "none",
    });
    expect(list.map((e) => e.id).sort()).toEqual([
      "cat-groq-llama-tools",
      "cat-or-free-chat",
    ]);
  });

  it("selection of a non-fit id does not reintroduce it for a tool suite", async () => {
    const {
      listSelectedFreeBenchCandidates,
      saveBenchFreeSelection,
    } = await import("../bench-candidates.js");
    saveBenchFreeSelection(["cat-nim-flux", "cat-groq-llama-tools"], {
      plane: "platform",
    });
    const list = listSelectedFreeBenchCandidates({
      plane: "platform",
      toolSet: "browser",
    });
    expect(list.map((e) => e.id)).toEqual(["cat-groq-llama-tools"]);
  });

  it("selection subset filters the run pool", async () => {
    const {
      listSelectedFreeBenchCandidates,
      saveBenchFreeSelection,
    } = await import("../bench-candidates.js");
    saveBenchFreeSelection(["cat-or-free-chat"], { plane: "platform" });
    const list = listSelectedFreeBenchCandidates({
      plane: "platform",
      toolSet: "none",
    });
    expect(list.map((e) => e.id)).toEqual(["cat-or-free-chat"]);
  });
});
