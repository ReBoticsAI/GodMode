import { createElement, lazy, Suspense, useMemo, type ComponentType } from "react";
import { Columns2Icon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PublicResourcePanel } from "@/components/directory/PublicResourcePanel";
import { useShellPortrait } from "@/hooks/use-shell-aspect";
import { homeLabelFromUser } from "@/components/intelligence/ChatDirectorySidebar";
import type { AgentDrawerSwitchOption } from "@/lib/agent-drawer-switcher";
import { displayNameForAgent } from "@/lib/focus-chrome";
import { useIntelligence } from "@/lib/intelligence-context";
import { pageElementFor } from "@/lib/page-registry";
import { resourceLabelForId } from "@/lib/public-resources";
import {
  personalAgentDrawerSection,
  shellResourceLabel,
  shellResourceTarget,
} from "@/lib/shell-resources";
import { flattenStructureNodes } from "@/lib/structure-adapters";
import { userAgentIdForUser } from "@/lib/structure-agents";
import { useStructure } from "@/lib/structure-context";
import { useTenant } from "@/lib/tenant-context";
import { cn } from "@/lib/utils";
import { isVisitorUser } from "@/lib/visitor-capabilities";
import { webPluginRuntime } from "@/plugins/runtime";
import {
  isShellDrawerPage,
  useChatShellChrome,
  type ShellDrawerAgentOccupant,
  type ShellDrawerOccupant,
} from "./chat-shell-chrome-context";
import { AgentDrawerSwitcher } from "./AgentDrawerSwitcher";
import { ChatCollaborationCanvas } from "./ChatCollaborationCanvas";
import { ConversationMembersPanel } from "./ConversationMembersPanel";
import {
  ChatShellAppBody,
  openChatShellSurface,
  openDashboardShellSurface,
} from "./ChatShellSurfaceHost";
import { DashboardPanel } from "./DashboardPanel";
import { useOptionalCollaborationCanvas } from "./collaboration-canvas-context";
import { ShellPluginPageProvider } from "./shell-plugin-page-context";
import { ShellStructurePage } from "./ShellStructurePage";

const AgentDrawerPanel = lazy(() =>
  import("./AgentDrawerPanel").then((m) => ({ default: m.AgentDrawerPanel }))
);

type DrawerTab = "page" | "agent" | "canvas";

function occupantTitle(occupant: ShellDrawerOccupant | null): string {
  if (!occupant) return "Workspace";
  switch (occupant.kind) {
    case "conversation-members":
      return occupant.label?.trim() || "Members";
    case "canvas":
      return "Canvas";
    case "agent":
      return occupant.label?.trim() || "Agent";
    case "dashboard":
      return "Dashboard";
    case "app":
      return occupant.app.surface.authLabel;
    case "public-resource":
      return resourceLabelForId(occupant.resourceId);
    case "plugin-page":
      return occupant.label?.trim() || "Plugin";
    case "structure":
      return occupant.label?.trim() || "Page";
  }
}

/**
 * Single secondary pane. The page/person-agent/canvas tab strip mirrors the
 * Profile area while keeping the original header width controls.
 */
