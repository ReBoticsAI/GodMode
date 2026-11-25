import {
  AppWindowIcon,
  CodeIcon,
  FileTextIcon,
  GlobeIcon,
  ImageIcon,
  MonitorIcon,
  MusicIcon,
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
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  useCollaborationCanvas,
  type CollaborationCanvasKind,
} from "./collaboration-canvas-context";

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
    hint: "Shared browser use sessions land here.",
  },
  {
    id: "computer",
    label: "Computer",
    icon: MonitorIcon,
    hint: "Computer-use sessions and desktop captures.",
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
 * Gemini-style collaboration canvas: documents, code, media, browser/computer use.
 * Opens beside chat when the user or agent needs a shared working surface.
 */
export function ChatCollaborationCanvas({ className }: { className?: string }) {
  const { canvas, closeCanvas, setCanvasKind, setCanvasTitle } =
    useCollaborationCanvas();

  if (!canvas.open) return null;

  return (
    <aside
      className={cn(
        "flex h-full min-h-0 w-full min-w-0 flex-col border-l bg-background lg:w-[min(42%,28rem)] lg:shrink-0",
        className
      )}
      aria-label="Collaboration canvas"
    >
      <div className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
        <AppWindowIcon className="size-4 text-muted-foreground" />
        <Input
          value={canvas.title}
          onChange={(e) => setCanvasTitle(e.target.value)}
          aria-label="Canvas title"
          className="h-8 min-w-0 flex-1 border-0 bg-transparent px-1 shadow-none focus-visible:ring-0"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Close canvas"
          onClick={closeCanvas}
        >
          <XIcon />
        </Button>
      </div>
      <Tabs
        value={canvas.kind}
        onValueChange={(v) => setCanvasKind(v as CollaborationCanvasKind)}
        className="shrink-0"
      >
        <TabsList
          variant="line"
          className="h-auto w-full min-w-0 flex-nowrap justify-start overflow-x-auto px-2"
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
    </aside>
  );
}
