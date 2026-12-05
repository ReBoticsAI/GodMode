import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpenIcon,
  KeyRoundIcon,
  Loader2Icon,
  NotebookPenIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";
import {
  addNotebookSource,
  createNotebook,
  createNotebookNote,
  deleteNotebook,
  fetchNotebook,
  fetchNotebookGrantables,
  fetchNotebooks,
  removeNotebookSource,
  streamAiChat,
  type Notebook,
  type NotebookGrantables,
  type NotebookNote,
  type NotebookSource,
} from "@/api";
import { Page, PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type ChatLine = {
  id: string;
  role: "user" | "assistant";
  text: string;
  citations?: Array<{ label: string; sourceId: string; sourceKind: string }>;
};

function NotebooksBody({ embedded }: { embedded?: boolean }) {
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sources, setSources] = useState<NotebookSource[]>([]);
  const [notes, setNotes] = useState<NotebookNote[]>([]);
  const [grantables, setGrantables] = useState<NotebookGrantables | null>(null);
  const [grantOpen, setGrantOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [chatLines, setChatLines] = useState<ChatLine[]>([]);
  const [chatId, setChatId] = useState<string | undefined>();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [pickedWiki, setPickedWiki] = useState<Set<string>>(new Set());
  const [pickedVault, setPickedVault] = useState<Set<string>>(new Set());
  const stopRef = useRef<(() => void) | null>(null);

  const reloadList = useCallback(async () => {
    setLoading(true);
    try {
      const { notebooks: rows } = await fetchNotebooks();
      setNotebooks(rows);
      if (!selectedId && rows[0]) setSelectedId(rows[0].id);
      if (selectedId && !rows.some((r) => r.id === selectedId)) {
        setSelectedId(rows[0]?.id ?? null);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load notebooks");
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  const reloadDetail = useCallback(async (id: string) => {
    try {
      const detail = await fetchNotebook(id);
      setSources(detail.sources);
      setNotes(detail.notes);
      if (detail.notebook.chat_session_id) {
        setChatId(detail.notebook.chat_session_id);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load notebook");
    }
  }, []);

  useEffect(() => {
    void reloadList();
  }, [reloadList]);

  useEffect(() => {
    if (!selectedId) {
      setSources([]);
      setNotes([]);
      setChatLines([]);
      setChatId(undefined);
      return;
    }
    setChatLines([]);
    void reloadDetail(selectedId);
  }, [selectedId, reloadDetail]);

  useEffect(() => {
    return () => {
      stopRef.current?.();
    };
  }, []);

  async function handleCreate() {
    const title = newTitle.trim() || "Untitled notebook";
    setCreating(true);
    try {
      const { notebook } = await createNotebook(title);
      setNewTitle("");
      setSelectedId(notebook.id);
      await reloadList();
      toast.success("Notebook created");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Create failed");
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteNotebook(id);
      if (selectedId === id) setSelectedId(null);
      await reloadList();
      toast.success("Notebook deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  }

  async function openGrantPicker() {
    try {
      const g = await fetchNotebookGrantables();
      setGrantables(g);
      setPickedWiki(new Set());
      setPickedVault(new Set());
      setGrantOpen(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load sources");
    }
  }

  async function applyGrants() {
    if (!selectedId) return;
    try {
      for (const pageId of pickedWiki) {
        await addNotebookSource(selectedId, {
          sourceKind: "wiki_page",
          sourceId: pageId,
        });
      }
      for (const secretId of pickedVault) {
        await addNotebookSource(selectedId, {
          sourceKind: "vault_secret",
          sourceId: secretId,
        });
      }
      setGrantOpen(false);
      await reloadDetail(selectedId);
      toast.success("Sources granted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Grant failed");
    }
  }

  async function handleRemoveSource(sourceRowId: string) {
    if (!selectedId) return;
    try {
      await removeNotebookSource(selectedId, sourceRowId);
      await reloadDetail(selectedId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Remove failed");
    }
  }

  async function handleAddNote() {
    if (!selectedId) return;
    const title = noteTitle.trim();
    if (!title) {
      toast.error("Note title required");
      return;
    }
    try {
      await createNotebookNote(selectedId, {
        title,
        bodyMarkdown: noteBody,
      });
      setNoteTitle("");
      setNoteBody("");
      await reloadDetail(selectedId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Note failed");
    }
  }

  function sendChat() {
    if (!selectedId || busy) return;
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    const userLine: ChatLine = {
      id: `u-${Date.now()}`,
      role: "user",
      text,
    };
    const assistantId = `a-${Date.now()}`;
    setChatLines((prev) => [
      ...prev,
      userLine,
      { id: assistantId, role: "assistant", text: "" },
    ]);
    setBusy(true);
    const citations: ChatLine["citations"] = [];
    stopRef.current?.();
    stopRef.current = streamAiChat(
      {
        message: text,
        chatId,
        notebookId: selectedId,
        agentId: "intelligence",
        forceToolSet: "notebook",
        chatMode: "agent",
      },
      {
        onChatId: (id) => setChatId(id),
        onToken: (token) => {
          setChatLines((prev) =>
            prev.map((line) =>
              line.id === assistantId
                ? { ...line, text: line.text + token }
                : line
            )
          );
        },
        onToolResult: (name, result) => {
          if (name !== "cite_sources" || !result || typeof result !== "object") {
            return;
          }
          const raw = (result as { citations?: unknown }).citations;
          if (!Array.isArray(raw)) return;
          for (const c of raw) {
            if (!c || typeof c !== "object") continue;
            const row = c as Record<string, unknown>;
            citations.push({
              label: String(row.label ?? row.sourceId ?? "source"),
              sourceId: String(row.sourceId ?? ""),
              sourceKind: String(row.sourceKind ?? ""),
            });
          }
        },
        onDone: () => {
          setBusy(false);
          if (citations.length) {
            setChatLines((prev) =>
              prev.map((line) =>
                line.id === assistantId ? { ...line, citations } : line
              )
            );
          }
          if (selectedId) void reloadDetail(selectedId);
        },
        onError: (err) => {
          setBusy(false);
          setChatLines((prev) =>
            prev.map((line) =>
              line.id === assistantId
                ? {
                    ...line,
                    text: line.text || `Error: ${err}`,
                  }
                : line
            )
          );
          toast.error(err);
        },
      }
    );
  }

  const selected = notebooks.find((n) => n.id === selectedId) ?? null;

  const content = (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-4",
        embedded ? "" : "p-4"
      )}
    >
      {!embedded && (
        <PageHeader
          title="Notebooks"
          description="Grant Wiki and Vault sources into a scoped research chat. Wiki stays the durable knowledge base."
        />
      )}

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="flex min-h-0 flex-col gap-3 border-r border-border/70 pr-3">
          <div className="flex items-center gap-2">
            <Input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="New notebook"
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleCreate();
              }}
            />
            <Button
              size="icon"
              onClick={() => void handleCreate()}
              disabled={creating}
              aria-label="Create notebook"
            >
              {creating ? <Loader2Icon className="animate-spin" /> : <PlusIcon />}
            </Button>
          </div>
          <ScrollArea className="min-h-0 flex-1">
            {loading ? (
              <p className="p-2 text-sm text-muted-foreground">Loading…</p>
            ) : notebooks.length === 0 ? (
              <Empty className="border-0">
                <EmptyHeader>
                  <EmptyTitle>No notebooks yet</EmptyTitle>
                  <EmptyDescription>
                    Create a binder, grant sources, then chat with citations.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <ul className="flex flex-col gap-1">
                {notebooks.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      className={cn(
                        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted",
                        selectedId === n.id && "bg-muted font-medium"
                      )}
                      onClick={() => setSelectedId(n.id)}
                    >
                      <NotebookPenIcon className="size-4 shrink-0 text-muted-foreground" />
                      <span className="truncate">{n.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </ScrollArea>
        </aside>

        <section className="flex min-h-0 flex-col gap-3">
          {!selected ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>Select a notebook</EmptyTitle>
                <EmptyDescription>
                  Sources, notes, and grant-scoped chat open here.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <h2 className="truncate text-lg font-semibold tracking-tight">
                  {selected.title}
                </h2>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Delete notebook"
                  onClick={() => void handleDelete(selected.id)}
                >
                  <Trash2Icon />
                </Button>
              </div>

              <div className="grid min-h-0 flex-1 gap-3 xl:grid-cols-3">
                {/* Sources */}
                <div className="flex min-h-0 flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-medium">Sources</h3>
                    <Button size="sm" variant="outline" onClick={() => void openGrantPicker()}>
                      Grant
                    </Button>
                  </div>
                  <Separator />
                  <ScrollArea className="min-h-[140px] flex-1">
                    {sources.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No grants yet. Add Wiki pages or Vault items.
                      </p>
                    ) : (
                      <ul className="flex flex-col gap-2">
                        {sources.map((s) => (
                          <li
                            key={s.id}
                            className="flex items-start justify-between gap-2 text-sm"
                          >
                            <span className="flex min-w-0 items-start gap-2">
                              {s.source_kind === "wiki_page" ? (
                                <BookOpenIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                              ) : (
                                <KeyRoundIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                              )}
                              <span className="min-w-0">
                                <span className="block truncate font-medium">
                                  {s.label ?? s.source_id}
                                </span>
                                <span className="text-xs text-muted-foreground">
                                  {s.source_kind}
                                </span>
                              </span>
                            </span>
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label="Remove source"
                              onClick={() => void handleRemoveSource(s.id)}
                            >
                              <Trash2Icon />
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </ScrollArea>
                </div>

                {/* Notes */}
                <div className="flex min-h-0 flex-col gap-2">
                  <h3 className="text-sm font-medium">Notes</h3>
                  <Separator />
                  <div className="flex flex-col gap-2">
                    <Input
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                      placeholder="Note title"
                    />
                    <Textarea
                      value={noteBody}
                      onChange={(e) => setNoteBody(e.target.value)}
                      placeholder="Markdown note"
                      rows={3}
                    />
                    <Button size="sm" variant="secondary" onClick={() => void handleAddNote()}>
                      Add note
                    </Button>
                  </div>
                  <ScrollArea className="min-h-[100px] flex-1">
                    {notes.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        Notebook-local notes (not Wiki).
                      </p>
                    ) : (
                      <ul className="flex flex-col gap-3">
                        {notes.map((n) => (
                          <li key={n.id} className="text-sm">
                            <p className="font-medium">{n.title}</p>
                            <p className="whitespace-pre-wrap text-muted-foreground">
                              {n.body_markdown || "(empty)"}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </ScrollArea>
                </div>

                {/* Chat */}
                <div className="flex min-h-0 flex-col gap-2">
                  <h3 className="text-sm font-medium">Chat</h3>
                  <Separator />
                  <ScrollArea className="min-h-[180px] flex-1 rounded-xl border border-border/70 bg-card/30 p-2">
                    {chatLines.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        Ask questions grounded in granted sources only.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-3">
                        {chatLines.map((line) => (
                          <div key={line.id} className="text-sm">
                            <p className="mb-1 text-xs font-medium uppercase text-muted-foreground">
                              {line.role === "user" ? "You" : "Notebook"}
                            </p>
                            <p className="whitespace-pre-wrap">{line.text || "…"}</p>
                            {line.citations && line.citations.length > 0 && (
                              <ul className="mt-2 flex flex-wrap gap-1">
                                {line.citations.map((c, i) => (
                                  <li
                                    key={`${c.sourceId}-${i}`}
                                    className="rounded-md bg-muted px-2 py-0.5 text-xs"
                                  >
                                    {c.label}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </ScrollArea>
                  <div className="flex gap-2">
                    <Textarea
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder="Message with grant-scoped context"
                      rows={2}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          sendChat();
                        }
                      }}
                    />
                    <Button onClick={sendChat} disabled={busy || !draft.trim()}>
                      {busy ? <Loader2Icon className="animate-spin" /> : "Send"}
                    </Button>
                  </div>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      <Dialog open={grantOpen} onOpenChange={setGrantOpen}>
        <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Grant sources</DialogTitle>
            <DialogDescription>
              Only granted Wiki pages and Vault items are visible to this notebook chat.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label>Wiki pages</Label>
              {(grantables?.wikiPages ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No wiki pages visible.</p>
              ) : (
                <ul className="flex max-h-48 flex-col gap-2 overflow-y-auto">
                  {grantables!.wikiPages.map((p) => {
                    const checked = pickedWiki.has(p.id);
                    return (
                      <li key={p.id} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(v) => {
                            setPickedWiki((prev) => {
                              const next = new Set(prev);
                              if (v) next.add(p.id);
                              else next.delete(p.id);
                              return next;
                            });
                          }}
                        />
                        <span className="truncate">
                          {p.title}{" "}
                          <span className="text-muted-foreground">/{p.slug}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <Label>Vault items</Label>
              {(grantables?.vaultItems ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No vault items to grant.</p>
              ) : (
                <ul className="flex max-h-48 flex-col gap-2 overflow-y-auto">
                  {grantables!.vaultItems.map((v) => {
                    const checked = pickedVault.has(v.id);
                    return (
                      <li key={v.id} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(val) => {
                            setPickedVault((prev) => {
                              const next = new Set(prev);
                              if (val) next.add(v.id);
                              else next.delete(v.id);
                              return next;
                            });
                          }}
                        />
                        <span className="truncate">
                          {v.name}{" "}
                          <span className="text-muted-foreground">({v.ownerKind})</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGrantOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void applyGrants()}>Grant selected</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );

  if (embedded) return content;
  return <Page>{content}</Page>;
}

export function NotebooksContent({ embedded }: { embedded?: boolean }) {
  return <NotebooksBody embedded={embedded} />;
}

export default function Notebooks() {
  return <NotebooksBody />;
}
