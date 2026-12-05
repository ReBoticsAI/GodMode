import { Fragment, useEffect, useRef, useState } from "react";
import {
  CheckIcon,
  CircleIcon,
  ExternalLinkIcon,
  Loader2Icon,
  ShieldAlertIcon,
  TerminalIcon,
  XIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CodeBlock, CodeBlockContent } from "@/components/ui/code-block";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
import { fetchAiArtifact } from "@/api";
import { ChatAttachmentImage } from "@/components/intelligence/ChatAttachmentLightbox";
import { useIntelligence } from "@/lib/intelligence-context";
import { Markdown } from "./Markdown";
import {
  prettifyToolName,
  displayTodoItems,
  type KanbanTodoCard,
  type MsgPart,
  type TodoItem,
} from "./chat-parts";
import { collectIsolationBadgeLabels } from "./isolation-badges";

type ToolScreenshotRef = {
  artifactId?: string;
  name?: string;
  mimeType?: string;
  dataBase64?: string;
  dataUrl?: string;
};

function extractToolScreenshot(result: unknown): ToolScreenshotRef | null {
  if (!result || typeof result !== "object") return null;
  const r = result as Record<string, unknown>;
  const nested =
    r.screenshot && typeof r.screenshot === "object"
      ? (r.screenshot as Record<string, unknown>)
      : null;
  const artifactId = String(
    nested?.artifactId ?? nested?.id ?? r.artifactId ?? ""
  ).trim();
  const mimeType = String(
    nested?.mimeType ?? nested?.mime_type ?? r.mimeType ?? r.mime_type ?? ""
  ).trim();
  const dataBase64 = String(
    nested?.dataBase64 ?? nested?.data_base64 ?? r.dataBase64 ?? ""
  ).trim();
  const dataUrl = String(
    nested?.dataUrl ?? r.dataUrl ?? r.screenshotDataUrl ?? ""
  ).trim();
  const name = String(nested?.name ?? r.name ?? "").trim() || undefined;
  if (artifactId) {
    return {
      artifactId,
      name,
      mimeType: mimeType || "image/jpeg",
    };
  }
  if (dataUrl.startsWith("data:image")) {
    return { dataUrl, name, mimeType: mimeType || undefined };
  }
  if (dataBase64 && dataBase64 !== "[image omitted]") {
    return {
      dataBase64,
      mimeType: mimeType || "image/jpeg",
      name,
    };
  }
  return null;
}

/** Page still as a chat attachment (click → full-size lightbox), not inside the tool card. */
function ChatToolScreenshot({
  toolName,
  result,
}: {
  toolName: string;
  result: unknown;
}) {
  const { activeAgentId } = useIntelligence();
  const shot = extractToolScreenshot(result);
  const [src, setSrc] = useState<string | null>(() => {
    if (!shot) return null;
    if (shot.dataUrl) return shot.dataUrl;
    if (shot.dataBase64 && shot.mimeType) {
      return `data:${shot.mimeType};base64,${shot.dataBase64}`;
    }
    return null;
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!shot?.artifactId) return;
    let cancelled = false;
    setError(null);
    void fetchAiArtifact(shot.artifactId, activeAgentId, true)
      .then((art) => {
        if (cancelled) return;
        const content = String(art.content ?? "").trim();
        if (!content) {
          setError("Screenshot artifact empty");
          return;
        }
        if (content.startsWith("data:image")) {
          setSrc(content);
          return;
        }
        const mime =
          String(art.mime_type ?? shot.mimeType ?? "image/jpeg").trim() ||
          "image/jpeg";
        setSrc(`data:${mime};base64,${content}`);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Could not load screenshot"
        );
      });
    return () => {
      cancelled = true;
    };
  }, [shot?.artifactId, shot?.mimeType, activeAgentId]);

  if (
    !shot ||
    !(
      toolName === "browser_snapshot" ||
      toolName === "browser_screenshot" ||
      toolName === "computer_screenshot"
    )
  ) {
    return null;
  }

  const alt = shot.name ?? "Browser page screenshot";

  return (
    <div className="my-1.5 flex flex-col gap-1">
      {src ? (
        <ChatAttachmentImage
          src={src}
          alt={alt}
          className="max-w-[min(100%,28rem)]"
          thumbClassName="max-h-56 w-full object-contain bg-background"
        />
      ) : error ? (
        <p className="text-[10px] text-muted-foreground">{error}</p>
      ) : (
        <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
          <Loader2Icon className="size-3 animate-spin" />
          Loading screenshot…
        </div>
      )}
    </div>
  );
}

