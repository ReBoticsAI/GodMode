import { describe, expect, it } from "vitest";
import {
  EMPTY_CANVAS_STORE,
  canvasStateFromStore,
  reduceOpenCanvas,
  reduceSetCanvasKind,
  type CollaborationCanvasStore,
} from "@/components/chat-shell/collaboration-canvas-context";

function seededImage(): CollaborationCanvasStore {
  return reduceOpenCanvas(EMPTY_CANVAS_STORE, undefined, () => "tab-image");
}

describe("collaboration canvas store (atomic focus)", () => {
  it("drawer-seeded Image then Write focuses Write, not tabs[0]", () => {
    const image = seededImage();
    expect(canvasStateFromStore(image).kind).toBe("image");
    expect(image.activeTabId).toBe("tab-image");

    const afterWrite = reduceSetCanvasKind(image, "write", () => "tab-write");
    expect(afterWrite.tabs.map((t) => t.kind)).toEqual(["image", "write"]);
    expect(afterWrite.activeTabId).toBe("tab-write");
    expect(canvasStateFromStore(afterWrite).kind).toBe("write");
  });

  it("stage clicks keep focusing the new stage tab (dogfood reverify path)", () => {
    let store = seededImage();
    const stages = ["write", "browser", "terminal", "computer"] as const;
    let n = 0;
    for (const kind of stages) {
      n += 1;
      store = reduceSetCanvasKind(store, kind, () => `tab-${kind}-${n}`);
      expect(store.activeTabId).toBe(`tab-${kind}-${n}`);
      expect(canvasStateFromStore(store).kind).toBe(kind);
      // Image seed remains first but must not win via tabs[0] fallback.
      expect(store.tabs[0]?.kind).toBe("image");
    }
    expect(store.tabs.map((t) => t.kind)).toEqual([
      "image",
      "write",
      "browser",
      "terminal",
      "computer",
    ]);
  });

  it("reopening an existing stage kind focuses that tab", () => {
    let store = seededImage();
    store = reduceSetCanvasKind(store, "browser", () => "tab-browser");
    store = reduceSetCanvasKind(store, "write", () => "tab-write");
    store = reduceSetCanvasKind(store, "browser", () => "tab-browser-2");
    expect(store.tabs.filter((t) => t.kind === "browser")).toHaveLength(1);
    expect(store.activeTabId).toBe("tab-browser");
    expect(canvasStateFromStore(store).kind).toBe("browser");
  });
});
