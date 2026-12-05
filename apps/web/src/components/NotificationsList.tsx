import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import {
  clearNotifications,
  deleteNotification,
  fetchNotifications,
  markNotificationsRead,
  type AppNotification,
} from "@/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useIntelligence } from "@/lib/intelligence-context";
import {
  clearToastNotifications,
  markAllToastNotificationsRead,
  markToastNotificationRead,
  removeToastNotification,
  useToastNotifications,
  type ToastNotification,
} from "@/lib/toast-notification-store";

type FeedNotification =
  | (AppNotification & { source?: "server" })
  | ToastNotification;

function isToastNotification(item: FeedNotification): item is ToastNotification {
  return item.source === "toast";
}

function timeAgo(iso: string): string {
  const then = new Date(iso.includes("Z") ? iso : `${iso}Z`).getTime();
  const diff = Date.now() - then;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

function createdMs(item: FeedNotification): number {
  const ms = Date.parse(item.created_at);
  return Number.isFinite(ms) ? ms : 0;
}

const CATEGORY_TONE: Record<string, string> = {
  dm: "bg-blue-500/15 text-blue-400",
  hook: "bg-amber-500/15 text-amber-400",
  support: "bg-violet-500/15 text-violet-400",
  share: "bg-emerald-500/15 text-emerald-400",
  update: "bg-sky-500/15 text-sky-400",
  success: "bg-emerald-500/15 text-emerald-400",
  info: "bg-sky-500/15 text-sky-400",
  warning: "bg-amber-500/15 text-amber-400",
  error: "bg-red-500/15 text-red-400",
  toast: "bg-muted text-muted-foreground",
  system: "bg-muted text-muted-foreground",
};

export function NotificationsList({ compact = false }: { compact?: boolean }) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const { refreshNotificationsUnread } = useIntelligence();
  const toastItems = useToastNotifications();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchNotifications({ limit: 100 });
      setItems(res.notifications);
    } catch {
      // Keep the last successful list when the hub is temporarily unavailable.
    } finally {
      setLoading(false);
    }
    void refreshNotificationsUnread();
  }, [refreshNotificationsUnread]);

  useEffect(() => {
    void load();
  }, [load]);

  // Server notifications are authoritative. A server-backed toast only fills
  // in while its row is still loading; local UI toasts are always included.
  const feed = useMemo(() => {
    const serverById = new Map(items.map((item) => [item.id, item]));
    const merged = new Map<string, FeedNotification>();
    for (const toast of toastItems) {
      if (
        toast.serverNotificationId &&
        serverById.has(toast.serverNotificationId)
      ) {
        continue;
      }
      merged.set(toast.id, toast);
    }
    for (const item of items) merged.set(item.id, item);
    return [...merged.values()].sort((a, b) => createdMs(b) - createdMs(a));
  }, [items, toastItems]);

  const onClickItem = useCallback(
    async (n: FeedNotification) => {
      if (isToastNotification(n)) {
        markToastNotificationRead(n.id);
        if (n.link) navigate(n.link);
        return;
      }
      if (!n.read_at) {
        await markNotificationsRead({ ids: [n.id] }).catch(() => undefined);
        setItems((prev) =>
          prev.map((it) =>
            it.id === n.id ? { ...it, read_at: new Date().toISOString() } : it
          )
        );
        void refreshNotificationsUnread();
      }
      if (n.link) navigate(n.link);
    },
    [navigate, refreshNotificationsUnread]
  );

  const markAll = useCallback(async () => {
    await markNotificationsRead({ all: true }).catch(() => undefined);
    markAllToastNotificationsRead();
    setItems((prev) =>
      prev.map((it) => ({ ...it, read_at: it.read_at ?? new Date().toISOString() }))
    );
    void refreshNotificationsUnread();
  }, [refreshNotificationsUnread]);

  const removeOne = useCallback(
    async (n: FeedNotification) => {
      if (isToastNotification(n)) {
        removeToastNotification(n.id);
        return;
      }
      setItems((prev) => prev.filter((it) => it.id !== n.id));
      await deleteNotification(n.id).catch(() => undefined);
      void refreshNotificationsUnread();
    },
    [refreshNotificationsUnread]
  );

  const clearAll = useCallback(async () => {
    await clearNotifications({}).catch(() => undefined);
    clearToastNotifications();
    setItems([]);
    void refreshNotificationsUnread();
  }, [refreshNotificationsUnread]);

  const unread = feed.filter((n) => !n.read_at).length;

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-muted-foreground">
          {unread > 0 ? `${unread} unread` : "All caught up"}
        </p>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => void load()}>
            Refresh
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void markAll()}
            disabled={unread === 0}
          >
            Mark all read
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            onClick={() => void clearAll()}
            disabled={feed.length === 0}
          >
            Clear all
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <p className="p-3 text-sm text-muted-foreground">Loading…</p>
        ) : feed.length === 0 ? (
          <p className="p-3 text-sm text-muted-foreground">No notifications yet.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {feed.map((n) => (
              <li key={n.id} className="group relative">
                <button
                  type="button"
                  aria-label={`Dismiss ${n.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    void removeOne(n);
                  }}
                  className="absolute right-1.5 top-1.5 z-10 rounded p-0.5 text-muted-foreground opacity-0 transition hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100"
                >
                  <X className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void onClickItem(n)}
                  className={cn(
                    "flex w-full flex-col gap-1 rounded-md border px-3 py-2 pr-7 text-left transition-colors hover:bg-accent/50",
                    n.read_at
                      ? "border-transparent bg-transparent"
                      : "border-primary/30 bg-primary/5"
                  )}
                >
                  <div className="flex items-center gap-2">
                    {!n.read_at && (
                      <span className="size-2 shrink-0 rounded-full bg-primary" />
                    )}
                    <span
                      className={cn(
                        "truncate text-sm",
                        n.read_at ? "font-normal" : "font-semibold"
                      )}
                    >
                      {n.title}
                    </span>
                    <Badge
                      variant="secondary"
                      className={cn(
                        "ml-auto shrink-0 text-[10px]",
                        CATEGORY_TONE[n.category] ?? CATEGORY_TONE.system
                      )}
                    >
                      {n.category}
                    </Badge>
                  </div>
                  {n.body && !compact && (
                    <p
                      className={cn(
                        "text-xs text-muted-foreground",
                        n.category === "update"
                          ? "line-clamp-6 whitespace-pre-wrap"
                          : "line-clamp-2"
                      )}
                    >
                      {n.body}
                    </p>
                  )}
                  <p className="text-[10px] text-muted-foreground">
                    {timeAgo(n.created_at)}
                  </p>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
