import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Page, PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  createWikiPage,
  fetchWikiPages,
  fetchWikiProposals,
  approveWikiProposal,
  rejectWikiProposal,
  isUnauthorizedError,
  type WikiPage as WikiPageType,
  type WikiPageProposal,
  type WikiVisibility,
} from "@/api";
import { WIKI_PATH } from "@/lib/navigation";
import { WikiArticlePanel } from "@/components/wiki/WikiArticlePanel";
import { WikiLayout } from "@/components/wiki/WikiLayout";
import { WikiSearch } from "@/components/wiki/WikiSearch";
import { cn } from "@/lib/utils";

export default function Wiki() {
  return (
    <Page>
      <WikiContent />
    </Page>
  );
}

/** Wiki body for the full route or an embedded Graph floating window. */
export function WikiContent({
  embedded = false,
}: {
  embedded?: boolean;
}) {
  const [pages, setPages] = useState<WikiPageType[]>([]);
  const [proposals, setProposals] = useState<WikiPageProposal[]>([]);
  const [filter, setFilter] = useState<"all" | WikiVisibility | "proposals">("all");
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [space, setSpace] = useState("");
  const [visibility, setVisibility] = useState<WikiVisibility>("internal");
  const [body, setBody] = useState("");
  /** Embedded shell: article stays in the drawer instead of routing. */
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [articleExpanded, setArticleExpanded] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQ(q), 250);
    return () => clearTimeout(timer);
  }, [q]);

  const openArticle = useCallback(
    (slug: string) => {
      if (embedded) {
        setSelectedSlug(slug);
        return;
      }
      navigate(`${WIKI_PATH}/${slug}`);
    },
    [embedded, navigate]
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (filter === "proposals") {
        const res = await fetchWikiProposals("pending");
        setProposals(res.proposals);
        setPages([]);
      } else {
        const res = await fetchWikiPages({
          visibility: filter === "all" ? undefined : filter,
          q: debouncedQ.trim() || undefined,
        });
        setPages(res.pages);
        const prop = await fetchWikiProposals("pending").catch(() => ({
          proposals: [] as WikiPageProposal[],
        }));
        setProposals(prop.proposals);
      }
    } catch (err) {
      if (!isUnauthorizedError(err)) toast.error((err as Error).message);
      setPages([]);
      setProposals([]);
    } finally {
      setLoading(false);
    }
  }, [filter, debouncedQ]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = useCallback(async () => {
    if (!title.trim()) {
      toast.error("Title is required");
      return;
    }
    try {
      const res = await createWikiPage({
        title: title.trim(),
        bodyMarkdown: body,
        space: space.trim() || null,
        visibility,
      });
      toast.success("Page created");
      setDialogOpen(false);
      setTitle("");
      setSpace("");
      setBody("");
      openArticle(res.page.slug);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }, [title, body, space, visibility, openArticle]);

  const newPageButton = (
    <Button
      size={embedded ? "sm" : "default"}
      onClick={() => setDialogOpen(true)}
    >
      New page
    </Button>
  );

  const listBody = (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
          <TabsList variant="line">
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="internal">Internal</TabsTrigger>
            <TabsTrigger value="external">Published</TabsTrigger>
            <TabsTrigger value="proposals">
              Proposals{proposals.length > 0 ? ` (${proposals.length})` : ""}
            </TabsTrigger>
          </TabsList>
        </Tabs>
        {filter !== "proposals" && (
          <WikiSearch
            className="max-w-xs"
            value={q}
            onChange={setQ}
            placeholder="Search title or content…"
          />
        )}
        {embedded ? <div className="ml-auto">{newPageButton}</div> : null}
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : filter === "proposals" ? (
        proposals.length === 0 ? (
          <Card className={cn(embedded && "border-0 shadow-none")}>
            <CardHeader className={cn(embedded && "px-0")}>
              <CardTitle className="text-base">No pending proposals</CardTitle>
              <CardDescription>
                Wiki synthesize jobs stage create/update patches here for approval.
              </CardDescription>
            </CardHeader>
          </Card>
        ) : (
          <ul className="flex flex-col gap-3">
            {proposals.map((p) => (
              <li
                key={p.id}
                className={cn(
                  "rounded-2xl border border-border/70 bg-card/40",
                  embedded ? "p-3" : "p-4"
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{p.action}</Badge>
                  {p.space && (
                    <span className="text-xs uppercase text-muted-foreground">{p.space}</span>
                  )}
                  <span className="font-medium">{p.title}</span>
                </div>
                {p.reason && (
                  <p className="mt-1 text-xs text-muted-foreground">{p.reason}</p>
                )}
                <p className="mt-2 line-clamp-4 whitespace-pre-wrap font-mono text-xs text-muted-foreground">
                  {p.body_markdown.slice(0, 400)}
                </p>
                <div className="mt-3 flex gap-2">
                  <Button
                    size="sm"
                    onClick={() =>
                      void approveWikiProposal(p.id)
                        .then(() => {
                          toast.success("Proposal approved");
                          return load();
                        })
                        .catch((err) => toast.error((err as Error).message))
                    }
                  >
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void rejectWikiProposal(p.id)
                        .then(() => {
                          toast.success("Proposal rejected");
                          return load();
                        })
                        .catch((err) => toast.error((err as Error).message))
                    }
                  >
                    Reject
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )
      ) : pages.length === 0 ? (
        <Card className={cn(embedded && "border-0 shadow-none")}>
          <CardHeader className={cn(embedded && "px-0")}>
            <CardTitle className="text-base">No pages</CardTitle>
            <CardDescription>Create the first knowledge base page.</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <ul className={cn("grid gap-3", !embedded && "md:grid-cols-2")}>
          {pages.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => openArticle(p.slug)}
                className={cn(
                  "flex w-full flex-col gap-1 rounded-2xl border border-border/70 bg-card/40 text-left transition-colors hover:bg-accent/40",
                  embedded ? "p-3" : "p-4"
                )}
              >
                <div className="flex items-center gap-2">
                  <span className="font-medium">{p.title}</span>
                  <Badge
                    variant={p.visibility === "external" ? "default" : "secondary"}
                    className="ml-auto text-[10px]"
                  >
                    {p.visibility === "external" ? "Published" : "Internal"}
                  </Badge>
                </div>
                {p.space && (
                  <span className="text-xs uppercase text-muted-foreground">
                    {p.space}
                  </span>
                )}
                <p className="line-clamp-2 text-sm text-muted-foreground">
                  {p.body_markdown.slice(0, 160) || "Empty page"}
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );

  const dialog = (
    <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New wiki page</DialogTitle>
          <DialogDescription>
            Internal pages are visible to your workspace; published pages are
            world-readable.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="space-y-1.5">
            <Label>Title</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="flex gap-3">
            <div className="flex-1 space-y-1.5">
              <Label>Space (optional)</Label>
              <Input value={space} onChange={(e) => setSpace(e.target.value)} />
            </div>
            <div className="flex-1 space-y-1.5">
              <Label>Visibility</Label>
              <Select
                value={visibility}
                onValueChange={(v) => setVisibility(v as WikiVisibility)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="internal">Internal</SelectItem>
                  <SelectItem value="external">Published (external)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Body (markdown)</Label>
            <Textarea
              rows={8}
              className="font-mono text-xs"
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setDialogOpen(false)}>
            Cancel
          </Button>
          <Button onClick={() => void create()}>Create</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  if (embedded) {
    return (
      <div className="@container/wiki-embed flex min-h-0 flex-1 flex-col gap-3">
        {selectedSlug ? (
          <WikiArticlePanel
            slug={selectedSlug}
            onBack={() => {
              setSelectedSlug(null);
              setArticleExpanded(false);
            }}
            onOpenSlug={setSelectedSlug}
            showExpand
            onExpand={() => setArticleExpanded(true)}
          />
        ) : (
          listBody
        )}
        {dialog}
        <Dialog open={articleExpanded} onOpenChange={setArticleExpanded}>
          <DialogContent
            showCloseButton
            className="flex h-[100dvh] w-[100dvw] max-w-none flex-col gap-0 rounded-none border-0 p-0 sm:max-w-none"
          >
            <DialogHeader className="sr-only">
              <DialogTitle>Wiki article</DialogTitle>
              <DialogDescription>Fullscreen wiki reader</DialogDescription>
            </DialogHeader>
            {selectedSlug ? (
              <WikiArticlePanel
                slug={selectedSlug}
                onBack={() => setArticleExpanded(false)}
                onOpenSlug={setSelectedSlug}
                clearDialogClose
              />
            ) : null}
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Wiki"
        description="Internal and published knowledge base."
        actions={newPageButton}
      />
      <WikiLayout onNewPage={() => setDialogOpen(true)}>{listBody}</WikiLayout>
      {dialog}
    </>
  );
}
