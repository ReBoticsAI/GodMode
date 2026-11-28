import { beforeEach, describe, expect, it, vi } from "vitest";

const connectOpenRouterApiKey = vi.fn();
const connectGroqApiKey = vi.fn();
const connectGoogleAiApiKey = vi.fn();
const connectOpencodeConsoleApiKey = vi.fn();
const createAiSecret = vi.fn();
const updateGodModeInferenceConfig = vi.fn();

vi.mock("@/api", () => ({
  connectOpenRouterApiKey: (...args: unknown[]) =>
    connectOpenRouterApiKey(...args),
  connectGroqApiKey: (...args: unknown[]) => connectGroqApiKey(...args),
  connectGoogleAiApiKey: (...args: unknown[]) => connectGoogleAiApiKey(...args),
  connectOpencodeConsoleApiKey: (...args: unknown[]) =>
    connectOpencodeConsoleApiKey(...args),
  createAiSecret: (...args: unknown[]) => createAiSecret(...args),
  updateGodModeInferenceConfig: (...args: unknown[]) =>
    updateGodModeInferenceConfig(...args),
}));

import { submitSecureDestination } from "../secure-capture-submit";

beforeEach(() => {
  connectOpenRouterApiKey.mockReset();
  connectGroqApiKey.mockReset();
  connectGoogleAiApiKey.mockReset();
  connectOpencodeConsoleApiKey.mockReset();
  createAiSecret.mockReset();
  updateGodModeInferenceConfig.mockReset();
});

describe("submitSecureDestination", () => {
  it("writes connect destinations via ProviderCredential helpers", async () => {
    connectOpenRouterApiKey.mockResolvedValue({
      ok: true,
      status: { connected: true, source: "vault", masked: "sk-or-…abcd" },
    });
    const res = await submitSecureDestination(
      "connect:openrouter",
      "sk-or-secret-value"
    );
    expect(connectOpenRouterApiKey).toHaveBeenCalledWith(
      "sk-or-secret-value",
      null
    );
    expect(res).toEqual({
      ok: true,
      label: "OpenRouter",
      masked: "sk-or-…abcd",
    });
    // Result must never echo the raw secret.
    expect(JSON.stringify(res)).not.toContain("sk-or-secret-value");
  });

  it("writes admin destinations via GodModeInferenceConfig", async () => {
    updateGodModeInferenceConfig.mockResolvedValue({
      configured: true,
      openrouter: {
        connected: true,
        source: "platform",
        masked: "sk-or-…zz",
      },
      groq: { connected: false, source: "none", masked: null },
      googleAi: { connected: false, source: "none", masked: null },
      deepseek: { connected: false, source: "none", masked: null },
      zai: { connected: false, source: "none", masked: null },
      zaiCoding: { connected: false, source: "none", masked: null },
      dashscope: { connected: false, source: "none", masked: null },
      defaultTrialBudgetUsd: 0.1,
    });
    const res = await submitSecureDestination(
      "admin:openrouter",
      "sk-or-admin-secret"
    );
    expect(updateGodModeInferenceConfig).toHaveBeenCalledWith({
      openrouterApiKey: "sk-or-admin-secret",
    });
    expect(res.ok).toBe(true);
    expect(res.masked).toBe("sk-or-…zz");
    expect(JSON.stringify(res)).not.toContain("sk-or-admin-secret");
  });

  it("writes vault destinations via VaultSecret create", async () => {
    createAiSecret.mockResolvedValue({ id: "sec-1", name: "my-key" });
    const res = await submitSecureDestination(
      "vault:platform:my-key",
      "plain-secret"
    );
    expect(createAiSecret).toHaveBeenCalledWith("my-key", "plain-secret", {
      ownerKind: "platform",
    });
    expect(res).toEqual({ ok: true, label: "my-key" });
    expect(JSON.stringify(res)).not.toContain("plain-secret");
  });

  it("rejects unknown destinations without calling APIs", async () => {
    const res = await submitSecureDestination("nope:x", "secret");
    expect(res.ok).toBe(false);
    expect(connectOpenRouterApiKey).not.toHaveBeenCalled();
    expect(updateGodModeInferenceConfig).not.toHaveBeenCalled();
    expect(createAiSecret).not.toHaveBeenCalled();
  });
});
