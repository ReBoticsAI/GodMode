import { describe, expect, it } from "vitest";
import {
  filterSchemasForSignupGuide,
  GRAPH_TOUR_DWELL_MS,
  isValidSecureDestination,
  resolveGraphTour,
  resolveGuideChoice,
  resolveGuideGraphNode,
  resolveGuideSurface,
  resolveUserChoice,
  resolveUserSecure,
  SIGNUP_GUIDE_TOOL_ALLOW,
  SUPPORT_JOB1_OPTIONS,
} from "../guide-ui-tools.js";

describe("guide-ui-tools", () => {
  it("resolves godmode_inference and buy-more aliases", () => {
    expect(resolveGuideSurface("godmode_inference").ok).toBe(true);
    const buy = resolveGuideSurface("buy more");
    expect(buy.ok).toBe(true);
    if (buy.ok) {
      expect(buy.uiAction).toMatchObject({
        type: "open_surface",
        tab: "platform-vault",
        vault: "inference",
        sub: "godmode",
      });
    }
  });

  it("rejects unknown surfaces", () => {
    expect(resolveGuideSurface("not-a-real-surface").ok).toBe(false);
  });

  it("resolves intelligence and hub:heart nodes", () => {
    const intel = resolveGuideGraphNode("intelligence");
    expect(intel.ok).toBe(true);
    if (intel.ok) {
      expect(intel.uiAction).toMatchObject({
        type: "focus_node",
        nodeId: "hub:intelligence",
      });
    }
    expect(resolveGuideGraphNode("hub:heart").ok).toBe(true);
  });

  it("builds a timed tour and drops unknown nodes", () => {
    const tour = resolveGraphTour([
      { node: "you", say: "This is you." },
      { node: "not-a-node", say: "Skip me." },
      { node: "wiki", say: "Wiki holds pages." },
      { node: "marketplace", say: "Sell from here." },
    ]);
    expect(tour.ok).toBe(true);
    if (!tour.ok) return;
    expect(tour.uiAction).toMatchObject({
      type: "graph_tour",
      dwellMs: GRAPH_TOUR_DWELL_MS,
    });
    if (tour.uiAction.type !== "graph_tour") return;
    expect(tour.uiAction.stops.map((s) => s.label)).toEqual([
      "You",
      "Wiki",
      "Marketplace",
    ]);
    expect(resolveGraphTour([{ node: "you", say: "Only one." }]).ok).toBe(false);
  });

  it("returns the fixed next-step choices", () => {
    const choice = resolveGuideChoice();
    expect(choice.ok).toBe(true);
    if (choice.uiAction.type !== "guide_choice") return;
    expect(choice.uiAction.options.map((option) => option.id)).toEqual([
      "download",
      "inference",
      "cloud",
      "cloud_inference",
      "seller",
    ]);
    expect(choice.uiAction.why).toContain("Local with Inference");
    expect(choice.uiAction.why).toContain("Cloud with Inference");
  });

  it("filters schemas to signup-guide allowlist", () => {
    const schemas = [
      { function: { name: "open_guide_surface" } },
      { function: { name: "focus_graph_node" } },
      { function: { name: "play_graph_tour" } },
      { function: { name: "ask_guide_choice" } },
      { function: { name: "ask_user_choice" } },
      { function: { name: "ask_user_secure" } },
      { function: { name: "read_wiki_page" } },
      { function: { name: "browser_session_create" } },
      { function: { name: "run_terminal" } },
      { function: { name: "create_page" } },
    ];
    const filtered = filterSchemasForSignupGuide(schemas);
    const names = filtered.map((s) => s.function.name).sort();
    expect(names).toEqual(
      [
        "ask_guide_choice",
        "ask_user_choice",
        "ask_user_secure",
        "browser_session_create",
        "focus_graph_node",
        "open_guide_surface",
        "play_graph_tour",
        "read_wiki_page",
      ].sort()
    );
    expect(names).not.toContain("run_terminal");
    expect(names).not.toContain("create_page");
    expect(SIGNUP_GUIDE_TOOL_ALLOW).toContain("browser_session_create");
    expect(SIGNUP_GUIDE_TOOL_ALLOW).toContain("ask_user_secure");
  });

  it("resolveUserSecure builds capture uiAction and session pause", () => {
    expect(resolveUserSecure({ reason: "  " }).ok).toBe(false);
    expect(isValidSecureDestination("connect:openrouter")).toBe(true);
    expect(isValidSecureDestination("admin:groq")).toBe(true);
    expect(isValidSecureDestination("vault:platform:my-key")).toBe(true);
    expect(isValidSecureDestination("evil:x")).toBe(false);

    const blocked = resolveUserSecure({
      reason: "Finish email verify on OpenRouter",
      blockerKind: "email_verify",
      surface: "browser",
      sessionId: "sess-1",
    });
    expect(blocked.ok).toBe(true);
    if (!blocked.ok || blocked.uiAction.type !== "user_secure_capture") return;
    expect(blocked.uiAction.blockerKind).toBe("email_verify");
    expect(blocked.uiAction.sessionId).toBe("sess-1");
    expect(blocked.sessionPause).toEqual({
      surface: "browser",
      sessionId: "sess-1",
      mode: "human",
    });
    expect(blocked.uiAction.choices.map((c) => c.id)).toContain(
      "human_finished"
    );

    const keyPaste = resolveUserSecure({
      reason: "Paste the OpenRouter API key",
      blockerKind: "api_key_paste",
      fields: [
        {
          id: "key",
          label: "OpenRouter API key",
          inputType: "password",
          destination: "admin:openrouter",
        },
      ],
    });
    expect(keyPaste.ok).toBe(true);
    if (!keyPaste.ok || keyPaste.uiAction.type !== "user_secure_capture") return;
    expect(keyPaste.uiAction.fields[0]?.destination).toBe("admin:openrouter");
    expect(keyPaste.sessionPause).toBeUndefined();

    const badDest = resolveUserSecure({
      reason: "bad",
      fields: [
        { id: "k", label: "K", destination: "not-a-dest" },
      ],
    });
    expect(badDest.ok).toBe(false);

    expect(
      resolveUserSecure({
        reason: "Need session",
        sessionId: "x",
      }).ok
    ).toBe(false);
  });

  it("resolveUserChoice defaults to Support job 1 Log vs Handoff", () => {
    const choice = resolveUserChoice({
      question: "How should we handle this bug?",
    });
    expect(choice.ok).toBe(true);
    if (!choice.ok || choice.uiAction.type !== "guide_choice") return;
    expect(choice.uiAction.options.map((o) => o.id)).toEqual(
      SUPPORT_JOB1_OPTIONS.map((o) => o.id)
    );
  });

  it("resolveUserChoice accepts custom options and rejects empty question", () => {
    expect(resolveUserChoice({ question: "  " }).ok).toBe(false);
    const custom = resolveUserChoice({
      question: "Continue?",
      options: [
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ],
    });
    expect(custom.ok).toBe(true);
    if (!custom.ok || custom.uiAction.type !== "guide_choice") return;
    expect(custom.uiAction.options).toEqual([
      { id: "a", label: "A" },
      { id: "b", label: "B" },
    ]);
  });
});
