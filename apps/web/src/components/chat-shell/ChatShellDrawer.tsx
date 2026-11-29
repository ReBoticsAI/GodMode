import { Columns2Icon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PublicResourcePanel } from "@/components/directory/PublicResourcePanel";
import { useShellPortrait } from "@/hooks/use-shell-aspect";
import { flattenStructureNodes } from "@/lib/structure-adapters";
import { useIntelligence } from "@/lib/intelligence-context";
import { resourceLabelForId } from "@/lib/public-resources";
import { shellResourceTarget } from "@/lib/shell-resources";
import { useStructure } from "@/lib/structure-context";
import { useTenant } from "@/lib/tenant-context";
import { cn } from "@/lib/utils";
import { isVisitorUser } from "@/lib/visitor-capabilities";
import {
  isShellDrawerPage,
  useChatShellChrome,
  type ShellDrawerOccupant,
} from "./chat-shell-chrome-context";
import { ChatCollaborationCanvas } from "./ChatCollaborationCanvas";
import { ChatContextPanel } from "./ChatContextRail";
import {
  ChatShellAppBody,
  openChatShellSurface,
  openDashboardShellSurface,
} from "./ChatShellSurfaceHost";
import { DashboardPanel } from "./DashboardPanel";
import { useCollaborationCanvas } from "./collaboration-canvas-context";

type DrawerTab = "page" | "context" | "canvas";

function occupantTitle(occupant: ShellDrawerOccupant | null): string {
  if (!occupant) return "Workspace";
  switch (occupant.kind) {
    case "context":
      return "Context";
    case "canvas":
      return "Canvas";
    case "dashboard":
      return "Dashboard";
    case "app":
      return occupant.app.surface.authLabel;
    case "public-resource":
      return resourceLabelForId(occupant.resourceId);
  }
}

/**
 * Single secondary pane. The page/context/canvas tab strip mirrors the Profile
 * area while keeping the original header width controls.
 */
export function ChatShellDrawer({ className }: { className?: string }) {
  const {
    drawer,
    pageDrawer,
    closeDrawer,
    drawerWidthPercent,
    cycleDrawerWidth,
    openPageDrawer,
    openContextDrawer,
    openCanvasDrawer,
    openPublicResourceDrawer,
  } = useChatShellChrome();
  const { closeCanvas } = useCollaborationCanvas();
  const { nodes } = useStructure();
  const { setChatTarget } = useIntelligence();
  const { user } = useTenant();
  const portrait = useShellPortrait();
  const isVisitor = isVisitorUser(user);

  if (!drawer) return null;

  const title = occupantTitle(drawer);
  const pageOccupant = isShellDrawerPage(drawer) ? drawer : pageDrawer;
  const pageTitle = occupantTitle(pageOccupant);
  const activeTab: DrawerTab =
    drawer.kind === "context"
      ? "context"
      : drawer.kind === "canvas"
        ? "canvas"
        : "page";

  const onClose = () => {
    if (drawer.kind === "canvas") {
      closeCanvas();
    }
    closeDrawer();
  };

  const openResourceById = (nodeId: string) => {
    const node = flattenStructureNodes(nodes).find((n) => n.id === nodeId);
    if (!node) return;
    const target = shellResourceTarget(node);
    if (!target) return;
    if (target.kind === "dashboard") {
      openDashboardShellSurface();
    } else if (target.kind === "surface") {
      openChatShellSurface({
        tab: target.surface.tab,
        detail: target.surface.detail,
      });
    } else if (target.kind === "agent") {
      setChatTarget({ kind: "agent", agentId: target.agentId });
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
      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          const next = value as DrawerTab;
          if (next === "context") openContextDrawer();
          else if (next === "canvas") openCanvasDrawer();
          else openPageDrawer(pageOccupant);
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        <TabsList
          variant="line"
          className="h-auto w-full min-w-0 flex-nowrap justify-start overflow-x-auto overflow-y-hidden px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <TabsTrigger value="page" className="text-xs">
            {pageTitle}
          </TabsTrigger>
          {!isVisitor ? (
            <>
              <TabsTrigger value="context" className="text-xs">
                Context
              </TabsTrigger>
              <TabsTrigger value="canvas" className="text-xs">
                Canvas
              </TabsTrigger>
            </>
          ) : null}
        </TabsList>
        <TabsContent
          value="page"
          className="m-0 flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          {pageOccupant.kind === "dashboard" ? (
            <DashboardPanel
              onOpenResource={openResourceById}
              onSelectAgent={(agentId) =>
                setChatTarget({ kind: "agent", agentId })
              }
            />
          ) : null}
          {pageOccupant.kind === "app" ? (
            <ChatShellAppBody surface={pageOccupant.app.surface} />
          ) : null}
          {pageOccupant.kind === "public-resource" ? (
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-5 py-4">
              <PublicResourcePanel
                resourceId={pageOccupant.resourceId}
                onOpenResource={openPublicResourceDrawer}
              />
            </div>
          ) : null}
        </TabsContent>
        {!isVisitor ? (
          <TabsContent
            value="context"
            className="m-0 flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <ChatContextPanel embedded />
          </TabsContent>
        ) : null}
        {!isVisitor ? (
          <TabsContent
            value="canvas"
            className="m-0 flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <ChatCollaborationCanvas embedded />
          </TabsContent>
        ) : null}
      </Tabs>
    </aside>
  );
}