/** Compact isolation badges from coding tool args/results (#166 / #112). */
function IsolationBadges({
  name,
  args,
  result,
}: {
  name: string;
  args: Record<string, unknown>;
  result?: unknown;
}) {
  const badges = collectIsolationBadgeLabels({ name, args, result });
  if (!badges.length) return null;
  return (
    <div className="flex flex-wrap gap-1 px-2 pb-1">
      {badges.map((label) => (
        <Badge
          key={label}
          variant="outline"
          className="h-5 px-1.5 font-mono text-[9px] font-normal"
        >
          {label}
        </Badge>
      ))}
    </div>
  );
}
/** Live-updating "Thought for Ns" reasoning block (Cursor-style). */
function ThinkingPart({
  text,
  startedAt,
  endedAt,
}: {
  text: string;
  startedAt: number;
  endedAt?: number;
}) {
  const active = endedAt == null;
  const [open, setOpen] = useState(active);
  const [, force] = useState(0);
  const wasActive = useRef(active);

  // Tick while actively thinking so the timer counts up.
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => force((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [active]);

  // Auto-collapse once reasoning finishes (only on the active -> done edge).
  useEffect(() => {
    if (wasActive.current && !active) setOpen(false);
    wasActive.current = active;
  }, [active]);

  const seconds = Math.max(
    0,
    Math.round(((endedAt ?? Date.now()) - startedAt) / 1000)
  );
  const label = active
    ? `Thinking${seconds > 0 ? ` ${seconds}s` : "…"}`
    : `Thought for ${seconds}s`;

  const line = (
    <TraceLine status={active ? "running" : undefined}>
      <TraceIcon>
        {active ? (
          <Loader2Icon className="size-3.5 animate-spin" />
        ) : (
          <CheckIcon className="size-3.5" />
        )}
      </TraceIcon>
      <TraceTitle>{label}</TraceTitle>
    </TraceLine>
  );

  return (
    <TraceCollapsible open={open} onOpenChange={setOpen}>
      <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <Markdown content={text} />
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

const TODO_ICON: Record<TodoItem["status"], React.ReactNode> = {
  completed: <CheckIcon className="size-3.5 text-emerald-500" />,
  in_progress: (
    <Loader2Icon className="size-3.5 animate-spin text-sky-500" />
  ),
  cancelled: <XIcon className="size-3.5 text-muted-foreground" />,
  pending: <CircleIcon className="size-3 text-muted-foreground/60" />,
};

/** Cursor-style inline checklist that evolves as the agent updates todos. */
function TodosPart({
  items,
  kanbanCards,
}: {
  items: TodoItem[];
  kanbanCards?: KanbanTodoCard[];
}) {
  const display = displayTodoItems(items, kanbanCards);
  if (!display.length) return null;
  const done = display.filter((t) => t.status === "completed").length;
  return (
    <TraceCollapsible defaultOpen>
      <TraceCollapsibleTrigger>
        <TraceLine>
          <TraceIcon>
            <CheckIcon className="size-3.5" />
          </TraceIcon>
          <TraceTitle>Todos</TraceTitle>
          <TraceDescription>
            {done}/{display.length}
          </TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <Trace>
          {display.map((t, i) => (
            <TraceLine
              key={t.id ?? i}
              status={t.status === "in_progress" ? "running" : undefined}
            >
              <TraceIcon>{TODO_ICON[t.status]}</TraceIcon>
              <TraceTitle
                className={cn(
                  "whitespace-normal",
                  t.status === "completed" &&
                    "text-muted-foreground line-through",
                  t.status === "cancelled" &&
                    "text-muted-foreground/60 line-through",
                  t.status === "in_progress" && "text-foreground"
                )}
              >
                {t.content}
              </TraceTitle>
            </TraceLine>
          ))}
        </Trace>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

function statusGlyph(status: string) {
  if (status === "awaiting_confirm")
    return <ShieldAlertIcon className="size-3.5 text-amber-500" />;
  if (status === "running")
    return <Loader2Icon className="size-3.5 animate-spin text-sky-500" />;
  if (status === "done")
    return <CheckIcon className="size-3.5 text-emerald-500" />;
  if (status === "error" || status === "denied")
    return <XIcon className="size-3.5 text-red-500" />;
  return <TerminalIcon className="size-3.5 text-muted-foreground" />;
}

function ToolConfirmBody({
  name,
  args,
  previewDiff,
  previewError,
}: {
  name: string;
  args: Record<string, unknown>;
  previewDiff?: string;
  previewError?: string;
}) {
  if (name === "run_terminal") {
    return (
      <div className="flex flex-col gap-1 text-xs">
        <div>
          <span className="text-muted-foreground">cwd: </span>
          <code className="rounded bg-background/60 px-1">
            {String(args.cwd ?? ".")}
          </code>
        </div>
        <pre className="max-h-32 overflow-auto rounded bg-background/60 p-2 font-mono text-[10px] whitespace-pre-wrap">
          {String(args.command ?? "")}
        </pre>
      </div>
    );
  }
  if (name === "run_ephemeral_build") {
    return (
      <div className="flex flex-col gap-1 text-xs">
        <p className="text-muted-foreground">
          Runs in a host ephemeral container (Layer 4). Docker socket stays off Bridge.
        </p>
        <div>
          <span className="text-muted-foreground">cwd: </span>
          <code className="rounded bg-background/60 px-1">
            {String(args.cwd ?? ".")}
          </code>
        </div>
        <pre className="max-h-24 overflow-auto rounded bg-background/60 p-2 font-mono text-[10px] whitespace-pre-wrap">
          {String(args.command ?? "")}
        </pre>
      </div>
    );
  }
  if (name === "coding_worktree_promote") {
    return (
      <div className="flex flex-col gap-1.5 text-xs">
        <p>
          Merges the worktree into the <strong>live tenant tree</strong>, then
          clears the agent workspace. Plugin install must use live{" "}
          <code className="rounded bg-background/60 px-1">plugins/</code>, never{" "}
          <code className="rounded bg-background/60 px-1">.worktrees/</code>.
        </p>
        <div>
          <span className="text-muted-foreground">worktree: </span>
          <code className="rounded bg-background/60 px-1 font-mono">
            {String(args.slug ?? args.workspace ?? "(active)")}
          </code>
        </div>
        {args.install === false ? (
          <p className="text-muted-foreground">install after promote: skipped</p>
        ) : (
          <p className="text-muted-foreground">
            Will build/install detected plugins from the live tree after merge.
          </p>
        )}
      </div>
    );
  }
  if (
    name === "coding_worktree_create" ||
    name === "coding_worktree_discard"
  ) {
    return (
      <div className="flex flex-col gap-1 text-xs">
        <div>
          <span className="text-muted-foreground">
            {name === "coding_worktree_create" ? "slug: " : "worktree: "}
          </span>
          <code className="rounded bg-background/60 px-1 font-mono">
            {String(args.slug ?? args.name ?? args.workspace ?? "")}
          </code>
        </div>
      </div>
    );
  }
  if (
    name === "terminal_session_create" ||
    name === "terminal_session_write" ||
    name === "terminal_session_close" ||
    name === "terminal_monitor" ||
    name === "terminal_session_read"
  ) {
    return (
      <div className="flex flex-col gap-1 text-xs">
        {args.sessionId ? (
          <div>
            <span className="text-muted-foreground">session: </span>
            <code className="rounded bg-background/60 px-1 font-mono">
              {String(args.sessionId)}
            </code>
          </div>
        ) : null}
        {args.cwd ? (
          <div>
            <span className="text-muted-foreground">cwd: </span>
            <code className="rounded bg-background/60 px-1">
              {String(args.cwd)}
            </code>
          </div>
        ) : null}
        {args.data ? (
          <pre className="max-h-24 overflow-auto rounded bg-background/60 p-2 font-mono text-[10px] whitespace-pre-wrap">
            {String(args.data)}
          </pre>
        ) : null}
      </div>
    );
  }
  if (name === "edit_file" || name === "write_file" || name === "apply_patch") {
    return (
      <div className="flex flex-col gap-1 text-xs">
        <div>
          <span className="text-muted-foreground">path: </span>
          <code className="rounded bg-background/60 px-1">
            {String(args.path ?? "")}
          </code>
        </div>
        {previewError ? (
          <p className="text-xs text-destructive">{previewError}</p>
        ) : null}
        {previewDiff ? (
          <div>
            <div className="mb-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Preview diff
            </div>
            <pre className="max-h-48 overflow-auto rounded bg-background/60 p-1.5 font-mono text-[10px] text-emerald-700 dark:text-emerald-400 whitespace-pre-wrap">
              {previewDiff.slice(0, 4000)}
            </pre>
          </div>
        ) : name === "edit_file" ? (
          <pre className="max-h-40 overflow-auto rounded bg-background/60 p-2 font-mono text-[10px] whitespace-pre-wrap">
            {`--- old\n${String(args.old_string ?? "").slice(0, 1200)}\n\n+++ new\n${String(args.new_string ?? "").slice(0, 1200)}`}
          </pre>
        ) : name === "apply_patch" ? (
          <pre className="max-h-40 overflow-auto rounded bg-background/60 p-2 font-mono text-[10px] whitespace-pre-wrap">
            {String(args.patch ?? "").slice(0, 2000)}
          </pre>
        ) : (
          <pre className="max-h-40 overflow-auto rounded bg-background/60 p-2 font-mono text-[10px] whitespace-pre-wrap">
            {String(args.content ?? "").slice(0, 2000)}
          </pre>
        )}
      </div>
    );
  }
  return (
    <pre className="max-h-40 overflow-auto rounded bg-background/60 p-2 font-mono text-[10px]">
      {JSON.stringify(args, null, 2)}
    </pre>
  );
}

function summarizeArgs(args: Record<string, unknown>): string {
  const keys = Object.keys(args);
  if (!keys.length) return "";
  const primary =
    args.id ??
    args.label ??
    args.name ??
    args.prompt ??
    args.title ??
    args[keys[0]];
  const s = typeof primary === "string" ? primary : JSON.stringify(primary);
  return s.length > 60 ? `${s.slice(0, 57)}…` : s;
}

/** Collapsible tool-call card: header w/ status, expandable args + result. */
function ToolPart({
  id,
  name,
  args,
  status,
  result,
  startedAt,
  endedAt,
  terminalStream,
  previewDiff,
  previewError,
  onApprove,
  onDeny,
}: Extract<MsgPart, { kind: "tool" }> & {
  onApprove?: (toolCallId: string) => void;
  onDeny?: (toolCallId: string) => void;
}) {
  const [open, setOpen] = useState(status === "awaiting_confirm");
  const { openArtifactViewer } = useIntelligence();
  const confirmRef = useRef<HTMLDivElement>(null);
  const argSummary = summarizeArgs(args);
  const seconds =
    endedAt != null ? ((endedAt - startedAt) / 1000).toFixed(1) : null;
  const resultText =
    result == null
      ? ""
      : typeof result === "string"
        ? result
        : JSON.stringify(result, null, 2);
  const savedArtifact =
    name === "save_artifact" &&
    status === "done" &&
    result &&
    typeof result === "object" &&
    "id" in result
      ? (result as { id: string; name?: string })
      : null;

  useEffect(() => {
    if (status !== "awaiting_confirm") return;
    setOpen(true);
    confirmRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [status]);

  const awaiting = status === "awaiting_confirm";

  const traceStatus =
    status === "error" || status === "denied"
      ? "error"
      : status === "running" || status === "awaiting_confirm"
        ? "running"
        : undefined;

  return (
    <div ref={confirmRef} data-tool-confirm={awaiting ? id : undefined}>
      <TraceCollapsible open={open} onOpenChange={setOpen}>
        <TraceCollapsibleTrigger>
          <TraceLine status={traceStatus}>
            <TraceIcon>{statusGlyph(status)}</TraceIcon>
            <TraceTitle>
              {prettifyToolName(name)}
              {argSummary && !awaiting ? (
                <span className="ms-1 font-mono text-[10px] text-muted-foreground">
                  {argSummary}
                </span>
              ) : null}
            </TraceTitle>
            {awaiting ? (
              <TraceDescription className="text-amber-600 dark:text-amber-400">
                Approval required
              </TraceDescription>
            ) : null}
            {seconds ? <TraceDescription>{seconds}s</TraceDescription> : null}
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent className="border-l-0 pl-0">
          <div
            className={cn(
              "overflow-hidden rounded-lg border bg-muted/20",
              awaiting && "border-amber-500/50 ring-1 ring-amber-500/20"
            )}
          >
            <IsolationBadges name={name} args={args} result={result} />
      {awaiting && (
        <div className="flex flex-col gap-2 border-t border-amber-500/20 bg-amber-500/5 px-2 py-2">
          <p className="text-xs text-muted-foreground">
            The agent is paused until you approve or deny this action.
          </p>
          <ToolConfirmBody
            name={name}
            args={args}
            previewDiff={previewDiff}
            previewError={previewError}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() => onDeny?.(id)}
            >
              Deny
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 text-xs"
              onClick={() => onApprove?.(id)}
            >
              Approve
            </Button>
          </div>
        </div>
      )}
      {savedArtifact && (
        <div className="border-t border-border/40 px-2 py-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 w-full justify-start gap-1.5 text-xs"
            onClick={() =>
              openArtifactViewer({
                id: savedArtifact.id,
                name: savedArtifact.name ?? String(args.name ?? "artifact"),
              })
            }
          >
            <ExternalLinkIcon className="size-3.5 shrink-0" />
            <span className="truncate">
              Open {savedArtifact.name ?? String(args.name ?? "artifact")}
            </span>
          </Button>
        </div>
      )}
      {open && (
        <div className="space-y-1.5 border-t border-border/40 px-2 py-1.5">
          {name === "read_file" && args.path != null ? (
            <div className="text-[10px] text-muted-foreground">
              Read <code className="rounded bg-background/60 px-1">{String(args.path)}</code>
              {args.offset != null ? ` from line ${String(args.offset)}` : null}
            </div>
          ) : null}
          {name === "run_terminal" ||
          name.startsWith("terminal_session_") ||
          name === "terminal_monitor" ||
          terminalStream ? (
            <div>
              <div className="mb-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Terminal
                {result != null &&
                typeof result === "object" &&
                "exitCode" in result ? (
                  <span className="ml-2 normal-case">
                    exit {(result as { exitCode: number | null }).exitCode ?? "?"}
                  </span>
                ) : null}
              </div>
              <CodeBlock size="sm">
                <CodeBlockContent wrap className="max-h-36">
                  {terminalStream ||
                    (result != null &&
                    typeof result === "object" &&
                    "stdout" in result
                      ? String((result as { stdout?: string }).stdout ?? "")
                      : "")}
                </CodeBlockContent>
              </CodeBlock>
            </div>
          ) : null}
          {(() => {
            const diff =
              result != null &&
              typeof result === "object" &&
              "diff" in result &&
              typeof (result as { diff?: string }).diff === "string"
                ? (result as { diff: string }).diff
                : "";
            if (
              !diff ||
              (name !== "edit_file" &&
                name !== "write_file" &&
                name !== "apply_patch")
            ) {
              return null;
            }
            return (
              <div>
                <div className="mb-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                  Diff
                </div>
                <CodeBlock size="sm">
                  <CodeBlockContent
                    wrap
                    className="max-h-48 text-emerald-700 dark:text-emerald-400"
                  >
                    {diff.slice(0, 4000)}
                  </CodeBlockContent>
                </CodeBlock>
              </div>
            );
          })()}
          {(() => {
            if (
              name !== "edit_file" &&
              name !== "write_file" &&
              name !== "apply_patch"
            ) {
              return null;
            }
            const verification =
              result != null &&
              typeof result === "object" &&
              "verification" in result
                ? (result as {
                    verification?: {
                      ok?: boolean;
                      skipped?: boolean;
                      reason?: string;
                      diagnostics?: Array<{
                        file: string;
                        line: number;
                        severity: string;
                        message: string;
                      }>;
                    };
                  }).verification
                : undefined;
            if (!verification || verification.skipped) return null;
            const diags = verification.diagnostics ?? [];
            return (
              <div>
                <div className="mb-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                  Diagnostics {verification.ok ? "(ok)" : "(issues)"}
                </div>
                {diags.length === 0 ? (
                  <p className="text-[10px] text-muted-foreground">No issues reported.</p>
                ) : (
                  <CodeBlock size="sm">
                    <CodeBlockContent
                      wrap
                      className={cn(
                        "max-h-40",
                        verification.ok
                          ? "text-muted-foreground"
                          : "text-amber-700 dark:text-amber-400"
                      )}
                    >
                      {diags
                        .slice(0, 20)
                        .map(
                          (d) =>
                            `${d.file}:${d.line} ${d.severity}: ${d.message}`
                        )
                        .join("\n")}
                    </CodeBlockContent>
                  </CodeBlock>
                )}
              </div>
            );
          })()}
          <details className="text-[10px]">
            <summary className="cursor-pointer text-muted-foreground">Debug JSON</summary>
            <div className="mt-1 space-y-1.5">
              <CodeBlock size="sm">
                <CodeBlockContent wrap className="max-h-32">
                  {JSON.stringify(args, null, 2)}
                </CodeBlockContent>
              </CodeBlock>
              {resultText && (
                <CodeBlock size="sm">
                  <CodeBlockContent
                    wrap
                    className={cn(
                      "max-h-32",
                      (status === "error" || status === "denied") &&
                        "text-red-400"
                    )}
                  >
                    {resultText}
                  </CodeBlockContent>
                </CodeBlock>
              )}
            </div>
          </details>
        </div>
      )}
          </div>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </div>
  );
}

/** Renders an assistant turn's ordered parts (thinking, tools, todos, text). */
export function ChatTurn({
  parts,
  kanbanTodoCards,
  onApproveTool,
  onDenyTool,
}: {
  parts: MsgPart[];
  kanbanTodoCards?: KanbanTodoCard[];
  onApproveTool?: (toolCallId: string) => void;
  onDenyTool?: (toolCallId: string) => void;
}) {
  const groups: Array<
    { kind: "trace"; parts: MsgPart[] } | { kind: "text"; text: string }
  > = [];

  for (const part of parts) {
    if (!part || typeof part !== "object") continue;
    if (part.kind === "text") {
      groups.push({ kind: "text", text: part.text ?? "" });
      continue;
    }
    const last = groups[groups.length - 1];
    if (last && last.kind === "trace") last.parts.push(part);
    else groups.push({ kind: "trace", parts: [part] });
  }

  return (
    <div className="flex flex-col gap-1">
      {groups.map((group, index) => {
        if (group.kind === "text") {
          return (
            <Markdown key={index} content={group.text} artifactLinks />
          );
        }
        return (
          <Trace key={index}>
            {group.parts.map((part, partIndex) => {
              if (part.kind === "thinking") {
                return (
                  <ThinkingPart
                    key={`thinking-${index}-${partIndex}`}
                    text={part.text}
                    startedAt={part.startedAt}
                    endedAt={part.endedAt}
                  />
                );
              }
              if (part.kind === "tool") {
                return (
                  <Fragment key={part.id}>
                    <ToolPart
                      {...part}
                      args={part.args ?? {}}
                      onApprove={onApproveTool}
                      onDeny={onDenyTool}
                    />
                    {part.status === "done" ? (
                      <ChatToolScreenshot
                        toolName={part.name}
                        result={part.result}
                      />
                    ) : null}
                  </Fragment>
                );
              }
              if (part.kind === "todos") {
                return (
                  <TodosPart
                    key={`todos-${index}-${partIndex}`}
                    items={Array.isArray(part.items) ? part.items : []}
                    kanbanCards={kanbanTodoCards}
                  />
                );
              }
              return null;
            })}
          </Trace>
        );
      })}
    </div>
  );
}
