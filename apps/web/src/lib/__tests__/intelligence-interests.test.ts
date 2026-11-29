import { describe, expect, it } from "vitest";
import {
  INTELLIGENCE_ALLOWANCE_OUT_MESSAGE,
  INTELLIGENCE_ENTRY_ACTIONS,
  INTELLIGENCE_ENTRY_QUESTION,
  INTELLIGENCE_ENTRY_TITLE,
  INTELLIGENCE_EXPLORE_MESSAGE,
  INTELLIGENCE_GRAPH_ORIENTATION,
  INTELLIGENCE_GREETING_HELLO,
  INTELLIGENCE_GREETING_QUESTION,
  INTELLIGENCE_INTERESTS,
  INTELLIGENCE_VISITOR_SIGNUP_MESSAGE,
  interestStartMessage,
} from "../intelligence-interests";

describe("intelligence interests", () => {
  it("opens with a login prompt and no explore action", () => {
    expect(INTELLIGENCE_ENTRY_TITLE).toBe("Signup / Login to get started.");
    expect(INTELLIGENCE_GREETING_HELLO).toBe(INTELLIGENCE_ENTRY_TITLE);
    expect(INTELLIGENCE_ENTRY_QUESTION).toBe("");
    expect(INTELLIGENCE_GREETING_QUESTION).toBe(INTELLIGENCE_ENTRY_QUESTION);
    expect(INTELLIGENCE_ENTRY_ACTIONS.map((item) => item.label)).toEqual([
      "Signup / Login",
    ]);
    expect(INTELLIGENCE_ENTRY_ACTIONS.map((item) => item.id)).toEqual([
      "login",
    ]);
  });

  it("keeps eight interest meanings for legacy scripts without entry Guided Tour", () => {
    expect(INTELLIGENCE_INTERESTS.map((item) => item.label)).toEqual([
      "Create",
      "Earn",
      "Organize",
      "Automate",
      "Explore",
      "Battle",
      "Social",
      "Learn",
    ]);
  });

  it("explains temporary explore mode, limits, and Graph orientation without em-dashes", () => {
    expect(INTELLIGENCE_GRAPH_ORIENTATION).toContain("GodMode Instance");
    expect(INTELLIGENCE_GRAPH_ORIENTATION).toContain("Structure in Space");
    expect(INTELLIGENCE_GRAPH_ORIENTATION).toContain("Graph search");
    expect(INTELLIGENCE_EXPLORE_MESSAGE).toContain(INTELLIGENCE_GRAPH_ORIENTATION);
    expect(INTELLIGENCE_EXPLORE_MESSAGE).toContain("I am Intelligence");
    expect(INTELLIGENCE_EXPLORE_MESSAGE).toContain("temporary visitor account");
    expect(INTELLIGENCE_EXPLORE_MESSAGE).toContain("will not be saved");
    expect(INTELLIGENCE_EXPLORE_MESSAGE).toContain("chat budget is limited");
    expect(INTELLIGENCE_EXPLORE_MESSAGE).toContain("read-only");
    expect(INTELLIGENCE_EXPLORE_MESSAGE).toContain("Below you can pick GodMode Cloud");
    expect(INTELLIGENCE_EXPLORE_MESSAGE).not.toContain("highlight");
    expect(INTELLIGENCE_EXPLORE_MESSAGE).not.toContain("\u2014");
    expect(INTELLIGENCE_EXPLORE_MESSAGE).not.toContain(" -- ");
    expect(INTELLIGENCE_VISITOR_SIGNUP_MESSAGE).toContain("picking a path below");
    expect(INTELLIGENCE_VISITOR_SIGNUP_MESSAGE).toContain("GodMode Cloud");
    expect(INTELLIGENCE_VISITOR_SIGNUP_MESSAGE).not.toContain("\u2014");
    expect(INTELLIGENCE_ALLOWANCE_OUT_MESSAGE).toContain("allowance is used up");
    expect(INTELLIGENCE_ALLOWANCE_OUT_MESSAGE).not.toContain("\u2014");
  });

  it("stores the choice as the label and keeps the meanings for the model brief", () => {
    expect(interestStartMessage("create")).toBe("Create");
    expect(interestStartMessage("battle")).toBe("Battle");
    expect(INTELLIGENCE_INTERESTS.find((item) => item.id === "create")?.meaning).toContain(
      "examples"
    );
    expect(interestStartMessage("missing")).toBeNull();
  });
});
