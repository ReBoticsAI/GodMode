import { describe, expect, it, vi } from "vitest";
import { DEFAULT_INFERENCE_ROSTER } from "../roster.js";

vi.mock("../../godmode-inference-supply.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../godmode-inference-supply.js")>();
  return {
    ...actual,
    resolveGodModeInferenceSupplyKey: (provider: string) =>
      provider === "groq" ? "platform-groq-key" : null,
  };
});

vi.mock("../../user-inference-supply.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../user-inference-supply.js")>();
  return {
    ...actual,
    resolveUserVaultSupplyKey: (provider: string, userId?: string | null) => {
      if (!userId) return null;
      return provider === "openrouter" ? "user-or-key" : null;
    },
  };
});

describe("inference roster planes", () => {
  it("platform plane uses Admin/env keys only (never user Vault)", async () => {
    const { listAvailableRosterEntries } = await import("../roster.js");
    const available = listAvailableRosterEntries(DEFAULT_INFERENCE_ROSTER, {
      userId: "user-1",
      plane: "platform",
    });
    expect(available.every((e) => e.provider === "groq" || e.provider === "local")).toBe(
      true
    );
    expect(available.some((e) => e.provider === "openrouter")).toBe(false);
  });

  it("user plane uses Vault keys only (never Admin/env)", async () => {
    const { listAvailableRosterEntries } = await import("../roster.js");
    const available = listAvailableRosterEntries(DEFAULT_INFERENCE_ROSTER, {
      userId: "user-1",
      plane: "user",
    });
    expect(
      available.every((e) => e.provider === "openrouter" || e.provider === "local")
    ).toBe(true);
    expect(available.some((e) => e.provider === "groq")).toBe(false);
  });

  it("availableFree keeps only zero-cost keyed platform rows", async () => {
    const { listAvailableFreeRosterEntries } = await import("../roster.js");
    const paid = {
      ...DEFAULT_INFERENCE_ROSTER.find((e) => e.provider === "groq")!,
      id: "groq-paid-test",
      costPer1kIn: 0.1,
      costPer1kOut: 0.2,
    };
    const free = listAvailableFreeRosterEntries(
      [...DEFAULT_INFERENCE_ROSTER, paid],
      { plane: "platform" }
    );
    expect(free.every((e) => e.costPer1kIn === 0 && e.costPer1kOut === 0)).toBe(
      true
    );
    expect(free.some((e) => e.id === "groq-paid-test")).toBe(false);
    expect(free.some((e) => e.provider === "groq")).toBe(true);
  });
});
