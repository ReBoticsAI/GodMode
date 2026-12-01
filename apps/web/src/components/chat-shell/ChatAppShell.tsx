import { useEffect, useRef } from "react";
import { PanelLeftIcon, PanelRightIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModeToggle } from "@/components/ModeToggle";
import { IntelligencePanel } from "@/components/intelligence/IntelligencePanel";
import { useIntelligence } from "@/lib/intelligence-context";
import { passengerBannerText } from "@/lib/passenger-mode";
import { useShellPortrait } from "@/hooks/use-shell-aspect";
import { useTenant } from "@/lib/tenant-context";
import { cn } from "@/lib/utils";
import { isVisitorUser } from "@/lib/visitor-capabilities";
import { ChatAccountMenu } from "./ChatAccountMenu";
import { NotificationBellButton } from "./NotificationBellButton";
import { ChatShellDrawer } from "./ChatShellDrawer";
import { ChatShellSurfaceHost } from "./ChatShellSurfaceHost";
import {
  ChatShellChromeProvider,
  useChatShellChrome,
} from "./chat-shell-chrome-context";
import {
  CollaborationCanvasProvider,
  useOptionalCollaborationCanvas,
  type CollaborationCanvasKind,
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
    const onTerminal = (ev: Event) => {
      const detail = (ev as CustomEvent<{ sessionId?: string | null }>).detail;
      canvas.openCanvas({
        kind: "terminal",
        title: "Terminal",
        sessionId: detail?.sessionId ?? null,
      });
    };
    const onCanvas = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{ kind?: CollaborationCanvasKind }>
      ).detail;
      if (detail?.kind) {
        canvas.openCanvas({
          kind: detail.kind,
          title: detail.kind === "write" ? "Write" : undefined,
        });
        return;
      }
      canvas.openCanvas();
    };
    window.addEventListener("godmode:open-browser-canvas", onBrowser);
    window.addEventListener("godmode:open-computer-canvas", onComputer);
    window.addEventListener("godmode:open-terminal-canvas", onTerminal);
    window.addEventListener("godmode:open-canvas", onCanvas);
    return () => {
      window.removeEventListener("godmode:open-browser-canvas", onBrowser);
      window.removeEventListener("godmode:open-computer-canvas", onComputer);
      window.removeEventListener("godmode:open-terminal-canvas", onTerminal);
      window.removeEventListener("godmode:open-canvas", onCanvas);
    };
  }, [canvas]);

  return null;
}

function PassengerBanner() {
  const { passengerMode, setPassengerMode, activeAgentId, chatTarget } =
    useIntelligence();
  if (!passengerMode) return null;
  const agentLabel =
    chatTarget.kind === "agent"
      ? chatTarget.agentId === "intelligence"
        ? "Intelligence"
        : chatTarget.agentId
      : activeAgentId === "intelligence"
        ? "Intelligence"
        : activeAgentId;
  return (
    <div
      className="flex shrink-0 items-center gap-2 border-b bg-primary/10 px-3 py-1.5 text-xs text-foreground"
      role="status"
      aria-live="polite"
    >
      <span className="min-w-0 flex-1">{passengerBannerText(agentLabel)}</span>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label="Turn off Passenger"
        onClick={() => setPassengerMode(false)}
      >
        <XIcon />
      </Button>
    </div>
  );
}

function ShellHeader() {
  const { directoryOpen, toggleDirectory, drawerOpen, toggleDrawer } =
    useChatShellChrome();
  const { user } = useTenant();
  const isVisitor = isVisitorUser(user);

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
        {!isVisitor ? <NotificationBellButton /> : null}
        <ChatAccountMenu />
        {!isVisitor ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={
              drawerOpen ? "Close right sidebar" : "Open right sidebar"
            }
            aria-expanded={drawerOpen}
            aria-pressed={drawerOpen}
            onClick={toggleDrawer}
          >
            <PanelRightIcon />
          </Button>
        ) : null}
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
 * shared by dynamic pages, Canvas, and Apps (no stacked sidebars).
 */
export function ChatAppShell() {
  const {
    setPanelOpen,
    setPanelMinimized,
    setPanelMaximized,
    setChatTarget,
    activeAgentId,
  } = useIntelligence();
  const { user, authenticated } = useTenant();
  const landingApplied = useRef(false);

  useEffect(() => {
    setPanelOpen(true);
    setPanelMinimized(false);
    setPanelMaximized(false);
  }, [setPanelOpen, setPanelMinimized, setPanelMaximized]);

  // Signed-in users land on their Digital You persona. A URL agent choice or
  // a previously selected agent wins so deep-route reloads keep that scope.
  useEffect(() => {
    if (landingApplied.current) return;
    if (isVisitorUser(user) || user?.temporary === true) {
      landingApplied.current = true;
      return;
    }
    // A URL agent choice is deliberate and wins over the Digital You default.
    if (new URLSearchParams(window.location.search).get("agent")?.trim()) {
      landingApplied.current = true;
      return;
    }
    const personaAgentId = user?.id ? `user-${user.id}` : null;
    if (
      personaAgentId &&
      activeAgentId &&
      activeAgentId !== "intelligence" &&
      activeAgentId !== personaAgentId
    ) {
      landingApplied.current = true;
      return;
    }
    if (authenticated && personaAgentId) {
      landingApplied.current = true;
      setChatTarget({ kind: "agent", agentId: personaAgentId });
    }
  }, [activeAgentId, authenticated, setChatTarget, user]);

  return (
    <ChatShellChromeProvider>
      <CollaborationCanvasProvider>
        <CanvasStageEventBridge />
        <div className="flex h-dvh w-full min-w-0 flex-col bg-background">
          <ShellHeader />
          <PassengerBanner />
          <ShellBody />
          <ChatShellSurfaceHost />
        </div>
      </CollaborationCanvasProvider>
    </ChatShellChromeProvider>
  );
}
