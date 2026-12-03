import {
  GlobeIcon,
  ImageIcon,
  MonitorIcon,
  MusicIcon,
  PenLineIcon,
  TerminalIcon,
  VideoIcon,
  XIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/components/ui/toggle-group";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { cn } from "@/lib/utils";
import { lazy, Suspense } from "react";
import {
  useOptionalCollaborationCanvas,
  type CollaborationCanvasKind,
  type CollaborationCanvasState,
  type CollaborationCanvasTab,
} from "./collaboration-canvas-context";

const BrowserStagePage = lazy(() => import("@/pages/browser/BrowserStagePage"));
const ComputerStagePanel = lazy(() =>
  import("./ComputerStagePanel").then((m) => ({ default: m.ComputerStagePanel }))
);
const CodingTerminalPanel = lazy(() =>
  import("@/pages/coding/CodingTerminalPanel").then((m) => ({
    default: m.CodingTerminalPanel,
  }))
);
const CodingWorkspacePage = lazy(
  () => import("@/pages/coding/CodingWorkspacePage")
);

const KINDS: Array<{
  id: CollaborationCanvasKind;
  label: string;
  icon: typeof ImageIcon;
  hint: string;
}> = [
  {
    id: "write",
    label: "Write",
    icon: PenLineIcon,
    hint: "Browse and edit files in the active coding workspace.",
  },
  {
    id: "image",
    label: "Image",
    icon: ImageIcon,
    hint: "Review and annotate generated or uploaded images.",
  },
  {
    id: "video",
    label: "Video",
    icon: VideoIcon,
    hint: "Storyboard and review video outputs.",
  },
  {
    id: "audio",
    label: "Audio",
    icon: MusicIcon,
    hint: "Transcripts, voice notes, and audio drafts.",
  },
  {
    id: "browser",
    label: "Browser",
    icon: GlobeIcon,
    hint: "Watch or Drive Agent browser sessions here.",
  },
  {
    id: "computer",
    label: "Computer",
    icon: MonitorIcon,
    hint: "Agent desktop sandbox. Watch with noVNC, or Drive it yourself.",
  },
  {
    id: "terminal",
    label: "Terminal",
    icon: TerminalIcon,
    hint: "Shared PTY sessions for you and the agent.",
  },
];

function CanvasBody({ canvas }: { canvas: CollaborationCanvasState }) {
  const meta = KINDS.find((k) => k.id === canvas.kind) ?? KINDS[0];
  const Icon = meta.icon;

  if (canvas.kind === "image" && canvas.body.startsWith("data:image")) {
    return (
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex items-center justify-center p-4">
          <img
            src={canvas.body}
            alt={canvas.title}
            className="max-h-[70vh] max-w-full rounded-md border object-contain"
          />
        </div>
      </ScrollArea>
    );
  }

  if (canvas.kind === "write") {
    return (
      <Suspense
        fallback={
          <p className="p-4 text-sm text-muted-foreground">Loading Write…</p>
        }
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <CodingWorkspacePage embedded />
        </div>
      </Suspense>
    );
  }

  if (canvas.kind === "browser") {
    return (
      <Suspense
        fallback={
          <p className="p-4 text-sm text-muted-foreground">
            Loading Browser stage…
          </p>
        }
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <BrowserStagePage embedded />
        </div>
      </Suspense>
    );
  }

  if (canvas.kind === "computer") {
    return (
      <Suspense
        fallback={
          <p className="p-4 text-sm text-muted-foreground">
            Loading Computer stage…
          </p>
        }
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <ComputerStagePanel sessionId={canvas.sessionId} />
        </div>
      </Suspense>
    );
  }

  if (canvas.kind === "terminal") {
    return (
      <Suspense
        fallback={
          <p className="p-4 text-sm text-muted-foreground">
            Loading Terminal…
          </p>
        }
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <CodingTerminalPanel embedded />
        </div>
      </Suspense>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center p-6">
      <Empty className="border border-dashed">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Icon />
          </EmptyMedia>
          <EmptyTitle>{meta.label} canvas</EmptyTitle>
          <EmptyDescription>{meta.hint}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    </div>
  );
}

function CanvasSessionTabs({
  tabs,
  activeTabId,
  onFocus,
  onClose,
}: {
  tabs: CollaborationCanvasTab[];
  activeTabId: string | null;
  onFocus: (tabId: string) => void;
  onClose: (tabId: string) => void;
}) {
  if (tabs.length === 0) return null;
  return (
    <div
      className="flex shrink-0 items-center gap-1 overflow-x-auto overflow-y-hidden px-2 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      role="tablist"
      aria-label="Canvas sessions"
    >
      {tabs.map((tab) => {
        const active = tab.id === activeTabId;
        const kindLabel =
          KINDS.find((k) => k.id === tab.kind)?.label ?? tab.kind;
        return (
          <div
            key={tab.id}
            className={cn(
              "flex h-7 max-w-[10rem] shrink-0 items-center gap-0.5 rounded-lg border px-1.5 text-xs",
              active
                ? "border-border/70 bg-card/70 text-foreground"
                : "border-transparent bg-transparent text-muted-foreground hover:bg-muted/60"
            )}
          >
            <button
              type="button"
              role="tab"
              aria-selected={active}
              className="min-w-0 flex-1 truncate text-left"
              onClick={() => onFocus(tab.id)}
              title={`${kindLabel}: ${tab.title}`}
            >
              {tab.title || kindLabel}
            </button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="size-5 shrink-0"
              aria-label={`Close ${tab.title || kindLabel}`}
              onClick={(e) => {
                e.stopPropagation();
                onClose(tab.id);
              }}
            >
              <XIcon />
            </Button>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Collaboration canvas body. When `embedded`, the unified shell drawer owns
 * chrome (title/close); this renders session tabs, kind strip, and body.
 */
export function ChatCollaborationCanvas({
  className,
  embedded = false,
}: {
  className?: string;
  embedded?: boolean;
}) {
  const api = useOptionalCollaborationCanvas();
  const canvas: CollaborationCanvasState = api?.canvas ?? {
    open: true,
    kind: "image",
    title: "Canvas",
    body: "",
    sessionId: null,
  };
  const tabs = api?.tabs ?? [];
  const activeTabId = api?.activeTabId ?? null;
  const setCanvasKind = api?.setCanvasKind ?? (() => undefined);
  const setCanvasTitle = api?.setCanvasTitle ?? (() => undefined);
  const focusTab = api?.focusTab ?? (() => undefined);
  const closeTab = api?.closeTab ?? (() => undefined);

  if (!embedded && !canvas.open) return null;

  return (
    <div
      className={cn("flex h-full min-h-0 w-full min-w-0 flex-col", className)}
      aria-label="Collaboration canvas"
    >
      <CanvasSessionTabs
        tabs={tabs}
        activeTabId={activeTabId}
        onFocus={focusTab}
        onClose={closeTab}
      />
      {!embedded ? (
        <div className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
          <Input
            value={canvas.title}
            onChange={(e) => setCanvasTitle(e.target.value)}
            aria-label="Canvas title"
            className="h-8 min-w-0 flex-1 border-0 bg-transparent px-1 shadow-none focus-visible:ring-0"
          />
        </div>
      ) : (
        <div className="flex shrink-0 items-center gap-2 px-3 pt-2">
          <Input
            value={canvas.title}
            onChange={(e) => setCanvasTitle(e.target.value)}
            aria-label="Canvas title"
            className="h-8 min-w-0 flex-1"
          />
        </div>
      )}
      {/*
        Kind strip must not nest Base UI Tabs inside the drawer Tabs.
        Nested Tab triggers register with the parent root, so clicks never
        change canvas.kind (dogfood P1: stuck on Image after drawer open).
      */}
      <ToggleGroup
        value={[canvas.kind]}
        onValueChange={(next) => {
          const value = Array.isArray(next) ? next[0] : next;
          if (typeof value === "string" && value.length > 0) {
            setCanvasKind(value as CollaborationCanvasKind);
          }
        }}
        variant="outline"
        size="sm"
        spacing={0}
        className="h-auto w-full min-w-0 flex-nowrap justify-start overflow-x-auto overflow-y-hidden rounded-none border-0 px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        aria-label="Canvas kind"
      >
        {KINDS.map((k) => (
          <ToggleGroupItem key={k.id} value={k.id} className="text-xs">
            {k.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Separator />
      <CanvasBody
        key={`${canvas.kind}:${canvas.sessionId ?? ""}`}
        canvas={canvas}
      />
    </div>
  );
}
