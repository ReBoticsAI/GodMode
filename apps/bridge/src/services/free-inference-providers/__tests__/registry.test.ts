import { describe, expect, it } from "vitest";
import {
  FREE_PROVIDER_REGISTRY,
  getFreeProvider,
  listActiveFreeProviders,
  listBagAdminProviders,
  listFreeModelsForProvider,
  listFreeSlotProviders,
  listPaidSlotProviders,
} from "../index.js";
import {
  shouldOfferGodModeInferenceAuto,
  userHasOwnVaultInferenceSupply,
  FREE_INFERENCE_SLOTS,
} from "../../user-inference-supply.js";

describe("free-inference-providers registry", () => {
  it("mirrors catalog ids without retiring Zen into active Auto surfaces", () => {
    expect(getFreeProvider("opencode_zen")?.retired).toBe(true);
    expect(listActiveFreeProviders().some((p) => p.id === "opencode_zen")).toBe(
      false
    );
    expect(listActiveFreeProviders().some((p) => p.id === "opencode_console")).toBe(
      true
    );
    expect(getFreeProvider("opencode_console")?.label).toBe("OpenCode");
    expect(listActiveFreeProviders().some((p) => p.id === "opencode_go")).toBe(
      false
    );
    expect(getFreeProvider("opencode_go")?.retired).toBe(true);
  });

  it("keeps typed Admin providers separate from bag providers", () => {
    const typed = listActiveFreeProviders().filter((p) => p.typedAdmin);
    const bag = listBagAdminProviders();
    expect(typed.map((p) => p.id)).toEqual(
      expect.arrayContaining([
        "openrouter",
        "groq",
        "google_ai",
        "deepseek",
        "zai",
        "dashscope",
      ])
    );
    expect(bag.map((p) => p.id)).toEqual(
      expect.arrayContaining(["opencode_console", "cerebras"])
    );
    expect(bag.map((p) => p.id)).not.toEqual(
      expect.arrayContaining(["opencode_go"])
    );
    expect(bag.every((p) => !p.typedAdmin)).toBe(true);
  });

  it("exposes Free and Paid slots for User Vault mirror", () => {
    const freeIds = listFreeSlotProviders().map((p) => p.id);
    expect(freeIds).toEqual(
      expect.arrayContaining([
        "groq",
        "openrouter",
        "google_ai",
        "opencode_console",
      ])
    );
    expect(freeIds).not.toEqual(expect.arrayContaining(["opencode_go"]));
    expect(listPaidSlotProviders().map((p) => p.id)).toEqual(
      expect.arrayContaining(["deepseek", "zai", "dashscope"])
    );
    expect(FREE_INFERENCE_SLOTS.map((s) => s.provider)).toEqual(
      expect.arrayContaining(["opencode_console"])
    );
    expect(FREE_INFERENCE_SLOTS.map((s) => s.provider)).not.toEqual(
      expect.arrayContaining(["opencode_go"])
    );
  });

  it("OpenCode free models come from Probe pricing, not a static seed", () => {
    const consoleModels = listFreeModelsForProvider("opencode_console", {
      connected: true,
    });
    expect(consoleModels?.strategy).toBe("none");
    expect(consoleModels?.models).toEqual([]);
    const disconnected = listFreeModelsForProvider("opencode_console", {
      connected: false,
    });
    expect(disconnected?.models).toEqual([]);
  });

  it("retires Z.AI Coding Plan in favor of Z.AI API key", () => {
    expect(getFreeProvider("zai_coding")?.retired).toBe(true);
    expect(listActiveFreeProviders().some((p) => p.id === "zai_coding")).toBe(
      false
    );
    expect(getFreeProvider("zai")?.label).toBe("Z.AI API key");
    expect(
      listActiveFreeProviders().some((p) => p.id === "zai")
    ).toBe(true);
  });

  it("registry has Wave A and Wave B seeds", () => {
    expect(FREE_PROVIDER_REGISTRY.some((p) => p.wave === "A")).toBe(true);
    expect(FREE_PROVIDER_REGISTRY.some((p) => p.wave === "B")).toBe(true);
  });
});

describe("GodMode → User Inference handoff", () => {
  it("offers GodMode Auto to admins even when vault supply exists helper is false", () => {
    expect(
      shouldOfferGodModeInferenceAuto({ userId: null, isAdmin: true })
    ).toBe(true);
  });

  it("offers GodMode Auto when user has no vault keys", () => {
    expect(
      shouldOfferGodModeInferenceAuto({
        userId: "missing-user-id-xyz",
        isAdmin: false,
      })
    ).toBe(true);
    expect(userHasOwnVaultInferenceSupply("missing-user-id-xyz")).toBe(false);
  });
});
