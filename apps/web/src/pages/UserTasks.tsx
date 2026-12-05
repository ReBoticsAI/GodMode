import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FolderGit2,
  FolderKanban,
  Link2Off,
  Loader2,
  Plus,
  RefreshCw,
  Settings2,
} from "lucide-react";
import { ProjectsBoard } from "@/components/intelligence/projects/ProjectsBoard";
import { Page, PageHeader } from "@/components/PageHeader";
import { ShareDialog } from "@/components/ShareDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTenant } from "@/lib/tenant-context";
import {
  archiveUserTaskBoard,
  createUserTaskBoard,
  fetchGithubIntegrationStatus,
  fetchGithubProjectMeta,
  fetchGithubProjectsList,
  fetchUserProjects,
  linkUserBoardGithub,
  renameUserTaskBoard,
  syncUserBoardGithub,
  unlinkUserBoardGithub,
  updateUserBoardColumns,
  updateUserBoardStatusMap,
  type UserTaskBoard,
} from "@/api";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { Surface } from "@/components/ui/surface";

const GITHUB_SYNC_LEASE_MS = 10 * 60 * 1000;

type ColumnDraft = {
  id: string;
  name: string;
  sort_order: number;
  hidden: boolean;
  wip_limit: number | null;
};

function columnsFromBoard(board: UserTaskBoard | null): ColumnDraft[] {
  const raw = board?.columns_json;
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Array<{
        id: string;
        name: string;
        sort_order?: number;
        hidden?: boolean;
        wip_limit?: number | null;
      }>;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((c, i) => ({
          id: c.id,
          name: c.name,
          sort_order: Number.isFinite(c.sort_order) ? Number(c.sort_order) : i,
          hidden: Boolean(c.hidden),
          wip_limit:
            c.wip_limit != null && Number(c.wip_limit) > 0
              ? Math.floor(Number(c.wip_limit))
              : null,
        }));
      }
    } catch {
      /* fall through */
    }
  }
  return [
    { id: "backlog", name: "Backlog", sort_order: 0, hidden: false, wip_limit: null },
    { id: "ready", name: "Ready", sort_order: 1, hidden: false, wip_limit: null },
    { id: "in_progress", name: "In Progress", sort_order: 2, hidden: false, wip_limit: null },
    { id: "review", name: "Review", sort_order: 3, hidden: false, wip_limit: null },
    { id: "done", name: "Done", sort_order: 4, hidden: false, wip_limit: null },
  ];
}

