import { describe, expect, it } from "vitest";
import {
  fallbackAgentLabel,
  isChannelAgentId,
  productivityScopeForAgent,
  sharesUserTooling,
  USER_KNOWLEDGE_AGENT_ID,
} from "@/lib/focus-chrome";

describe("sharesUserTooling", () => {
  it("shares You's tools for Digital You and per-user personas", () => {
    expect(sharesUserTooling("digital-you")).toBe(true);
    expect(sharesUserTooling("user-abc")).toBe(true);
    expect(USER_KNOWLEDGE_AGENT_ID).toBe("digital-you");
    expect(productivityScopeForAgent("digital-you")).toEqual({ kind: "user" });
    expect(productivityScopeForAgent("user-abc")).toEqual({ kind: "user" });
  });

  it("keeps other agents on their own tools", () => {
    expect(sharesUserTooling("intelligence")).toBe(false);
    expect(sharesUserTooling("research")).toBe(false);
    expect(sharesUserTooling("ops")).toBe(false);
    expect(sharesUserTooling("builder")).toBe(false);
    expect(sharesUserTooling("channel-local")).toBe(false);
    expect(sharesUserTooling(null)).toBe(false);
    expect(productivityScopeForAgent("intelligence")).toEqual({
      kind: "agent",
      agentId: "intelligence",
    });
    expect(productivityScopeForAgent("channel-local")).toEqual({
      kind: "agent",
      agentId: "channel-local",
    });
  });

  it("labels channel agents as #slug", () => {
    expect(isChannelAgentId("channel-local")).toBe(true);
    expect(isChannelAgentId("intelligence")).toBe(false);
    expect(fallbackAgentLabel("channel-local")).toBe("#local");
    expect(fallbackAgentLabel("channel-general")).toBe("#general");
  });
});
