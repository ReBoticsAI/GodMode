import { afterEach, describe, expect, it } from "vitest";
import {
  GODMODE_AUTO_MODEL_ID,
  GODMODE_AUTO_SECRET_ID,
  GODMODE_AUTO_TRANSPORT,
  isGodModeAutoModelId,
  isGodModeAutoSecretId,
  isGodModeInferenceSupplySecretId,
  LOCAL_LLM_SECRET_ID,
  pickGodModeInferenceSupplyTarget,
} from "../godmode-inference-supply.js";

describe("godmode inference Auto supply ids", () => {
  it("recognizes Auto secret and model ids", () => {
    expect(isGodModeAutoSecretId(GODMODE_AUTO_SECRET_ID)).toBe(true);
    expect(isGodModeAutoSecretId(`${GODMODE_AUTO_SECRET_ID}__agent__x`)).toBe(
      true
    );
    expect(isGodModeAutoModelId(GODMODE_AUTO_MODEL_ID)).toBe(true);
    expect(isGodModeAutoModelId("auto")).toBe(true);
    expect(isGodModeInferenceSupplySecretId(GODMODE_AUTO_SECRET_ID)).toBe(true);
    expect(isGodModeInferenceSupplySecretId("openrouter-api-key")).toBe(true);
    expect(isGodModeInferenceSupplySecretId("groq-api-key")).toBe(true);
    expect(isGodModeInferenceSupplySecretId("google-ai-api-key")).toBe(true);
  });

  it("pickGodModeInferenceSupplyTarget returns Auto when supply env present", () => {
    const prev = process.env.GROQ_API_KEY;
    process.env.GROQ_API_KEY = "gsk_test";
    try {
      const target = pickGodModeInferenceSupplyTarget();
      expect(target).not.toBeNull();
      expect(target!.modelId).toBe(GODMODE_AUTO_MODEL_ID);
      expect(target!.apiKeyRef).toBe(GODMODE_AUTO_SECRET_ID);
      expect(target!.transport).toBe(GODMODE_AUTO_TRANSPORT);
      expect(target!.provider).toBe("auto");
    } finally {
      if (prev === undefined) delete process.env.GROQ_API_KEY;
      else process.env.GROQ_API_KEY = prev;
    }
  });

  it("recognizes local-llm supply secret id", () => {
    expect(isGodModeInferenceSupplySecretId(LOCAL_LLM_SECRET_ID)).toBe(true);
  });
});

describe("local Auto supply (LLAMA_EXTERNAL)", () => {
  const prevExternal = process.env.LLAMA_EXTERNAL;
  const prevDisable = process.env.GODMODE_INFERENCE_DISABLE_LOCAL;
  const prevDisableSupply = process.env.GODMODE_INFERENCE_DISABLE_SUPPLY;
  const prevCloudKeys = {
    GROQ: process.env.GROQ_API_KEY,
    ZAI: process.env.ZAI_API_KEY,
    OPENROUTER: process.env.OPENROUTER_API_KEY,
    DEEPSEEK: process.env.DEEPSEEK_API_KEY,
    GOOGLE: process.env.GOOGLE_AI_API_KEY,
    GEMINI: process.env.GEMINI_API_KEY,
  };

  afterEach(() => {
    if (prevExternal === undefined) delete process.env.LLAMA_EXTERNAL;
    else process.env.LLAMA_EXTERNAL = prevExternal;
    if (prevDisable === undefined) delete process.env.GODMODE_INFERENCE_DISABLE_LOCAL;
    else process.env.GODMODE_INFERENCE_DISABLE_LOCAL = prevDisable;
    if (prevDisableSupply === undefined) {
      delete process.env.GODMODE_INFERENCE_DISABLE_SUPPLY;
    } else {
      process.env.GODMODE_INFERENCE_DISABLE_SUPPLY = prevDisableSupply;
    }
    for (const [k, v] of Object.entries(prevCloudKeys)) {
      const envKey =
        k === "GROQ"
          ? "GROQ_API_KEY"
          : k === "ZAI"
            ? "ZAI_API_KEY"
            : k === "OPENROUTER"
              ? "OPENROUTER_API_KEY"
              : k === "DEEPSEEK"
                ? "DEEPSEEK_API_KEY"
                : k === "GOOGLE"
                  ? "GOOGLE_AI_API_KEY"
                  : "GEMINI_API_KEY";
      if (v === undefined) delete process.env[envKey];
      else process.env[envKey] = v;
    }
  });

  it("is ready and lists local-gemma roster when LLAMA_EXTERNAL", async () => {
    process.env.LLAMA_EXTERNAL = "true";
    delete process.env.GODMODE_INFERENCE_DISABLE_LOCAL;
    delete process.env.GODMODE_INFERENCE_DISABLE_SUPPLY;
    delete process.env.GROQ_API_KEY;
    delete process.env.ZAI_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.DEEPSEEK_API_KEY;
    delete process.env.GOOGLE_AI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.TRIAL_PLATFORM_API_KEY;

    const {
      isLocalAutoSupplyReady,
      isGodModeInferenceSupplyReady,
      resolveGodModeInferenceSupplyKey,
    } = await import("../godmode-inference-supply.js");
    const { listAvailableRosterEntries } = await import(
      "../inference-router/roster.js"
    );

    expect(isLocalAutoSupplyReady()).toBe(true);
    expect(isGodModeInferenceSupplyReady()).toBe(true);
    expect(resolveGodModeInferenceSupplyKey("local")).toBe("local");
    const available = listAvailableRosterEntries();
    expect(available.some((e) => e.id.startsWith("local-gemma-"))).toBe(true);
  });
});
