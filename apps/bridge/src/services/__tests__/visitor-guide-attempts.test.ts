import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { migrateTenantDb } from "../../db.js";
import {
  classifyVisitorGuideAttempt,
  inferVisitorGuideIntent,
  isExplicitPageRequest,
  listVisitorGuideAttempts,
  recordVisitorGuideAttempt,
  visitorGuideMissBrief,
  visitorIntentHarnessHint,
} from "../visitor-guide-attempts.js";

function freshDb() {
  const db = new Database(":memory:");
  migrateTenantDb(db);
  return db;
}

describe("visitor guide intent inference", () => {
  it("reads natural questions without page names", () => {
    expect(inferVisitorGuideIntent("How much does it cost?")).toEqual({
      intent: "pricing",
      resourceId: "site:pricing",
    });
    expect(inferVisitorGuideIntent("Can I sell what I build?")).toEqual({
      intent: "marketplace",
      resourceId: "site:marketplace",
    });
    expect(inferVisitorGuideIntent("Is there a desktop app for Windows?")).toEqual(
      {
        intent: "downloads",
        resourceId: "site:downloads",
      }
    );
    expect(inferVisitorGuideIntent("What can it do for my team?")).toEqual({
      intent: "features",
      resourceId: "site:features",
    });
    expect(inferVisitorGuideIntent("Is my data safe and private?")).toEqual({
      intent: "security",
      resourceId: "site:security",
    });
  });

  it("does not treat an unrelated greeting as a product intent", () => {
    expect(inferVisitorGuideIntent("hello there")).toBeNull();
  });

  it("distinguishes explicit page requests from inferred intent", () => {
    expect(isExplicitPageRequest("open the pricing page")).toBe(true);
    expect(isExplicitPageRequest("how much does it cost")).toBe(false);
  });

  it("turns inferred intent into a required tool hint", () => {
    const hint = visitorIntentHarnessHint("How much does it cost?");
    expect(hint).toContain('resource="site:pricing"');
    expect(hint).toContain("open_public_resource");
    expect(hint).toContain("ask_guide_choice");
    expect(visitorIntentHarnessHint("hello there")).toBe("");
  });
});

describe("visitor guide attempt classification", () => {
  it("marks a product question with no page as missed", () => {
    const result = classifyVisitorGuideAttempt({
      message: "How much does it cost?",
      parts: [{ kind: "tool", name: "read_wiki_page" }],
    });
    expect(result.outcome).toBe("missed");
    expect(result.resource).toBe("site:pricing");
    expect(result.explicitRequest).toBe(false);
  });

  it("marks an opened page without a guide choice as partial", () => {
    const result = classifyVisitorGuideAttempt({
      message: "Can I sell what I build?",
      parts: [
        {
          kind: "tool",
          name: "open_public_resource",
          result: {
            uiAction: { type: "open_public_resource", resourceId: "site:marketplace" },
          },
        },
      ],
    });
    expect(result.outcome).toBe("partial");
    expect(result.openedResource).toBe("site:marketplace");
  });

  it("marks a different page as wrong_page", () => {
    const result = classifyVisitorGuideAttempt({
      message: "How much does it cost?",
      parts: [
        {
          kind: "tool",
          name: "open_public_resource",
          result: {
            uiAction: { type: "open_public_resource", resourceId: "site:features" },
          },
        },
        { kind: "tool", name: "ask_guide_choice" },
      ],
    });
    expect(result.outcome).toBe("wrong_page");
  });

  it("marks an inferred page plus guide choice as guided", () => {
    const result = classifyVisitorGuideAttempt({
      message: "Is there a desktop app for Windows?",
      parts: [
        {
          kind: "tool",
          name: "open_public_resource",
          result: {
            uiAction: { type: "open_public_resource", resourceId: "site:downloads" },
          },
        },
        { kind: "tool", name: "ask_guide_choice" },
      ],
    });
    expect(result.outcome).toBe("guided");
    expect(result.askedChoice).toBe(true);
    expect(result.intent).toBe("downloads");
  });

  it("marks a failed turn as failed", () => {
    const result = classifyVisitorGuideAttempt({
      message: "What is GodMode?",
      parts: [],
      error: "Tool choice is none",
    });
    expect(result.outcome).toBe("failed");
  });
});

describe("visitor guide attempt capture", () => {
  it("persists attempts and surfaces misses for RSI", () => {
    const db = freshDb();
    recordVisitorGuideAttempt(db, {
      chatId: "chat-1",
      message: "How much does it cost?",
      model: "glm-5.3-flash",
      provider: "zai",
      parts: [{ kind: "tool", name: "read_wiki_page" }],
      latencyMs: 1200,
    });
    recordVisitorGuideAttempt(db, {
      chatId: "chat-2",
      message: "Can I sell what I build?",
      parts: [
        {
          kind: "tool",
          name: "open_public_resource",
          result: {
            uiAction: { type: "open_public_resource", resourceId: "site:marketplace" },
          },
        },
        { kind: "tool", name: "ask_guide_choice" },
      ],
      latencyMs: 900,
    });

    const all = listVisitorGuideAttempts(db);
    expect(all).toHaveLength(2);

    const misses = listVisitorGuideAttempts(db, { outcome: "miss" });
    expect(misses).toHaveLength(1);
    expect(misses[0]?.message).toContain("cost");

    const brief = visitorGuideMissBrief(db);
    expect(brief).toContain("visitor guide misses");
    expect(brief).toContain("expected site:pricing");
    expect(brief).toContain("inferred from question");

    db.close();
  });
});
