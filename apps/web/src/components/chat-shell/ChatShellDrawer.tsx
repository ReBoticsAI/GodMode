import { Columns2Icon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { PublicResourcePanel } from "@/components/directory/PublicResourcePanel";
import { useShellPortrait } from "@/hooks/use-shell-aspect";
import { resourceLabelForId } from "@/lib/public-resources";
import { cn } from "@/lib/utils";
import { useChatShellChrome } from "./chat-shell-chrome-context";
import { ChatCollaborationCanvas } from "./ChatCollaborationCanvas";
import { ChatContextPanel } from "./ChatContextRail";
import { ChatShellAppBody } from "./ChatShellSurfaceHost";
import { useCollaborationCanvas } from "./collaboration-canvas-context";

/**
 * Single secondary pane for Context, Canvas, or Apps. Parent chooses portrait
 * (top) vs landscape (beside chat) placement; this component only fills the slot.
 */
export function ChatShellDrawer({ className }: { className?: string }) {
  const {
    drawer,
    closeDrawer,
    drawerWidthPercent,
    cycleDrawerWidth,
    openPublicResourceDrawer,
  } = useChatShellChrome();
  const { closeCanvas } = useCollaborationCanvas();
  const portrait = useShellPortrait();

  if (!drawer) return null;

  const title =
    drawer.kind === "context"
      ? "Context"
      : drawer.kind === "canvas"
        ? "Canvas"
        : drawer.kind === "public-resource"
          ? resourceLabelForId(drawer.resourceId)
          : drawer.app.surface.authLabel;

  const onClose = () => {
    if (drawer.kind === "canvas") {
      closeCanvas();
    } else {
      closeDrawer();
    }
  };

  return (
    <aside
      className={cn(
        "flex min-h-0 min-w-0 flex-col bg-background",
        className
      )}
      aria-label={title}
    >
      <div className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
        <span className="min-w-0 flex-1 truncate text-sm font-medium">
          {title}
        </span>
        {!portrait ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs tabular-nums"
            aria-label={`Drawer width ${drawerWidthPercent} percent. Click to cycle 25, 50, 75.`}
            title="Cycle drawer width: 25% → 50% → 75%"
            onClick={cycleDrawerWidth}
          >
            <Columns2Icon data-icon="inline-start" />
            {drawerWidthPercent}%
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={`Close ${title}`}
          onClick={onClose}
        >
          <XIcon />
        </Button>
      </div>
      <Separator />
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {drawer.kind === "context" ? (
          <ChatContextPanel embedded />
        ) : null}
        {drawer.kind === "canvas" ? (
          <ChatCollaborationCanvas embedded />
        ) : null}
        {drawer.kind === "app" ? (
          <ChatShellAppBody surface={drawer.app.surface} />
        ) : null}
        {drawer.kind === "public-resource" ? (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-5 py-4">
            <PublicResourcePanel
              resourceId={drawer.resourceId}
              onOpenResource={openPublicResourceDrawer}
            />
          </div>
        ) : null}
      </div>
    </aside>
  );
}
