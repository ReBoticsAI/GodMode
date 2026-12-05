/** Canvas kinds used by the right-sidebar stage strip. */
export type CanvasStageKind = "write" | "browser" | "computer" | "terminal";

/** Shell drawer tabs that belong in Canvas, not the page Apps surface. */
export const CANVAS_STAGE_SURFACE_TABS = {
  write: { kind: "write", title: "Write" },
  browser: { kind: "browser", title: "Browser" },
} as const satisfies Record<string, { kind: CanvasStageKind; title: string }>;

export type CanvasStageSurfaceTab = keyof typeof CANVAS_STAGE_SURFACE_TABS;

export function isCanvasStageSurfaceTab(
  tab: string
): tab is CanvasStageSurfaceTab {
  return Object.prototype.hasOwnProperty.call(CANVAS_STAGE_SURFACE_TABS, tab);
}

export function canvasStageForSurfaceTab(tab: string): {
  kind: CanvasStageKind;
  title: string;
} | null {
  if (!isCanvasStageSurfaceTab(tab)) return null;
  return CANVAS_STAGE_SURFACE_TABS[tab];
}

/** Stage kinds that reuse one Canvas tab per kind (and optional session). */
export const CANVAS_STAGE_KINDS = [
  "write",
  "browser",
  "computer",
  "terminal",
] as const satisfies readonly CanvasStageKind[];

export function isCanvasStageKind(kind: string): kind is CanvasStageKind {
  return (CANVAS_STAGE_KINDS as readonly string[]).includes(kind);
}

export function defaultTitleForCanvasKind(kind: string): string {
  switch (kind) {
    case "write":
      return "Write";
    case "browser":
      return "Browser";
    case "computer":
      return "Computer";
    case "terminal":
      return "Terminal";
    default:
      return "Untitled";
  }
}
