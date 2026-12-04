import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyGuideUiAction,
  guideUiActionFromToolResult,
  listenForPublicResourceOpen,
  playGraphTour,
} from "../guide-ui-action";
import { PHONE_OPEN_SURFACE_REQUEST_EVENT } from "../phone-surface-stack";

const toastMessage = vi.fn();

vi.mock("sonner", () => ({
  toast: { message: (...args: unknown[]) => toastMessage(...args) },
}));

vi.mock("../graph-phone-shell", () => ({
  isPhoneViewport: vi.fn(() => false),
}));

import { isPhoneViewport } from "../graph-phone-shell";

beforeEach(() => {
  toastMessage.mockReset();
  vi.mocked(isPhoneViewport).mockReturnValue(false);
});

describe("guideUiActionFromToolResult", () => {
  it("reads open_surface actions", () => {
    expect(
      guideUiActionFromToolResult({
        ok: true,
        uiAction: {
          type: "open_surface",
          tab: "platform-vault",
          vault: "inference",
          sub: "godmode",
          label: "GodMode Inference",
        },
      })
    ).toEqual({
      type: "open_surface",
      tab: "platform-vault",
      vault: "inference",
      sub: "godmode",
      label: "GodMode Inference",
    });
  });

  it("reads focus_node actions", () => {
    expect(
      guideUiActionFromToolResult({
        uiAction: { type: "focus_node", nodeId: "hub:you", label: "You" },
      })
    ).toEqual({ type: "focus_node", nodeId: "hub:you", label: "You" });
  });

  it("reads guide choice buttons", () => {
    expect(
      guideUiActionFromToolResult({
        uiAction: {
          type: "guide_choice",
          question: "How do you want to move forward?",
          why: "Local with Inference stays on your computer.",
          options: [{ id: "download", label: "Download for my computer" }],
        },
      })
    ).toEqual({
      type: "guide_choice",
      question: "How do you want to move forward?",
      why: "Local with Inference stays on your computer.",
      options: [{ id: "download", label: "Download for my computer" }],
    });
  });

  it("reads user_secure_capture actions", () => {
    expect(
      guideUiActionFromToolResult({
        uiAction: {
          type: "user_secure_capture",
          reason: "Verify email on OpenRouter",
          blockerKind: "email_verify",
          surface: "browser",
          sessionId: "sess-9",
          fields: [],
          choices: [{ id: "human_finished", label: "I finished this step" }],
        },
      })
    ).toEqual({
      type: "user_secure_capture",
      reason: "Verify email on OpenRouter",
      blockerKind: "email_verify",
      surface: "browser",
      sessionId: "sess-9",
      fields: [],
      choices: [{ id: "human_finished", label: "I finished this step" }],
    });
  });

  it("reads a graph tour", () => {
    expect(
      guideUiActionFromToolResult({
        uiAction: {
          type: "graph_tour",
          dwellMs: 10000,
          stops: [
            { nodeId: "hub:you", label: "You", say: "This is you." },
            { nodeId: "hub:wiki", label: "Wiki", say: "Pages live here." },
          ],
        },
      })
    ).toEqual({
      type: "graph_tour",
      dwellMs: 10000,
      stops: [
        { nodeId: "hub:you", label: "You", say: "This is you." },
        { nodeId: "hub:wiki", label: "Wiki", say: "Pages live here." },
      ],
    });
  });

  it("ignores malformed payloads", () => {
    expect(guideUiActionFromToolResult(null)).toBeNull();
    expect(guideUiActionFromToolResult({ ok: true })).toBeNull();
    expect(
      guideUiActionFromToolResult({ uiAction: { type: "open_surface" } })
    ).toBeNull();
  });
});

