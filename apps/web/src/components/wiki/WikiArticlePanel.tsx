import { useCallback, useEffect, useState } from "react";
import { ArrowLeftIcon, Maximize2Icon } from "lucide-react";
import { toast } from "sonner";
import {
  deleteWikiPage,
  fetchWikiPage,
  fetchWikiPages,
  updateWikiPage,
  type WikiBacklink,
  type WikiPage as WikiPageType,
  type WikiVisibility,
} from "@/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { WikiBacklinks } from "@/components/wiki/WikiBacklinks";
import { WikiMarkdown } from "@/components/wiki/WikiMarkdown";
import { cn } from "@/lib/utils";

/**
 * Wiki article body for the shell drawer (and fullscreen expand modal).
 * Stays in-panel: no router navigation required.
 */
export function WikiArticlePanel({
  slug,
  onBack,
  onOpenSlug,
  onExpand,
  showExpand = false,
  /** Leave room for a parent Dialog close control (absolute top-right). */
  clearDialogClose = false,
}: {
  slug: string;
  onBack?: () => void;
  onOpenSlug?: (slug: string) => void;
  onExpand?: () => void;
  showExpand?: boolean;
  clearDialogClose?: boolean;
}) {
  const [page, setPage] = useState<WikiPageType | null>(null);
  const [backlinks, setBacklinks] = useState<WikiBacklink[]>([]);
  const [wikiPages, setWikiPages] = useState<WikiPageType[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [visibility, setVisibility] = useState<WikiVisibility>("internal");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pageRes, indexRes] = await Promise.all([
        fetchWikiPage(slug),
        fetchWikiPages(),
      ]);
      setPage(pageRes.page);
      setBacklinks(pageRes.backlinks);
      setWikiPages(indexRes.pages);
      setTitle(pageRes.page.title);
      setBody(pageRes.page.body_markdown);
      setVisibility(pageRes.page.visibility);
      setEditing(false);
    } catch (err) {
      toast.error((err as Error).message);
      setPage(null);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = useCallback(async () => {
    if (!page) return;
    try {
      const res = await updateWikiPage(page.id, {
        title,
        bodyMarkdown: body,
        visibility,
      });
      setPage(res.page);
      setEditing(false);
      if (res.page.slug !== slug) {
        onOpenSlug?.(res.page.slug);
      } else {
        const refreshed = await fetchWikiPage(res.page.slug);
        setBacklinks(refreshed.backlinks);
      }
      toast.success("Saved");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }, [page, title, body, visibility, slug, onOpenSlug]);

  const remove = useCallback(async () => {
    if (!page) return;
    try {
      await deleteWikiPage(page.id);
      toast.success("Deleted");
      onBack?.();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }, [page, onBack]);

  if (loading) {
    return <p className="p-3 text-sm text-muted-foreground">Loading…</p>;
  }

  if (!page) {
    return (
      <div className="flex flex-col gap-3 p-3">
        <p className="text-sm text-muted-foreground">Page not found.</p>
        {onBack ? (
          <Button type="button" variant="outline" size="sm" onClick={onBack}>
            Back to Wiki
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-3 p-3",
        // Dialog close is absolute top-2 right-2 (icon-sm). Keep toolbar clear of that hit target.
        clearDialogClose && "pr-16"
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        {onBack ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={clearDialogClose ? "Exit fullscreen" : "Back to wiki list"}
            onClick={onBack}
          >
            <ArrowLeftIcon />
          </Button>
        ) : null}
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">
          {editing ? "Editing" : page.title}
        </h2>
        <Badge
          variant={page.visibility === "external" ? "default" : "secondary"}
          className="text-[10px]"
        >
          {page.visibility === "external" ? "Published" : "Internal"}
        </Badge>
        {showExpand && onExpand ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Expand wiki fullscreen"
            title="Expand fullscreen"
            onClick={onExpand}
          >
            <Maximize2Icon />
          </Button>
        ) : null}
        {editing ? (
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={() => void save()}>
              Save
            </Button>
          </>
        ) : (
          <>
            {/* Delete before Edit so the rightmost action is never next to Dialog close. */}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void remove()}
            >
              Delete
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditing(true)}
            >
              Edit
            </Button>
          </>
        )}
      </div>

      {editing ? (
        <div className="grid min-h-0 flex-1 gap-3 overflow-y-auto">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          <Select
            value={visibility}
            onValueChange={(v) => setVisibility(v as WikiVisibility)}
          >
            <SelectTrigger className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="internal">Internal</SelectItem>
              <SelectItem value="external">Published (external)</SelectItem>
            </SelectContent>
          </Select>
          <Textarea
            rows={16}
            className="min-h-48 font-mono text-xs"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {page.body_markdown ? (
            <WikiMarkdown
              content={page.body_markdown}
              pages={wikiPages.map((p) => ({ slug: p.slug, title: p.title }))}
              onWikiSlug={onOpenSlug}
            />
          ) : (
            <p className="text-sm text-muted-foreground">This page is empty.</p>
          )}
          <WikiBacklinks backlinks={backlinks} onWikiSlug={onOpenSlug} />
        </div>
      )}
    </div>
  );
}
