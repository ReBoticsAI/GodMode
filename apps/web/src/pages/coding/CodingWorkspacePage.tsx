import { useCallback, useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ChevronRightIcon,
  FileIcon,
  FolderIcon,
  FolderPlusIcon,
  FilePlusIcon,
  PencilIcon,
  SaveIcon,
  Trash2Icon,
  GitBranchIcon,
  RefreshCwIcon,
} from "lucide-react";
import { Page, PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  createCodingDir,
  createCodingFile,
  deleteCodingPath,
  fetchCodingFile,
  fetchCodingTree,
  fetchCodingGitDiff,
  fetchCodingGitStatus,
  renameCodingPath,
  saveCodingFile,
  ApiError,
  type CodingGitStatus,
  type CodingTreeEntry,
} from "@/api";
import { toast } from "sonner";
import { CodingTerminalPanel } from "./CodingTerminalPanel";

type DialogMode = "new-file" | "new-folder" | "rename" | "delete" | null;

function TreeNode({
  entry,
  depth,
  selectedPath,
  onSelectFile,
  onRefreshParent,
}: {
  entry: CodingTreeEntry;
  depth: number;
  selectedPath: string | null;
  onSelectFile: (path: string) => void;
  onRefreshParent: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [children, setChildren] = useState<CodingTreeEntry[] | null>(null);
  const [loadingKids, setLoadingKids] = useState(false);

  const loadChildren = useCallback(async () => {
    setLoadingKids(true);
    try {
      const res = await fetchCodingTree(entry.path);
      setChildren(res.entries);
    } catch (err) {
      toast.error((err as Error).message);
      setChildren([]);
    } finally {
      setLoadingKids(false);
    }
  }, [entry.path]);

  useEffect(() => {
    if (open && children === null) void loadChildren();
  }, [open, children, loadChildren]);

  if (entry.type === "file") {
    return (
      <button
        type="button"
        className={cn(
          "flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-sm hover:bg-muted",
          selectedPath === entry.path && "bg-muted font-medium"
        )}
        style={{ paddingLeft: 8 + depth * 12 }}
        onClick={() => onSelectFile(entry.path)}
      >
        <FileIcon className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">{entry.name}</span>
      </button>
    );
  }

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger
        className="flex w-full items-center gap-1 rounded-md px-2 py-1 text-left text-sm hover:bg-muted"
        style={{ paddingLeft: 8 + depth * 12 }}
      >
        <ChevronRightIcon
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-90"
          )}
        />
        <FolderIcon className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">{entry.name}</span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        {loadingKids && (
          <div
            className="px-2 py-1 text-xs text-muted-foreground"
            style={{ paddingLeft: 20 + depth * 12 }}
          >
            Loading…
          </div>
        )}
        {children?.map((child) => (
          <TreeNode
            key={child.path}
            entry={child}
            depth={depth + 1}
            selectedPath={selectedPath}
            onSelectFile={onSelectFile}
            onRefreshParent={() => {
              void loadChildren();
              onRefreshParent();
            }}
          />
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

function FilePreview({
  path,
  content,
}: {
  path: string | null;
  content: string;
}) {
  if (!path) {
    return (
      <Empty className="flex-1 border-0">
        <EmptyHeader>
          <EmptyTitle>Select a file</EmptyTitle>
          <EmptyDescription>
            Open a file to render a preview here.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  const extension = path.split(".").pop()?.toLowerCase();
  if (extension === "md" || extension === "markdown") {
    return (
      <ScrollArea className="min-h-[24rem] flex-1 rounded-md border p-4">
        <div className="mx-auto max-w-3xl space-y-2 text-sm leading-relaxed">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
        </div>
      </ScrollArea>
    );
  }

  if (extension === "html" || extension === "htm") {
    return (
      <iframe
        title={`Preview ${path}`}
        srcDoc={content}
        sandbox=""
        className="min-h-[24rem] w-full flex-1 rounded-md border bg-white"
      />
    );
  }

  return (
    <ScrollArea className="min-h-[24rem] flex-1 rounded-md border bg-muted/30">
      <pre className="whitespace-pre-wrap p-3 font-mono text-xs">
        {content || "(empty file)"}
      </pre>
    </ScrollArea>
  );
}

export default function CodingWorkspacePage({
  embedded = false,
}: {
  embedded?: boolean;
} = {}) {
  const [rootEntries, setRootEntries] = useState<CodingTreeEntry[]>([]);
  const [codingRoot, setCodingRoot] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [savedContent, setSavedContent] = useState("");
  const [fileLoading, setFileLoading] = useState(false);
  const [treeKey, setTreeKey] = useState(0);

  const [dialog, setDialog] = useState<DialogMode>(null);
  const [dialogValue, setDialogValue] = useState("");
  const [gitStatus, setGitStatus] = useState<CodingGitStatus | null>(null);
  const [gitDiff, setGitDiff] = useState("");
  const [gitError, setGitError] = useState<string | null>(null);
  const [gitLoading, setGitLoading] = useState(false);

  const dirty = selectedPath !== null && content !== savedContent;

  const refreshTree = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchCodingTree(".");
      setRootEntries(res.entries);
      setCodingRoot(res.root);
      setDenied(false);
      setTreeKey((k) => k + 1);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) setDenied(true);
      toast.error((err as Error).message);
      setRootEntries([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshTree();
  }, [refreshTree]);

  const refreshGit = useCallback(async () => {
    setGitLoading(true);
    try {
      const [status, diff] = await Promise.all([
        fetchCodingGitStatus(),
        fetchCodingGitDiff(),
      ]);
      setGitStatus(status);
      setGitDiff(diff.diff);
      setGitError(null);
    } catch (err) {
      setGitStatus(null);
      setGitDiff("");
      setGitError((err as Error).message);
    } finally {
      setGitLoading(false);
    }
  }, []);

  const openFile = useCallback(async (path: string) => {
    if (dirty) {
      const ok = window.confirm("Discard unsaved changes?");
      if (!ok) return;
    }
    setFileLoading(true);
    setSelectedPath(path);
    try {
      const res = await fetchCodingFile(path);
      setContent(res.content);
      setSavedContent(res.content);
    } catch (err) {
      toast.error((err as Error).message);
      setSelectedPath(null);
      setContent("");
      setSavedContent("");
    } finally {
      setFileLoading(false);
    }
  }, [dirty]);

  const save = useCallback(async () => {
    if (!selectedPath) return;
    try {
      await saveCodingFile(selectedPath, content);
      setSavedContent(content);
      toast.success("Saved");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }, [selectedPath, content]);

  const openDialog = (mode: DialogMode) => {
    if (mode === "rename" && selectedPath) {
      setDialogValue(selectedPath);
    } else if (mode === "new-file") {
      const base = selectedPath?.includes("/")
        ? selectedPath.slice(0, selectedPath.lastIndexOf("/") + 1)
        : "";
      setDialogValue(`${base}untitled.txt`);
    } else if (mode === "new-folder") {
      setDialogValue("new-folder");
    } else {
      setDialogValue(selectedPath ?? "");
    }
    setDialog(mode);
  };

  const runDialog = async () => {
    try {
      if (dialog === "new-file") {
        const path = dialogValue.trim().replace(/\\/g, "/");
        await createCodingFile(path, "");
        toast.success("File created");
        await refreshTree();
        await openFile(path);
      } else if (dialog === "new-folder") {
        const path = dialogValue.trim().replace(/\\/g, "/");
        await createCodingDir(path);
        toast.success("Folder created");
        await refreshTree();
      } else if (dialog === "rename" && selectedPath) {
        const to = dialogValue.trim().replace(/\\/g, "/");
        await renameCodingPath(selectedPath, to);
        toast.success("Renamed");
        setSelectedPath(to);
        setSavedContent(content);
        await refreshTree();
      } else if (dialog === "delete" && selectedPath) {
        await deleteCodingPath(selectedPath);
        toast.success("Deleted");
        setSelectedPath(null);
        setContent("");
        setSavedContent("");
        await refreshTree();
      }
      setDialog(null);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  if (denied) {
    const deniedBody = (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>Coding disabled</EmptyTitle>
          <EmptyDescription>
            This installation has SaaS code access turned off. File browse,
            edit, and the Terminal command runner stay blocked until platform
            policy allows them.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
    if (embedded) return deniedBody;
    return (
      <Page>
        <PageHeader title="Coding" description="Browse and edit the coding workspace." />
        {deniedBody}
      </Page>
    );
  }

  const workspace = (
    <>
      <Tabs defaultValue="files" className="flex min-h-0 flex-1 flex-col gap-4">
        <TabsList variant="line" className="w-full shrink-0 justify-start">
          <TabsTrigger value="files">Files</TabsTrigger>
          <TabsTrigger value="preview">Preview</TabsTrigger>
          <TabsTrigger value="git" onClick={() => void refreshGit()}>
            Git
          </TabsTrigger>
          {!embedded ? (
            <TabsTrigger value="terminal">Terminal</TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="files" className="mt-0 min-h-0 flex-1">
          <div className="flex min-h-[28rem] flex-col gap-4 md:flex-row md:items-stretch">
            <aside className="flex w-full shrink-0 flex-col gap-2 rounded-2xl border border-border/70 bg-card/40 md:w-64">
              <div className="flex items-center gap-1 border-b p-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => openDialog("new-file")}
                >
                  <FilePlusIcon data-icon="inline-start" />
                  File
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => openDialog("new-folder")}
                >
                  <FolderPlusIcon data-icon="inline-start" />
                  Folder
                </Button>
              </div>
              <ScrollArea className="h-64 md:h-[calc(100%-3rem)]">
                <div key={treeKey} className="p-1">
                  {loading && (
                    <p className="px-2 py-1 text-xs text-muted-foreground">
                      Loading tree…
                    </p>
                  )}
                  {!loading && rootEntries.length === 0 && (
                    <div className="flex flex-col gap-1 px-2 py-2">
                      <p className="text-xs font-medium text-foreground">
                        Empty tenant workspace
                      </p>
                      <p className="text-[11px] leading-snug text-muted-foreground">
                        This is the sandboxed coding root for the active tenant
                        (not the GodMode install tree). Use + File / + Folder, or
                        let agents scaffold here.
                      </p>
                    </div>
                  )}
                  {rootEntries.map((entry) => (
                    <TreeNode
                      key={entry.path}
                      entry={entry}
                      depth={0}
                      selectedPath={selectedPath}
                      onSelectFile={(p) => void openFile(p)}
                      onRefreshParent={() => void refreshTree()}
                    />
                  ))}
                </div>
              </ScrollArea>
              {codingRoot ? (
                <p
                  className="truncate border-t px-2 py-1.5 text-[10px] text-muted-foreground"
                  title={codingRoot}
                >
                  Root: {codingRoot}
                </p>
              ) : null}
            </aside>

            <section className="flex min-w-0 flex-1 flex-col gap-2 rounded-2xl border border-border/70 bg-card/40 p-3">
              {!selectedPath ? (
                <Empty className="flex-1 border-0">
                  <EmptyHeader>
                    <EmptyTitle>Select a file</EmptyTitle>
                    <EmptyDescription>
                      Open a file from the tree to edit it here. Saves write through
                      the same sandboxed coding root agents use.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="min-w-0 flex-1 truncate text-xs">
                      {selectedPath}
                    </code>
                    {dirty ? <Badge variant="secondary">Unsaved</Badge> : null}
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void save()}
                      disabled={!dirty || fileLoading}
                    >
                      <SaveIcon data-icon="inline-start" />
                      Save
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openDialog("rename")}
                    >
                      <PencilIcon data-icon="inline-start" />
                      Rename
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      onClick={() => openDialog("delete")}
                    >
                      <Trash2Icon data-icon="inline-start" />
                      Delete
                    </Button>
                  </div>
                  <Textarea
                    className="min-h-[24rem] flex-1 font-mono text-xs"
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    disabled={fileLoading}
                    spellCheck={false}
                  />
                </>
              )}
            </section>
          </div>
        </TabsContent>

        <TabsContent
          value="preview"
          className="mt-0 flex min-h-[28rem] flex-col gap-2"
        >
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <code className="min-w-0 flex-1 truncate">{selectedPath ?? "No file selected"}</code>
            {dirty ? <Badge variant="secondary">Unsaved changes</Badge> : null}
          </div>
          <FilePreview path={selectedPath} content={content} />
        </TabsContent>

        <TabsContent value="git" className="mt-0">
          <section className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-card/40 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <GitBranchIcon className="size-4 text-muted-foreground" />
              <span className="text-sm font-medium">
                {gitStatus?.branch ?? "No branch"}
              </span>
              {gitStatus ? (
                <>
                  <Badge variant="secondary">{gitStatus.summary}</Badge>
                  {gitStatus.ahead > 0 ? (
                    <Badge variant="outline">ahead {gitStatus.ahead}</Badge>
                  ) : null}
                  {gitStatus.behind > 0 ? (
                    <Badge variant="outline">behind {gitStatus.behind}</Badge>
                  ) : null}
                </>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="ml-auto"
                onClick={() => void refreshGit()}
                disabled={gitLoading}
              >
                <RefreshCwIcon data-icon="inline-start" />
                Refresh
              </Button>
            </div>
            {gitError ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyTitle>Git unavailable</EmptyTitle>
                  <EmptyDescription>{gitError}</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <>
                <p className="text-xs text-muted-foreground">
                  Inspect diffs here. Approve branch, commit, and push from
                  Intelligence tool confirms (Authority coding kill still stops
                  the cycle). Opening a host review request is a separate
                  connector when installed.
                </p>
                <ScrollArea className="h-[28rem] rounded-md border bg-muted/30">
                  <pre className="whitespace-pre-wrap p-3 font-mono text-xs">
                    {gitLoading
                      ? "Loading git diff…"
                      : gitDiff || "(no diff)"}
                  </pre>
                </ScrollArea>
              </>
            )}
          </section>
        </TabsContent>

        {!embedded ? (
          <TabsContent value="terminal" className="mt-0">
            <CodingTerminalPanel />
          </TabsContent>
        ) : null}
      </Tabs>

      <Dialog open={dialog !== null} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dialog === "new-file" && "New file"}
              {dialog === "new-folder" && "New folder"}
              {dialog === "rename" && "Rename"}
              {dialog === "delete" && "Delete"}
            </DialogTitle>
          </DialogHeader>
          {dialog === "delete" ? (
            <p className="text-sm text-muted-foreground">
              Delete <code className="text-foreground">{selectedPath}</code>?
              Directories must be empty.
            </p>
          ) : (
            <Input
              value={dialogValue}
              onChange={(e) => setDialogValue(e.target.value)}
              placeholder={
                dialog === "rename" ? "New path" : "Relative path"
              }
              autoFocus
            />
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant={dialog === "delete" ? "destructive" : "default"}
              onClick={() => void runDialog()}
            >
              {dialog === "delete" ? "Delete" : "Confirm"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );

  if (embedded) {
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {workspace}
      </div>
    );
  }

  return (
    <Page>
      <PageHeader
        title="Coding"
        description="Browse files, inspect git, and run sandboxed shell commands in the active coding root."
      />
      {workspace}
    </Page>
  );
}