describe("applyGuideUiAction", () => {
  it("dispatches platform vault and focus events", () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal("window", { dispatchEvent });
    vi.stubGlobal("queueMicrotask", (fn: () => void) => fn());
    applyGuideUiAction({
      type: "open_surface",
      tab: "platform-vault",
      vault: "inference",
      sub: "godmode",
      label: "GodMode Inference",
    });
    applyGuideUiAction({ type: "focus_node", nodeId: "hub:intelligence" });
    applyGuideUiAction({ type: "open_surface", tab: "chat" });

    const names = dispatchEvent.mock.calls.map(
      (c) => (c[0] as CustomEvent).type
    );
    expect(names).toEqual([
      "godmode:open-platform-vault",
      "godmode:open-intelligence-chat",
      "godmode:focus-graph-node",
      "godmode:open-intelligence-chat",
    ]);
    vi.unstubAllGlobals();
  });

  it("forwards public resource events until unsubscribed", () => {
    const target = new EventTarget();
    vi.stubGlobal("window", {
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
      dispatchEvent: target.dispatchEvent.bind(target),
    });
    const opened: string[] = [];
    const stop = listenForPublicResourceOpen((id) => opened.push(id));
    target.dispatchEvent(
      new CustomEvent("godmode:open-public-resource", {
        detail: { resourceId: "site:pricing" },
      })
    );
    target.dispatchEvent(
      new CustomEvent("godmode:open-public-resource", {
        detail: { resourceId: "  " },
      })
    );
    expect(opened).toEqual(["site:pricing"]);
    stop();
    target.dispatchEvent(
      new CustomEvent("godmode:open-public-resource", {
        detail: { resourceId: "site:features" },
      })
    );
    expect(opened).toEqual(["site:pricing"]);
    vi.unstubAllGlobals();
  });

  it("dispatches secure capture and opens browser canvas", () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal("window", { dispatchEvent });
    applyGuideUiAction({
      type: "user_secure_capture",
      reason: "Finish CAPTCHA",
      blockerKind: "captcha",
      surface: "browser",
      sessionId: "sess-captcha",
      fields: [],
      choices: [{ id: "human_finished", label: "I finished this step" }],
    });
    const names = dispatchEvent.mock.calls.map(
      (c) => (c[0] as CustomEvent).type
    );
    expect(names).toEqual([
      "godmode:secure-capture",
      "godmode:open-browser-canvas",
    ]);
    const detail = (dispatchEvent.mock.calls[0][0] as CustomEvent).detail;
    expect(detail).toMatchObject({
      reason: "Finish CAPTCHA",
      sessionId: "sess-captcha",
    });
    const canvasDetail = (dispatchEvent.mock.calls[1][0] as CustomEvent).detail;
    expect(canvasDetail).toMatchObject({ sessionId: "sess-captcha" });
    // Must not include any secret field values in the event payload shape.
    expect(JSON.stringify(detail)).not.toMatch(/sk-|gsk_|AIza/);
    vi.unstubAllGlobals();
  });

  it("preserves force on explicit open_surface results", () => {
    expect(
      guideUiActionFromToolResult({
        uiAction: {
          type: "open_surface",
          tab: "tasks",
          label: "Tasks",
          force: true,
        },
      })
    ).toEqual({
      type: "open_surface",
      tab: "tasks",
      label: "Tasks",
      force: true,
    });
  });

  it("skips opening floating windows when visual chat is off", () => {
    const dispatchEvent = vi.fn();
    const store: Record<string, string> = { "godmode.visualChat": "0" };
    vi.stubGlobal("window", { dispatchEvent });
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => {
        store[key] = value;
      },
      removeItem: (key: string) => {
        delete store[key];
      },
    });
    applyGuideUiAction({
      type: "open_surface",
      tab: "platform-vault",
      label: "Vault",
    });
    applyGuideUiAction({ type: "focus_node", nodeId: "hub:intelligence" });
    const names = dispatchEvent.mock.calls.map(
      (c) => (c[0] as CustomEvent).type
    );
    expect(names).toEqual(["godmode:focus-graph-node"]);
    vi.unstubAllGlobals();
  });

  it("opens an explicit forced surface even when visual chat is off", () => {
    const dispatchEvent = vi.fn();
    const store: Record<string, string> = { "godmode.visualChat": "0" };
    vi.stubGlobal("window", { dispatchEvent });
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => {
        store[key] = value;
      },
      removeItem: (key: string) => {
        delete store[key];
      },
    });
    applyGuideUiAction({
      type: "open_surface",
      tab: "tasks",
      label: "Tasks",
      force: true,
    });
    const names = dispatchEvent.mock.calls.map(
      (c) => (c[0] as CustomEvent).type
    );
    expect(names).toEqual(["godmode:open-tasks"]);
    vi.unstubAllGlobals();
  });

  it("maps dashboard and Canvas stages to their events", () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal("window", { dispatchEvent });
    applyGuideUiAction({
      type: "open_surface",
      tab: "dashboard",
      label: "Dashboard",
      force: true,
    });
    applyGuideUiAction({
      type: "open_surface",
      tab: "computer",
      label: "Computer",
      force: true,
    });
    applyGuideUiAction({
      type: "open_surface",
      tab: "terminal",
      label: "Terminal",
      force: true,
    });
    applyGuideUiAction({
      type: "open_surface",
      tab: "image",
      label: "Image",
      force: true,
    });
    const names = dispatchEvent.mock.calls.map(
      (c) => (c[0] as CustomEvent).type
    );
    expect(names).toEqual([
      "godmode:open-dashboard",
      "godmode:open-computer-canvas",
      "godmode:open-terminal-canvas",
      "godmode:open-canvas",
    ]);
    const canvasDetail = (dispatchEvent.mock.calls[3][0] as CustomEvent).detail;
    expect(canvasDetail).toEqual({ kind: "image" });
    vi.unstubAllGlobals();
  });

  it("on phone defers open_surface to a tappable toast (no auto open)", () => {
    vi.mocked(isPhoneViewport).mockReturnValue(true);
    const dispatchEvent = vi.fn();
    vi.stubGlobal("window", { dispatchEvent });
    applyGuideUiAction({
      type: "open_surface",
      tab: "platform-vault",
      vault: "inference",
      label: "GodMode Inference",
    });
    expect(dispatchEvent).not.toHaveBeenCalled();
    expect(toastMessage).toHaveBeenCalledWith(
      "Open GodMode Inference?",
      expect.objectContaining({
        action: expect.objectContaining({ label: "Open" }),
      })
    );
    const action = toastMessage.mock.calls[0]?.[1] as {
      action: { onClick: () => void };
    };
    action.action.onClick();
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
    const ev = dispatchEvent.mock.calls[0]?.[0] as CustomEvent;
    expect(ev.type).toBe(PHONE_OPEN_SURFACE_REQUEST_EVENT);
    expect(ev.detail).toMatchObject({
      tab: "platform-vault",
      vault: "inference",
      label: "GodMode Inference",
    });
    vi.unstubAllGlobals();
  });
});

