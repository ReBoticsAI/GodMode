import { useEffect } from "react";
import { PanelLeftIcon, PanelRightIcon } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { IntelligencePanel } from "@/components/intelligence/IntelligencePanel";
import { useIntelligence } from "@/lib/intelligence-context";
import { useTenant } from "@/lib/tenant-context";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { ChatAppsMenu } from "./ChatAppsMenu";
import { ChatCollaborationCanvas } from "./ChatCollaborationCanvas";
import { ChatContextRail } from "./ChatContextRail";
import {
  ChatShellChromeProvider,
  useChatShellChrome,
} from "./chat-shell-chrome-context";
import { CollaborationCanvasProvider } from "./collaboration-canvas-context";

function ShellHeader() {
  const { user } = useTenant();
  const isMobile = useIsMobile();
  const {
    directoryOpen,
    toggleDirectory,
    contextOpen,
    toggleContext,
  } = useChatShellChrome();
  const initials =
    (user?.displayName || user?.email || "U")
      .split(/\s+/)
      .map((p) => p[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "U";

  return (
    <header className="flex h-12 w-full shrink-0 items-center gap-2 border-b px-3">
      {isMobile ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Open directory"
          aria-expanded={directoryOpen}
          onClick={toggleDirectory}
        >
          <PanelLeftIcon />
        </Button>
      ) : null}
      <span className="font-heading text-sm tracking-tight">GodMode</span>
      <div className="ml-auto flex items-center gap-2">
        <ChatAppsMenu />
        <Avatar className="size-7">
          <AvatarFallback className="text-xs">{initials}</AvatarFallback>
        </Avatar>
        {isMobile ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Open context"
            aria-expanded={contextOpen}
            onClick={toggleContext}
          >
            <PanelRightIcon />
          </Button>
        ) : null}
      </div>
    </header>
  );
}

function ShellBody() {
  const isMobile = useIsMobile();

  return (
    <div
      className={cn(
        "flex min-h-0 w-full flex-1",
        isMobile && "flex-col"
      )}
    >
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <IntelligencePanel layout="shell" />
        </div>
      <ChatCollaborationCanvas />
      <ChatContextRail />
    </div>
  );
}

/**
 * Chat-first signed-in home: full-width brand header, then directory + chat +
 * optional collaboration canvas + context rail. Narrow viewports open both
 * rails from title-bar buttons (matched sheet sidebars).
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
    <CollaborationCanvasProvider>
      <ChatShellChromeProvider>
        <div className="flex h-dvh w-full min-w-0 flex-col bg-background">
          <ShellHeader />
          <ShellBody />
        </div>
      </ChatShellChromeProvider>
    </CollaborationCanvasProvider>
  );
}
