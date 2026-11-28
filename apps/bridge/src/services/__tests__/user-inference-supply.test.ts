import { describe, expect, it } from "vitest";
import {
  FREE_INFERENCE_SLOTS,
  PAID_INFERENCE_SLOTS,
  USER_AUTO_SUPPLY_SLOTS,
  isUserInferenceAutoReady,
  shouldOfferGodModeInferenceAuto,
  userHasInferenceSupply,
  userHasOwnVaultInferenceSupply,
} from "../user-inference-supply.js";
import { isLocalAutoSupplyReady } from "../godmode-inference-supply.js";

describe("user inference supply", () => {
  it("lists Free Inference slots separately from paid (mirrored registry)", () => {
    expect(FREE_INFERENCE_SLOTS.map((s) => s.provider)).toEqual(
      expect.arrayContaining([
        "groq",
        "openrouter",
        "google_ai",
        "opencode_console",
      ])
    );
    expect(FREE_INFERENCE_SLOTS.map((s) => s.provider)).not.toEqual(
      expect.arrayContaining(["opencode_go"])
    );
    expect(PAID_INFERENCE_SLOTS.map((s) => s.provider)).toEqual([
      "deepseek",
      "zai",
      "dashscope",
    ]);
    expect(USER_AUTO_SUPPLY_SLOTS.map((s) => s.provider)).toEqual(
      expect.arrayContaining([
        "groq",
        "openrouter",
        "google_ai",
        "opencode_console",
        "deepseek",
        "zai",
        "dashscope",
      ])
    );
  });

  it("isUserInferenceAutoReady respects local Auto", () => {
    if (isLocalAutoSupplyReady()) {
      expect(isUserInferenceAutoReady(null)).toBe(true);
      expect(userHasInferenceSupply(null)).toBe(true);
    } else {
      expect(typeof isUserInferenceAutoReady("missing-user")).toBe("boolean");
    }
  });

  it("own vault supply ignores local-only readiness for handoff", () => {
    expect(userHasOwnVaultInferenceSupply(null)).toBe(false);
    expect(userHasOwnVaultInferenceSupply("missing-user")).toBe(false);
    // Local attach must not disable GodMode Auto for anonymous / empty vault.
    expect(
      shouldOfferGodModeInferenceAuto({ userId: null, isAdmin: false })
    ).toBe(true);
  });
});
