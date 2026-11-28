import { useEffect } from "react";
import { PanelLeftIcon, PanelRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModeToggle } from "@/components/ModeToggle";
import { IntelligencePanel } from "@/components/intelligence/IntelligencePanel";
import { useIntelligence } from "@/lib/intelligence-context";
import { useShellPortrait } from "@/hooks/use-shell-aspect";
import { cn } from "@/lib/utils";
import { ChatAccountMenu } from "./ChatAccountMenu";
import { ChatAppsMenu } from "./ChatAppsMenu";
import { ChatShellDrawer } from "./ChatShellDrawer";
import { ChatShellSurfaceHost } from "./ChatShellSurfaceHost";
import {
  ChatShellChromeProvider,
  useChatShellChrome,
} from "./chat-shell-chrome-context";
import {
  CollaborationCanvasProvider,
  useOptionalCollaborationCanvas,
} from "./collaboration-canvas-context";

function CanvasStageEventBridge() {
  const canvas = useOptionalCollaborationCanvas();

  useEffect(() => {
    if (!canvas) return;
    const onBrowser = (ev: Event) => {
      const detail = (ev as CustomEvent<{ sessionId?: string | null }>).detail;
      canvas.openCanvas({
        kind: "browser",
        title: "Browser",
        sessionId: detail?.sessionId ?? null,
      });
    };
    const onComputer = (ev: Event) => {
      const detail = (ev as CustomEvent<{ sessionId?: string | null }>).detail;
      canvas.openCanvas({
        kind: "computer",
        title: "Computer",
        sessionId: detail?.sessionId ?? null,
      });
    };
    window.addEventListener("godmode:open-browser-canvas", onBrowser);
    window.addEventListener("godmode:open-computer-canvas", onComputer);
    return () => {
      window.removeEventListener("godmode:open-browser-canvas", onBrowser);
      window.removeEventListener("godmode:open-computer-canvas", onComputer);
    };
  }, [canvas]);

  return null;
}

function ShellHeader() {
  const {
    directoryOpen,
    toggleDirectory,
    drawerOpen,
    toggleContext,
    contextOpen,
  } = useChatShellChrome();

  return (
    <header className="flex h-12 w-full shrink-0 items-center gap-2 border-b px-3">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Open directory"
        aria-expanded={directoryOpen}
        aria-pressed={directoryOpen}
        onClick={toggleDirectory}
      >
        <PanelLeftIcon />
      </Button>
      <span className="font-heading text-sm tracking-tight">GodMode</span>
      <div className="ml-auto flex items-center gap-2">
        <ModeToggle size="icon" />
        <ChatAppsMenu />
        <ChatAccountMenu />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Open context"
          aria-expanded={contextOpen}
          aria-pressed={drawerOpen && contextOpen}
          onClick={toggleContext}
        >
          <PanelRightIcon />
        </Button>
      </div>
    </header>
  );
}

const DRAWER_WIDTH_CLASS: Record<25 | 50 | 75, string> = {
  25: "w-1/4",
  50: "w-1/2",
  75: "w-3/4",
};

function ShellBody() {
  const portrait = useShellPortrait();
  const { drawerOpen, drawerWidthPercent } = useChatShellChrome();

  return (
    <div
      className={cn(
        "flex min-h-0 w-full flex-1 overflow-hidden",
        drawerOpen && portrait ? "flex-col" : "flex-row"
      )}
    >
      {drawerOpen && portrait ? (
        <ChatShellDrawer className="min-h-0 flex-1 border-b" />
      ) : null}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <IntelligencePanel layout="shell" />
      </div>
      {drawerOpen && !portrait ? (
        <ChatShellDrawer
          className={cn(
            "min-h-0 min-w-[16rem] shrink-0 border-l",
            DRAWER_WIDTH_CLASS[drawerWidthPercent]
          )}
        />
      ) : null}
    </div>
  );
}

/**
 * Chat-first signed-in home: brand header, chat, and one aspect-aware drawer
 * shared by Context, Canvas, and Apps (no stacked sidebars).
 */
export function ChatAppShell() {
  const { setPanelOpen, setPanelMinimized, setPanelMaximized } =
    useIntelligence();

  useEffect(() => {
    setPanelOpen(true);
    setPanelMinimized(false);
    setPanelMaximized(false);
  }, [setPanelOpen, setPanelMinimized, setPanelMaximized]);

  return (
    <ChatShellChromeProvider>
      <CollaborationCanvasProvider>
        <CanvasStageEventBridge />
        <div className="flex h-dvh w-full min-w-0 flex-col bg-background">
          <ShellHeader />
          <ShellBody />
          <ChatShellSurfaceHost />
        </div>
      </CollaborationCanvasProvider>
    </ChatShellChromeProvider>
  );
}
