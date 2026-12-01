import {
  GlobeIcon,
  ImageIcon,
  MonitorIcon,
  MusicIcon,
  PenLineIcon,
  PlusIcon,
  TerminalIcon,
  VideoIcon,
  XIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
    hint: "Watch and take over Agent browser sessions here.",
  },
  {
    id: "computer",
    label: "Computer",
    icon: MonitorIcon,
    hint: "Agent desktop sandbox with noVNC takeover.",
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

/**
 * Collaboration canvas body. When `embedded`, the unified shell drawer owns
 * chrome (title/close); this renders canvas tabs, a kind selector, and body.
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
  const openCanvas = api?.openCanvas ?? (() => undefined);
  const closeTab = api?.closeTab ?? (() => undefined);
  const focusTab = api?.focusTab ?? (() => undefined);
  const setCanvasKind = api?.setCanvasKind ?? (() => undefined);
  const setCanvasTitle = api?.setCanvasTitle ?? (() => undefined);

  if (!embedded && !canvas.open) return null;

  return (
    <div
      className={cn("flex h-full min-h-0 w-full min-w-0 flex-col", className)}
      aria-label="Collaboration canvas"
    >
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

      {tabs.length > 0 ? (
        <div className="flex min-w-0 items-center gap-1 border-b px-2 py-1">
          <div
            className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="tablist"
            aria-label="Canvas tabs"
          >
            {tabs.map((tab) => {
              const active = tab.id === activeTabId;
              return (
                <div
                  key={tab.id}
                  className={cn(
                    "group flex shrink-0 items-center rounded-md border text-xs",
                    active
                      ? "border-border bg-muted text-foreground"
                      : "border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                  )}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className="max-w-40 truncate px-2 py-1 text-left"
                    onClick={() => focusTab(tab.id)}
                    title={tab.title || "Untitled"}
                  >
                    {tab.title || "Untitled"}
                  </button>
                  <button
                    type="button"
                    className="mr-1 rounded-sm p-0.5 opacity-60 hover:bg-background/60 hover:opacity-100"
                    aria-label={`Close ${tab.title || "Untitled"} canvas`}
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(tab.id);
                    }}
                  >
                    <XIcon className="size-3" />
                  </button>
                </div>
              );
            })}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 shrink-0"
            aria-label="New canvas tab"
            onClick={() => openCanvas({ kind: canvas.kind })}
          >
            <PlusIcon className="size-3.5" />
          </Button>
        </div>
      ) : null}

      <Tabs
        value={canvas.kind}
        onValueChange={(v) => setCanvasKind(v as CollaborationCanvasKind)}
        className="shrink-0"
      >
        <TabsList
          variant="line"
          className="h-auto w-full min-w-0 flex-nowrap justify-start overflow-x-auto overflow-y-hidden px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {KINDS.map((k) => (
            <TabsTrigger key={k.id} value={k.id} className="text-xs">
              {k.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <Separator />
      <CanvasBody canvas={canvas} />
    </div>
  );
}