export function ChatShellDrawer({ className }: { className?: string }) {
  const {
    drawer,
    pageDrawer,
    agentDrawer,
    closeDrawer,
    drawerWidthPercent,
    cycleDrawerWidth,
    openPageDrawer,
    openAgentDrawer,
    openCanvasDrawer,
    openPublicResourceDrawer,
  } = useChatShellChrome();
  const collaborationCanvas = useOptionalCollaborationCanvas();
  const { nodes } = useStructure();
  const { activeAgentId, setActiveAgentId, setChatTarget } = useIntelligence();
  const { user } = useTenant();
  const portrait = useShellPortrait();
  const isVisitor = isVisitorUser(user);
  const homeAgentId =
    !isVisitor && user?.id ? userAgentIdForUser(user.id) : null;
  const homeLabel = homeLabelFromUser(user);
  const flatNodes = useMemo(() => flattenStructureNodes(nodes), [nodes]);
  const fallbackAgentTab = useMemo<ShellDrawerAgentOccupant | null>(() => {
    if (isVisitor || !activeAgentId) return null;
    const node = flatNodes.find((candidate) => {
      const target = shellResourceTarget(candidate);
      return target?.kind === "agent" && target.agentId === activeAgentId;
    });
    const label =
      activeAgentId === homeAgentId
        ? homeLabel
        : node
          ? shellResourceLabel(node, homeLabel)
          : displayNameForAgent(activeAgentId);
    return { kind: "agent", agentId: activeAgentId, label };
  }, [activeAgentId, flatNodes, homeAgentId, homeLabel, isVisitor]);

  if (!drawer) return null;

  const title = occupantTitle(drawer);
  const pageOccupant = isShellDrawerPage(drawer) ? drawer : pageDrawer;
  const pageTitle = occupantTitle(pageOccupant);
  const activeTab: DrawerTab =
    drawer.kind === "agent"
      ? "agent"
      : drawer.kind === "canvas"
        ? "canvas"
        : "page";
  const agentTab =
    drawer.kind === "agent" ? drawer : agentDrawer ?? fallbackAgentTab;

  const switchAgent = (option: AgentDrawerSwitchOption) => {
    setChatTarget({ kind: "agent", agentId: option.id });
    setActiveAgentId(option.id);
    openAgentDrawer(option.id, {
      label: option.label,
      ...(agentTab?.section ? { section: agentTab.section } : {}),
    });
  };

  const onClose = () => {
    if (drawer.kind === "canvas") {
      collaborationCanvas?.closeCanvas();
    }
    closeDrawer();
  };

  const openResourceById = (nodeId: string) => {
    const node = flatNodes.find((n) => n.id === nodeId);
    if (!node) return;
    if (node.kind === "canvas") {
      window.dispatchEvent(new CustomEvent("godmode:open-canvas"));
      return;
    }
    const target = shellResourceTarget(node);
    if (!target) return;
    if (homeAgentId) {
      const section = personalAgentDrawerSection(node);
      if (section) {
        setChatTarget({ kind: "agent", agentId: homeAgentId });
        openAgentDrawer(homeAgentId, { label: homeLabel, section });
        return;
      }
      if (target.kind === "self-agent") {
        setChatTarget({ kind: "agent", agentId: homeAgentId });
        openAgentDrawer(homeAgentId, { label: homeLabel });
        return;
      }
    }
    if (target.kind === "dashboard") {
      openDashboardShellSurface();
    } else if (target.kind === "surface") {
      openChatShellSurface({
        tab: target.surface.tab,
        detail: target.surface.detail,
      });
    } else if (target.kind === "agent") {
      setChatTarget({ kind: "agent", agentId: target.agentId });
      openAgentDrawer(target.agentId, { label: node.label });
    }
  };

  return (
    <aside
      className={cn(
        "flex min-h-0 min-w-0 flex-col bg-card/20",
        className
      )}
      aria-label={title}
    >
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border/70 px-3">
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
          if (next === "agent") {
            if (agentTab) {
              openAgentDrawer(agentTab.agentId, {
                label: agentTab.label,
                section: agentTab.section,
              });
            }
          } else if (next === "canvas") {
            // Seed collaboration state. Chrome-only openCanvasDrawer leaves
            // no active tab and a nested-looking empty Image canvas.
            if (collaborationCanvas) {
              if (collaborationCanvas.tabs.length === 0) {
                collaborationCanvas.openCanvas();
              } else if (collaborationCanvas.activeTabId) {
                collaborationCanvas.focusTab(collaborationCanvas.activeTabId);
              } else {
                collaborationCanvas.focusTab(collaborationCanvas.tabs[0]!.id);
              }
            } else {
              openCanvasDrawer();
            }
          } else openPageDrawer(pageOccupant);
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
              <TabsTrigger
                value="agent"
                className="text-xs"
                disabled={!agentTab}
              >
                Person / Agent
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
          {pageOccupant.kind === "conversation-members" ? (
            <ConversationMembersPanel
              conversationId={pageOccupant.conversationId}
            />
          ) : null}
          {pageOccupant.kind === "dashboard" ? (
            <DashboardPanel
              onOpenResource={openResourceById}
              onSelectAgent={(agentId) => {
                setChatTarget({ kind: "agent", agentId });
                openAgentDrawer(agentId);
              }}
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
          {pageOccupant.kind === "plugin-page" ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
                <ShellPluginPageProvider
                  value={{
                    nodeId: pageOccupant.nodeId,
                    pageKind: pageOccupant.pageKind,
                    path: pageOccupant.path,
                  }}
                >
                  {pageElementFor(pageOccupant.pageKind)}
                </ShellPluginPageProvider>
              </div>
              {(() => {
                const RightSidebar = webPluginRuntime.shellForSidebar(
                  pageOccupant.rightSidebar
                );
                if (!RightSidebar) return null;
                return (
                  <div className="max-h-[40%] min-h-0 shrink-0 overflow-hidden border-t">
                    {createElement(
                      RightSidebar as ComponentType<{ variant?: "panel" }>,
                      { variant: "panel" }
                    )}
                  </div>
                );
              })()}
            </div>
          ) : null}
          {pageOccupant.kind === "structure" ? (
            <ShellStructurePage nodeId={pageOccupant.nodeId} />
          ) : null}
        </TabsContent>
        {!isVisitor ? (
          <TabsContent
            value="agent"
            className="m-0 flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            {agentTab ? (
              <>
                <AgentDrawerSwitcher
                  currentAgentId={agentTab.agentId}
                  homeAgentId={homeAgentId}
                  homeLabel={homeLabel}
                  onSelect={switchAgent}
                />
                <Suspense
                  fallback={
                    <p className="p-4 text-sm text-muted-foreground">
                      Loading agent surfaces…
                    </p>
                  }
                >
                  <AgentDrawerPanel
                    agentId={agentTab.agentId}
                    section={agentTab.section}
                    onSectionChange={(section) =>
                      openAgentDrawer(agentTab.agentId, {
                        label: agentTab.label,
                        section,
                      })
                    }
                  />
                </Suspense>
              </>
            ) : (
              <p className="p-4 text-sm text-muted-foreground">
                Select an agent to open its surfaces.
              </p>
            )}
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
