import { describe, expect, it } from "vitest";
import {
  canvasStageForSurfaceTab,
  defaultTitleForCanvasKind,
  isCanvasStageKind,
  isCanvasStageSurfaceTab,
} from "../canvas-stage-surfaces";

describe("canvas-stage-surfaces", () => {
  it("maps Write and Browser shell tabs into Canvas kinds", () => {
    expect(isCanvasStageSurfaceTab("write")).toBe(true);
    expect(isCanvasStageSurfaceTab("browser")).toBe(true);
    expect(isCanvasStageSurfaceTab("marketplace")).toBe(false);
    expect(canvasStageForSurfaceTab("write")).toEqual({
      kind: "write",
      title: "Write",
    });
    expect(canvasStageForSurfaceTab("browser")).toEqual({
      kind: "browser",
      title: "Browser",
    });
    expect(canvasStageForSurfaceTab("records")).toBeNull();
  });

  it("labels stage kinds for Canvas tabs", () => {
    expect(isCanvasStageKind("terminal")).toBe(true);
    expect(isCanvasStageKind("image")).toBe(false);
    expect(defaultTitleForCanvasKind("computer")).toBe("Computer");
    expect(defaultTitleForCanvasKind("audio")).toBe("Untitled");
  });
});
