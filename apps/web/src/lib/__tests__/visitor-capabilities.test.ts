import { describe, expect, it } from "vitest";
import {
  VISITOR_AGENT_ID,
  VISITOR_APPS,
  canChatInChannel,
  canCreateConversation,
  canOpenDocuments,
  canOpenProductSurface,
  canSelectAgent,
  canSwitchModel,
  canUseCanvas,
  canViewChatHistory,
  isVisitorUser,
} from "../visitor-capabilities";

describe("visitor capabilities", () => {
  const visitor = { temporary: true };
  const member = { temporary: false };

  it("identifies only temporary users as visitors", () => {
    expect(isVisitorUser(visitor)).toBe(true);
    expect(isVisitorUser(member)).toBe(false);
    expect(isVisitorUser(null)).toBe(false);
  });

  it("limits visitor chat to Intelligence", () => {
    expect(canSelectAgent(visitor, VISITOR_AGENT_ID)).toBe(true);
    expect(canSelectAgent(visitor, "channel-general")).toBe(false);
    expect(canSelectAgent(visitor, "user-123")).toBe(false);
    expect(canSelectAgent(visitor, "opencode")).toBe(false);
    expect(canSelectAgent(member, "opencode")).toBe(true);
  });

  it("denies model switching, history, canvas, channel chat, and writes", () => {
    expect(canSwitchModel(visitor)).toBe(false);
    expect(canViewChatHistory(visitor)).toBe(false);
    expect(canUseCanvas(visitor)).toBe(false);
    expect(canChatInChannel(visitor)).toBe(false);
    expect(canCreateConversation(visitor)).toBe(false);
    expect(canOpenDocuments(visitor)).toBe(false);
    expect(canOpenProductSurface(visitor)).toBe(false);
  });

  it("allows product capabilities for signed-in members", () => {
    expect(canSwitchModel(member)).toBe(true);
    expect(canViewChatHistory(member)).toBe(true);
    expect(canUseCanvas(member)).toBe(true);
    expect(canChatInChannel(member)).toBe(true);
    expect(canCreateConversation(member)).toBe(true);
    expect(canOpenDocuments(member)).toBe(true);
    expect(canOpenProductSurface(member)).toBe(true);
  });

  it("exposes only Wiki and Marketplace as visitor apps", () => {
    expect(VISITOR_APPS.map((entry) => entry.label)).toEqual([
      "Wiki",
      "Marketplace",
    ]);
  });
});
