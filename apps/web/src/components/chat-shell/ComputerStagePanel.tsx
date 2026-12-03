import { useCallback, useEffect, useState } from "react";
import {
  HandIcon,
  MonitorIcon,
  PauseIcon,
  PlayIcon,
  RefreshCwIcon,
  SquareIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  ApiError,
  computerSessionClose,
  computerSessionSetMode,
  fetchComputerSessions,
  fetchComputerStatus,
  type ComputerSession,
} from "@/api";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

type Props = {
  sessionId?: string | null;
};

/**
 * Canvas Computer tab: agent desktop sandbox with optional noVNC embed.
 */
export function ComputerStagePanel({ sessionId }: Props) {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [denyMessage, setDenyMessage] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ComputerSession[]>([]);
  const [activeId, setActiveId] = useState<string | null>(sessionId ?? null);
  const [loading, setLoading] = useState(true);

  const active =
    sessions.find((s) => s.id === activeId) ?? sessions[0] ?? null;

  const refresh = useCallback(async () => {
    try {
      const status = await fetchComputerStatus();
      setAllowed(status.allowed);
      setDenyMessage(status.message);
      if (!status.allowed) {
        setSessions([]);
        setLoading(false);
        return;
      }
      const res = await fetchComputerSessions();
      setSessions(res.sessions);
      setActiveId((prev) => {
        if (sessionId && res.sessions.some((s) => s.id === sessionId)) {
          return sessionId;
        }
        if (prev && res.sessions.some((s) => s.id === prev)) return prev;
        return res.sessions[0]?.id ?? null;
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : String(err);
      if (!/404|not found|Not Found/i.test(msg)) {
        toast.error(msg);
      }
      setAllowed(false);
      setDenyMessage(
        "Computer Use needs Docker Desktop (or a Linux host) for the agent desktop sandbox."
      );
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => void refresh(), 3000);
    return () => window.clearInterval(t);
  }, [refresh]);

  const setMode = async (mode: "agent" | "paused" | "human") => {
    if (!active) return;
    try {
      await computerSessionSetMode(active.id, mode);
      await refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : String(err));
    }
  };

  const stopSession = async () => {
    if (!active) return;
    try {
      await computerSessionClose(active.id);
      await refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : String(err));
    }
  };

  if (allowed === false) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center p-6">
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>Computer Use unavailable</EmptyTitle>
            <EmptyDescription>
              {denyMessage ??
                "Start Docker Desktop so GodMode can run the agent desktop sandbox with noVNC. Cloud is gated until disposable jobs land."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }

  if (loading) {
    return (
      <p className="p-4 text-sm text-muted-foreground">
        Loading Computer stage…
      </p>
    );
  }

  if (sessions.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center p-6">
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>No computer sessions</EmptyTitle>
            <EmptyDescription>
              Ask Intelligence to call computer_session_create. An agent
              desktop opens here; Drive embeds noVNC so you can use it.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary" className="gap-1">
          <MonitorIcon data-icon="inline-start" />
          {active?.title || "Desktop"}
        </Badge>
        <Badge variant="outline">{active?.mode}</Badge>
        <div className="ms-auto flex flex-wrap gap-1">
          <Button size="sm" variant="outline" onClick={() => void refresh()}>
            <RefreshCwIcon data-icon="inline-start" />
            Refresh
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!active || active.mode === "paused"}
            onClick={() => void setMode("paused")}
          >
            <PauseIcon data-icon="inline-start" />
            Pause
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!active || active.mode === "human"}
            onClick={() => void setMode("human")}
          >
            <HandIcon data-icon="inline-start" />
            Drive
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!active || active.mode === "agent"}
            onClick={() => void setMode("agent")}
          >
            <PlayIcon data-icon="inline-start" />
            Resume
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={!active}
            onClick={() => void stopSession()}
          >
            <SquareIcon data-icon="inline-start" />
            Stop
          </Button>
        </div>
      </div>
      <div
        className={cn(
          "relative min-h-[280px] flex-1 overflow-hidden rounded-2xl border border-border/70 bg-card/30",
          active?.mode === "human" && "ring-2 ring-primary"
        )}
      >
        {active?.novncUrl ? (
          <iframe
            title="Computer Use noVNC"
            src={active.novncUrl}
            className="size-full border-0"
            allow="clipboard-read; clipboard-write"
          />
        ) : active?.screenshotDataUrl ? (
          <img
            src={active.screenshotDataUrl}
            alt="Computer session"
            className="size-full object-contain object-top"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-sm text-muted-foreground">
            Waiting for desktop frame…
          </div>
        )}
      </div>
    </div>
  );
}