describe("playGraphTour", () => {
  it("explains the first stop now and the next one after 10 seconds", () => {
    vi.useFakeTimers();
    const dispatchEvent = vi.fn();
    vi.stubGlobal("window", {
      dispatchEvent,
      setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
      clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
    });
    playGraphTour(
      [
        { nodeId: "hub:you", label: "You", say: "This is you." },
        { nodeId: "hub:heart", label: "Hub", say: "This is Hub." },
      ],
      10_000
    );
    const typesNow = dispatchEvent.mock.calls.map((c) => (c[0] as CustomEvent).type);
    expect(typesNow).toContain("godmode:focus-graph-node");
    expect(typesNow).toContain("godmode:graph-tour-line");
    const firstFocus = dispatchEvent.mock.calls.find(
      (c) => (c[0] as CustomEvent).type === "godmode:focus-graph-node"
    )?.[0] as CustomEvent<{ nodeId: string; tour: boolean }>;
    expect(firstFocus.detail).toEqual({ nodeId: "hub:you", tour: true });

    vi.advanceTimersByTime(10_000);
    const focuses = dispatchEvent.mock.calls
      .map((c) => c[0] as CustomEvent<{ nodeId?: string }>)
      .filter((event) => event.type === "godmode:focus-graph-node")
      .map((event) => event.detail.nodeId);
    expect(focuses).toEqual(["hub:you", "hub:heart"]);
    expect(
      dispatchEvent.mock.calls.some((c) => (c[0] as CustomEvent).type === "godmode:graph-tour-done")
    ).toBe(false);
    vi.advanceTimersByTime(10_000);
    expect(
      dispatchEvent.mock.calls.some((c) => (c[0] as CustomEvent).type === "godmode:graph-tour-done")
    ).toBe(true);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});
