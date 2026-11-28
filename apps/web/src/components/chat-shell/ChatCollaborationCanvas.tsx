import {
  CodeIcon,
  FileTextIcon,
  GlobeIcon,
  ImageIcon,
  MonitorIcon,
  MusicIcon,
  TerminalIcon,
  VideoIcon,
} from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { lazy, Suspense } from "react";
import {
  useCollaborationCanvas,
  type CollaborationCanvasKind,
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

const KINDS: Array<{
  id: CollaborationCanvasKind;
  label: string;
  icon: typeof FileTextIcon;
  hint: string;
}> = [
  {
    id: "document",
    label: "Document",
    icon: FileTextIcon,
    hint: "Draft and edit docs with the agent.",
  },
  {
    id: "code",
    label: "Code",
    icon: CodeIcon,
    hint: "Collaborate on code snippets and patches.",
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

function CanvasBody() {
  const { canvas, setCanvasBody } = useCollaborationCanvas();
  const meta = KINDS.find((k) => k.id === canvas.kind) ?? KINDS[0];
  const Icon = meta.icon;

  if (canvas.kind === "document" || canvas.kind === "code") {
    return (
      <Textarea
        value={canvas.body}
        onChange={(e) => setCanvasBody(e.target.value)}
        placeholder={
          canvas.kind === "code"
            ? "Paste or generate code here…"
            : "Write with the agent here…"
        }
        className={cn(
          "min-h-0 flex-1 resize-none rounded-none border-0 bg-transparent p-4 shadow-none focus-visible:ring-0",
          canvas.kind === "code" && "font-mono text-xs"
        )}
      />
    );
  }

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
 * chrome (title/close); this renders kind tabs + body only.
 */
export function ChatCollaborationCanvas({
  className,
  embedded = false,
}: {
  className?: string;
  embedded?: boolean;
}) {
  const { canvas, setCanvasKind, setCanvasTitle } = useCollaborationCanvas();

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
      <CanvasBody />
    </div>
  );
}