function formatSyncTime(iso: string | null | undefined): string {
  if (!iso) return "never";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const delta = Date.now() - ms;
  if (delta < 60_000) return "just now";
  if (delta < 3_600_000) return `${Math.floor(delta / 60_000)}m ago`;
  if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)}h ago`;
  try {
    return new Date(ms).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function isSyncInProgress(board: UserTaskBoard | null | undefined): boolean {
  if (!board?.sync_started_at) return false;
  const started = Date.parse(board.sync_started_at);
  if (!Number.isFinite(started)) return true;
  return Date.now() - started < GITHUB_SYNC_LEASE_MS;
}

export default function UserTasksPage({
  embedded = false,
}: {
  embedded?: boolean;
} = {}) {
  const { user } = useTenant();
  const userId = user?.id ?? "";
  const [boards, setBoards] = useState<UserTaskBoard[]>([]);
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [boardName, setBoardName] = useState("");
  const [ghProjects, setGhProjects] = useState<
    Array<{ id: string; title: string; url: string; owner: string }>
  >([]);
  const [ghConnected, setGhConnected] = useState(false);
  const [linkProjectId, setLinkProjectId] = useState("");
  const [statusOptions, setStatusOptions] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [statusMap, setStatusMap] = useState<Record<string, string>>({});
  const [columnDrafts, setColumnDrafts] = useState<ColumnDraft[]>([]);
  const [busy, setBusy] = useState(false);
  const [boardKey, setBoardKey] = useState(0);

  const activeBoard = useMemo(
    () => boards.find((b) => b.id === activeBoardId) ?? null,
    [boards, activeBoardId]
  );
  const syncBusy = busy || isSyncInProgress(activeBoard);

  const reloadBoards = useCallback(async () => {
    if (!userId) return;
    const snap = await fetchUserProjects(userId, activeBoardId ?? undefined);
    setBoards((snap.projects ?? []) as UserTaskBoard[]);
    const nextId =
      snap.activeProjectId ??
      activeBoardId ??
      snap.projects?.[0]?.id ??
      null;
    setActiveBoardId(nextId);
  }, [userId, activeBoardId]);

  useEffect(() => {
    void reloadBoards().catch((err) =>
      toast.error(err instanceof Error ? err.message : "Failed to load boards")
    );
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps -- initial load

  useEffect(() => {
    void fetchGithubIntegrationStatus()
      .then((s) => setGhConnected(s.connected))
      .catch(() => setGhConnected(false));
  }, []);

  // Refresh sync health (and cards after background poll) while a board is linked.
  useEffect(() => {
    if (!activeBoard?.sync_enabled) return;
    const id = window.setInterval(() => {
      void reloadBoards().catch(() => {
        /* ignore transient poll errors */
      });
    }, 30_000);
    return () => window.clearInterval(id);
  }, [activeBoard?.sync_enabled, reloadBoards]);

  const loadStatusMeta = async (projectNodeId: string, existingMapJson?: string | null) => {
    const meta = await fetchGithubProjectMeta(projectNodeId);
    setStatusOptions(meta.statusOptions);
    let map = meta.defaultStatusMap;
    if (existingMapJson) {
      try {
        map = { ...map, ...(JSON.parse(existingMapJson) as Record<string, string>) };
      } catch {
        /* keep default */
      }
    }
    setStatusMap(map);
  };

  const createBoard = async () => {
    setBusy(true);
    try {
      const { project } = await createUserTaskBoard(newName.trim() || "New board");
      setNewName("");
      setNewOpen(false);
      setActiveBoardId(project.id);
      await reloadBoards();
      setBoardKey((k) => k + 1);
      toast.success("Board created");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create board");
    } finally {
      setBusy(false);
    }
  };

  const openSettings = async () => {
    setSettingsOpen(true);
    setBoardName(activeBoard?.name ?? "");
    setStatusOptions([]);
    setStatusMap({});
    if (userId && activeBoardId) {
      try {
        const snap = await fetchUserProjects(userId, activeBoardId);
        const all = snap.allColumns ?? snap.columns;
        if (all.length > 0) {
          setColumnDrafts(
            all.map((c, i) => ({
              id: c.id,
              name: c.name,
              sort_order: Number.isFinite(c.sort_order) ? c.sort_order : i,
              hidden: Boolean(c.hidden),
              wip_limit:
                c.wip_limit != null && Number(c.wip_limit) > 0
                  ? Math.floor(Number(c.wip_limit))
                  : null,
            }))
          );
        } else {
          setColumnDrafts(columnsFromBoard(activeBoard));
        }
      } catch {
        setColumnDrafts(columnsFromBoard(activeBoard));
      }
    } else {
      setColumnDrafts(columnsFromBoard(activeBoard));
    }
    if (ghConnected) {
      try {
        const { projects } = await fetchGithubProjectsList();
        setGhProjects(projects);
        const nodeId = activeBoard?.github_project_node_id ?? "";
        setLinkProjectId(nodeId);
        if (nodeId) {
          await loadStatusMeta(nodeId, activeBoard?.github_status_map_json);
        }
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Could not list GitHub Projects"
        );
      }
    }
  };

  const saveColumns = async () => {
    if (!activeBoardId) return;
    const named = columnDrafts
      .map((c, i) => ({
        ...c,
        name: c.name.trim(),
        sort_order: i,
      }))
      .filter((c) => c.name);
    if (named.length === 0) {
      toast.error("At least one column is required");
      return;
    }
    if (!named.some((c) => !c.hidden)) {
      toast.error("At least one visible column is required");
      return;
    }
    setBusy(true);
    try {
      await updateUserBoardColumns(activeBoardId, named);
      await reloadBoards();
      setBoardKey((k) => k + 1);
      setColumnDrafts(named);
      toast.success("Columns saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save columns");
    } finally {
      setBusy(false);
    }
  };

  const saveRename = async () => {
    if (!activeBoardId || !boardName.trim()) return;
    setBusy(true);
    try {
      await renameUserTaskBoard(activeBoardId, boardName.trim());
      await reloadBoards();
      toast.success("Board renamed");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Rename failed");
    } finally {
      setBusy(false);
    }
  };

  const linkGithub = async () => {
    if (!activeBoardId || !linkProjectId) return;
    setBusy(true);
    try {
      await linkUserBoardGithub(activeBoardId, {
        projectNodeId: linkProjectId,
        statusMap: Object.keys(statusMap).length ? statusMap : undefined,
      });
      await reloadBoards();
      await loadStatusMeta(linkProjectId);
      toast.success("Linked to GitHub Project");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Link failed");
    } finally {
      setBusy(false);
    }
  };

  const saveStatusMap = async () => {
    if (!activeBoardId) return;
    setBusy(true);
    try {
      await updateUserBoardStatusMap(activeBoardId, statusMap);
      await reloadBoards();
      toast.success("Column ↔ Status map saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save map");
    } finally {
      setBusy(false);
    }
  };

  const unlinkGithub = async () => {
    if (!activeBoardId) return;
    setBusy(true);
    try {
      await unlinkUserBoardGithub(activeBoardId);
      await reloadBoards();
      setLinkProjectId("");
      setStatusOptions([]);
      setStatusMap({});
      toast.success("Unlinked GitHub Project");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unlink failed");
    } finally {
      setBusy(false);
    }
  };

  const syncGithub = async () => {
    if (!activeBoardId) return;
    setBusy(true);
    try {
      const res = await syncUserBoardGithub(activeBoardId);
      // Soft-refresh via last_synced_at / syncRevision; do not remount the board.
      await reloadBoards();
      toast.success(
        `Synced ${res.pulled} items (${res.created} new, ${res.updated} updated)`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setBusy(false);
    }
  };

  const archiveBoard = async () => {
    if (!activeBoardId) return;
    setBusy(true);
    try {
      await archiveUserTaskBoard(activeBoardId);
      setActiveBoardId(null);
      await reloadBoards();
      setSettingsOpen(false);
      setBoardKey((k) => k + 1);
      toast.success("Board archived");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Archive failed");
    } finally {
      setBusy(false);
    }
  };

  const body = (
    <>
      {!embedded ? (
      <PageHeader
        title="Tasks"
        description="Personal kanban boards: create as many as you need; optionally sync one with a GitHub Project."
        actions={
          userId ? (
            <ShareDialog
              resourceKind="user_tasks"
              resourceId={userId}
              resourceLabel="My Tasks"
            />
          ) : null
        }
      />
      ) : null}
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Select
          value={activeBoardId ?? undefined}
          onValueChange={(v) => {
            if (!v) return;
            setActiveBoardId(v);
            setBoardKey((k) => k + 1);
          }}
        >
          <SelectTrigger className="h-8 w-[220px] text-xs">
            <SelectValue placeholder="Select board" />
          </SelectTrigger>
          <SelectContent>
            {boards.map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {b.name}
                {b.sync_enabled ? " · GitHub" : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          size="sm"
          variant="outline"
          className="h-8"
          onClick={() => setNewOpen(true)}
        >
          <Plus className="mr-1 h-3.5 w-3.5" />
          New board
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-8"
          disabled={!activeBoardId}
          onClick={() => void openSettings()}
        >
          <Settings2 className="mr-1 h-3.5 w-3.5" />
          Board
        </Button>
        {activeBoard?.sync_enabled ? (
          <>
            <Button
              size="sm"
              variant="outline"
              className="h-8"
              disabled={syncBusy}
              onClick={() => void syncGithub()}
            >
              {syncBusy ? (
                <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="mr-1 h-3.5 w-3.5" />
              )}
              Sync GitHub
            </Button>
            <span
              className={cn(
                "max-w-[280px] truncate text-xs text-muted-foreground",
                activeBoard.last_sync_error && "text-destructive"
              )}
              title={
                activeBoard.last_sync_error
                  ? activeBoard.last_sync_error
                  : activeBoard.last_synced_at
                    ? `Last synced ${activeBoard.last_synced_at}`
                    : "Not synced yet"
              }
            >
              {isSyncInProgress(activeBoard)
                ? "Syncing…"
                : activeBoard.last_sync_error
                  ? `Sync error: ${activeBoard.last_sync_error}`
                  : `Last sync ${formatSyncTime(activeBoard.last_synced_at)}`}
            </span>
          </>
        ) : null}
        {activeBoard?.github_project_url ? (
          <a
            href={activeBoard.github_project_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs text-muted-foreground hover:bg-muted"
          >
            <FolderGit2 className="h-3.5 w-3.5" />
            Open on GitHub
          </a>
        ) : null}
      </div>

      <Surface className="min-h-0 flex-1 overflow-hidden p-2">
        {activeBoardId ? (
          <ProjectsBoard
            key={`${activeBoardId}-${boardKey}`}
            scope={{ kind: "user", userId }}
            projectId={activeBoardId}
            githubSyncEnabled={Boolean(activeBoard?.sync_enabled)}
            syncRevision={activeBoard?.last_synced_at ?? null}
          />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
            <FolderKanban className="h-8 w-8 opacity-40" />
            Create a board to get started
          </div>
        )}
      </Surface>

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New board</DialogTitle>
            <DialogDescription>
              Another kanban on your personal Tasks. Link GitHub later in board
              settings if you want.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="board-name">Name</Label>
            <Input
              id="board-name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Family, Roadmap, …"
            />
          </div>
          <DialogFooter>
            <Button disabled={busy} onClick={() => void createBoard()}>
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{activeBoard?.name ?? "Board"} settings</DialogTitle>
            <DialogDescription>
              Rename this board or link it to a GitHub Project you can access.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 text-sm">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rename-board">Name</Label>
              <div className="flex gap-2">
                <Input
                  id="rename-board"
                  value={boardName}
                  onChange={(e) => setBoardName(e.target.value)}
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || !boardName.trim()}
                  onClick={() => void saveRename()}
                >
                  Save
                </Button>
              </div>
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-border/70 bg-card/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs text-muted-foreground">Columns</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs"
                  disabled={busy}
                  onClick={() =>
                    setColumnDrafts((cols) => [
                      ...cols,
                      {
                        id: `column_${Date.now()}`,
                        name: "New column",
                        sort_order: cols.length,
                        hidden: false,
                        wip_limit: null,
                      },
                    ])
                  }
                >
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Add
                </Button>
              </div>
              {activeBoard?.sync_enabled ? (
                <p className="text-[11px] text-muted-foreground">
                  Linked boards refresh names and order from GitHub Status on
                  Sync. Hide and WIP limits stay local.
                </p>
              ) : null}
              <div className="flex flex-col gap-2">
                {columnDrafts.map((col, idx) => (
                  <div
                    key={col.id}
                    className="flex flex-wrap items-center gap-2 rounded border bg-muted/20 p-2"
                  >
                    <Input
                      className="h-8 min-w-[8rem] flex-1 text-xs"
                      value={col.name}
                      onChange={(e) =>
                        setColumnDrafts((cols) =>
                          cols.map((c, i) =>
                            i === idx ? { ...c, name: e.target.value } : c
                          )
                        )
                      }
                    />
                    <Input
                      className="h-8 w-16 text-xs"
                      type="number"
                      min={1}
                      placeholder="WIP"
                      value={col.wip_limit ?? ""}
                      onChange={(e) => {
                        const v = e.target.value.trim();
                        setColumnDrafts((cols) =>
                          cols.map((c, i) =>
                            i === idx
                              ? {
                                  ...c,
                                  wip_limit:
                                    v && Number(v) > 0
                                      ? Math.floor(Number(v))
                                      : null,
                                }
                              : c
                          )
                        );
                      }}
                    />
                    <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <Checkbox
                        checked={col.hidden}
                        onCheckedChange={(v) =>
                          setColumnDrafts((cols) =>
                            cols.map((c, i) =>
                              i === idx ? { ...c, hidden: !!v } : c
                            )
                          )
                        }
                      />
                      Hide
                    </label>
                    <div className="flex gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        disabled={idx === 0}
                        onClick={() =>
                          setColumnDrafts((cols) => {
                            if (idx === 0) return cols;
                            const next = [...cols];
                            const tmp = next[idx - 1]!;
                            next[idx - 1] = next[idx]!;
                            next[idx] = tmp;
                            return next.map((c, i) => ({
                              ...c,
                              sort_order: i,
                            }));
                          })
                        }
                      >
                        Up
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        disabled={idx >= columnDrafts.length - 1}
                        onClick={() =>
                          setColumnDrafts((cols) => {
                            if (idx >= cols.length - 1) return cols;
                            const next = [...cols];
                            const tmp = next[idx + 1]!;
                            next[idx + 1] = next[idx]!;
                            next[idx] = tmp;
                            return next.map((c, i) => ({
                              ...c,
                              sort_order: i,
                            }));
                          })
                        }
                      >
                        Down
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs text-destructive"
                        disabled={columnDrafts.length <= 1}
                        onClick={() => {
                          if (
                            !window.confirm(
                              `Remove column "${col.name}"? Cards in this column will move to the first remaining column.`
                            )
                          ) {
                            return;
                          }
                          setColumnDrafts((cols) =>
                            cols.filter((_, i) => i !== idx)
                          );
                        }}
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void saveColumns()}
              >
                Save columns
              </Button>
            </div>

            {!ghConnected ? (
              <p className="text-muted-foreground">
                GitHub is not connected. Open Vault → Integrations, then
                return here.
              </p>
            ) : (
              <>
                <div className="flex flex-col gap-1.5">
                  <Label>GitHub Project</Label>
                  <Select
                    value={linkProjectId || undefined}
                    onValueChange={(v) => {
                      const id = v ?? "";
                      setLinkProjectId(id);
                      if (id) {
                        void loadStatusMeta(id).catch((err) =>
                          toast.error(
                            err instanceof Error
                              ? err.message
                              : "Could not load project fields"
                          )
                        );
                      }
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select a project" />
                    </SelectTrigger>
                    <SelectContent>
                      {ghProjects.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.owner}/{p.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {ghProjects.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No Projects found for the connected GitHub account. If
                      you expected org projects, disconnect and reconnect
                      GitHub in Vault so the newer permissions are granted.
                    </p>
                  ) : null}
                </div>

                {statusOptions.length > 0 ? (
                  <div className="flex flex-col gap-2 rounded-xl border border-border/70 bg-card/40 p-3">
                    <Label className="text-xs text-muted-foreground">
                      Column ↔ GitHub Status
                    </Label>
                    {(columnDrafts.filter((c) => !c.hidden).length > 0
                      ? columnDrafts.filter((c) => !c.hidden)
                      : columnDrafts
                    ).map((col) => (
                      <div
                        key={col.id}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="text-xs w-24 shrink-0">{col.name}</span>
                        <Select
                          value={statusMap[col.id] || undefined}
                          onValueChange={(v) =>
                            setStatusMap((m) => ({
                              ...m,
                              [col.id]: v ?? "",
                            }))
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder="Status option" />
                          </SelectTrigger>
                          <SelectContent>
                            {statusOptions.map((o) => (
                              <SelectItem key={o.id} value={o.id}>
                                {o.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                    {activeBoard?.sync_enabled ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void saveStatusMap()}
                      >
                        Save status map
                      </Button>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={busy || !linkProjectId}
                    onClick={() => void linkGithub()}
                  >
                    <FolderGit2 className="mr-1 h-3.5 w-3.5" />
                    Link & enable sync
                  </Button>
                  {activeBoard?.sync_enabled ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void unlinkGithub()}
                    >
                      <Link2Off className="mr-1 h-3.5 w-3.5" />
                      Unlink
                    </Button>
                  ) : null}
                </div>
              </>
            )}
            {activeBoard && !activeBoard.id.startsWith("user-") ? (
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive"
                disabled={busy}
                onClick={() => void archiveBoard()}
              >
                Archive board
              </Button>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );

  if (embedded) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
        {body}
      </div>
    );
  }
  return (
    <Page className="flex h-[calc(100dvh-7rem)] max-w-none flex-col gap-3 overflow-hidden">
      {body}
    </Page>
  );
}

export function TasksContent({
  embedded = false,
}: {
  embedded?: boolean;
}) {
  return <UserTasksPage embedded={embedded} />;
}
