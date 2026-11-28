import { describe, expect, it } from "vitest";
import {
  GODMODE_AUTO_MODEL_ID,
  GODMODE_AUTO_SECRET_ID,
  GODMODE_AUTO_TRANSPORT,
} from "../godmode-inference-supply.js";
import {
  USER_AUTO_MODEL_ID,
  USER_AUTO_SECRET_ID,
  USER_AUTO_TRANSPORT,
} from "../user-inference-supply.js";
import { inheritWorkspaceChatInference } from "../workspace-chat-inference.js";
import type { AiAgent } from "../agents/types.js";
import { DEFAULT_SAMPLING, DEFAULT_THINKING } from "../agents/types.js";

function baseAgent(overrides: Partial<AiAgent>): AiAgent {
  return {
    id: "user-1",
    name: "Dane",
    description: null,
    icon: null,
    backend: "local",
    enabled: true,
    isTemplate: false,
    systemPrompt: "You are Dane.",
    sampling: { ...DEFAULT_SAMPLING },
    thinking: { ...DEFAULT_THINKING },
    toolAllow: null,
    autoApprove: [],
    modelPath: null,
    adapterIds: [],
    config: {},
    parentId: null,
    team: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("inheritWorkspaceChatInference", () => {
  it("inherits GodMode Auto from Intelligence onto a local persona", () => {
    const persona = baseAgent({ id: "user-1", backend: "local" });
    const intelligence = baseAgent({
      id: "intelligence",
      name: "Intelligence",
      backend: "provider",
      config: {
        provider: "openai_compatible",
        model: GODMODE_AUTO_MODEL_ID,
        transport: GODMODE_AUTO_TRANSPORT,
        apiKeyRef: GODMODE_AUTO_SECRET_ID,
        godmodeAuto: true,
      },
    });

    const next = inheritWorkspaceChatInference(persona, intelligence);
    expect(next.backend).toBe("provider");
    expect(next.config.apiKeyRef).toBe(GODMODE_AUTO_SECRET_ID);
    expect(next.config.model).toBe(GODMODE_AUTO_MODEL_ID);
    expect(next.config.transport).toBe(GODMODE_AUTO_TRANSPORT);
    expect(next.systemPrompt).toBe("You are Dane.");
    expect(next.id).toBe("user-1");
  });

  it("inherits User Inference · Auto from Intelligence onto a local persona", () => {
    const persona = baseAgent({ id: "user-1", backend: "local" });
    const intelligence = baseAgent({
      id: "intelligence",
      name: "Intelligence",
      backend: "provider",
      config: {
        provider: "openai_compatible",
        model: USER_AUTO_MODEL_ID,
        transport: USER_AUTO_TRANSPORT,
        apiKeyRef: USER_AUTO_SECRET_ID,
        userAuto: true,
      },
    });

    const next = inheritWorkspaceChatInference(persona, intelligence);
    expect(next.backend).toBe("provider");
    expect(next.config.apiKeyRef).toBe(USER_AUTO_SECRET_ID);
    expect(next.config.model).toBe(USER_AUTO_MODEL_ID);
    expect(next.config.transport).toBe(USER_AUTO_TRANSPORT);
    expect(next.config.userAuto).toBe(true);
    expect(next.config.godmodeAuto).toBe(false);
  });

  it("inherits Cursor cloud backend from Intelligence", () => {
    const persona = baseAgent({ id: "user-1", backend: "local" });
    const intelligence = baseAgent({
      id: "intelligence",
      backend: "cursor_cloud",
      config: { model: "auto", cursorModel: "auto" },
    });

    const next = inheritWorkspaceChatInference(persona, intelligence);
    expect(next.backend).toBe("cursor_cloud");
    expect(next.config.model).toBe("auto");
  });

  it("does not override Intelligence itself", () => {
    const intelligence = baseAgent({
      id: "intelligence",
      backend: "local",
    });
    expect(inheritWorkspaceChatInference(intelligence, intelligence)).toBe(
      intelligence
    );
  });

  it("keeps a non-local agent binding", () => {
    const agent = baseAgent({
      id: "coder",
      backend: "provider",
      config: { provider: "openai", model: "gpt-4o", apiKeyRef: "openai-key" },
    });
    const intelligence = baseAgent({
      id: "intelligence",
      backend: "provider",
      config: {
        model: GODMODE_AUTO_MODEL_ID,
        transport: GODMODE_AUTO_TRANSPORT,
        apiKeyRef: GODMODE_AUTO_SECRET_ID,
      },
    });
    expect(inheritWorkspaceChatInference(agent, intelligence)).toBe(agent);
  });

  it("leaves local persona alone when Intelligence is still local", () => {
    const persona = baseAgent({ id: "user-1", backend: "local" });
    const intelligence = baseAgent({
      id: "intelligence",
      backend: "local",
      modelPath: "/models/gemma.gguf",
    });
    expect(inheritWorkspaceChatInference(persona, intelligence)).toBe(persona);
  });
});
