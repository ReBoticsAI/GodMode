import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useOptionalChatShellChrome } from "./chat-shell-chrome-context";

export type CollaborationCanvasKind =
  | "image"
  | "video"
  | "audio"
  | "write"
  | "browser"
  | "computer"
  | "terminal";

export type CollaborationCanvasTab = {
  id: string;
  kind: CollaborationCanvasKind;
  title: string;
  body: string;
  /** Session id when the tab mirrors a live browser, computer, or terminal stage. */
  sessionId?: string | null;
};

export type CollaborationCanvasState = {
  open: boolean;
  kind: CollaborationCanvasKind;
  title: string;
  body: string;
  sessionId?: string | null;
};

type OpenCanvasOpts = {
  kind?: CollaborationCanvasKind;
  title?: string;
  body?: string;
  sessionId?: string | null;
  /** Reuse an existing tab with this id when set. */
  tabId?: string;
};

type CollaborationCanvasContextValue = {
  canvas: CollaborationCanvasState;
  tabs: CollaborationCanvasTab[];
  activeTabId: string | null;
  openCanvas: (opts?: OpenCanvasOpts) => void;
  closeCanvas: () => void;
  closeTab: (tabId: string) => void;
  focusTab: (tabId: string) => void;
  setCanvasKind: (kind: CollaborationCanvasKind) => void;
  setCanvasTitle: (title: string) => void;
  setCanvasBody: (body: string) => void;
};

const DEFAULT_CANVAS: CollaborationCanvasState = {
  open: false,
  kind: "image",
  title: "Untitled",
  body: "",
  sessionId: null,
};

function newTabId(): string {
  return `canvas-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function tabToState(
  tab: CollaborationCanvasTab,
  open: boolean
): CollaborationCanvasState {
  return {
    open,
    kind: tab.kind,
    title: tab.title,
    body: tab.body,
    sessionId: tab.sessionId ?? null,
  };
}

const CollaborationCanvasContext =
  createContext<CollaborationCanvasContextValue | null>(null);

export function CollaborationCanvasProvider({
  children,
}: {
  children: ReactNode;
}) {
  const chrome = useOptionalChatShellChrome();
  const [tabs, setTabs] = useState<CollaborationCanvasTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  // The tab list and selection must move together. Deriving them inside one
  // state updater made StrictMode double-invoke generate two ids, so the
  // selected id never matched a tab and the kind strip looked frozen.
  const tabsRef = useRef<CollaborationCanvasTab[]>([]);
  const activeTabIdRef = useRef<string | null>(null);

  const canvas = useMemo((): CollaborationCanvasState => {
    if (!drawerOpen) return { ...DEFAULT_CANVAS, open: false };
    const tab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
    if (!tab) return { ...DEFAULT_CANVAS, open: true };
    return tabToState(tab, true);
  }, [tabs, activeTabId, drawerOpen]);

  const commitTabs = useCallback(
    (next: CollaborationCanvasTab[], nextActiveId: string | null) => {
      tabsRef.current = next;
      activeTabIdRef.current = nextActiveId;
      setTabs(next);
      setActiveTabId(nextActiveId);
    },
    []
  );

  const showCanvas = useCallback(() => {
    setDrawerOpen(true);
    chrome?.openCanvasDrawer();
  }, [chrome]);

  const openCanvas = useCallback(
    (opts?: OpenCanvasOpts) => {
      const prev = tabsRef.current;

      if (opts?.tabId) {
        const existing = prev.find((t) => t.id === opts.tabId);
        if (existing) {
          commitTabs(
            prev.map((t) =>
              t.id === existing.id
                ? {
                    ...t,
                    kind: opts.kind ?? t.kind,
                    title: opts.title ?? t.title,
                    body: opts.body ?? t.body,
                    sessionId:
                      opts.sessionId !== undefined
                        ? opts.sessionId
                        : t.sessionId,
                  }
                : t
            ),
            existing.id
          );
          showCanvas();
          return;
        }
      }

      if (
        opts?.kind === "write" ||
        opts?.kind === "browser" ||
        opts?.kind === "computer" ||
        opts?.kind === "terminal"
      ) {
        const match = prev.find(
          (t) =>
            t.kind === opts.kind &&
            (opts.sessionId ? t.sessionId === opts.sessionId : true)
        );
        if (match) {
          commitTabs(
            prev.map((t) =>
              t.id === match.id
                ? {
                    ...t,
                    title: opts.title ?? t.title,
                    sessionId:
                      opts.sessionId !== undefined
                        ? opts.sessionId
                        : t.sessionId,
                  }
                : t
            ),
            match.id
          );
          showCanvas();
          return;
        }
      }

      // A bare open (Directory row, composer menu) restores the working tab
      // instead of stacking a new blank Image canvas each time.
      const hasRequest = Boolean(
        opts &&
          (opts.kind !== undefined ||
            opts.title !== undefined ||
            opts.body !== undefined ||
            opts.sessionId !== undefined)
      );
      if (!hasRequest) {
        const current =
          prev.find((t) => t.id === activeTabIdRef.current) ??
          prev[prev.length - 1];
        if (current) {
          commitTabs(prev, current.id);
          showCanvas();
          return;
        }
      }

      const id = opts?.tabId ?? newTabId();
      const next: CollaborationCanvasTab = {
        id,
        kind: opts?.kind ?? "image",
        title:
          opts?.title ??
          (opts?.kind === "write"
            ? "Write"
            : opts?.kind === "browser"
              ? "Browser"
              : opts?.kind === "computer"
                ? "Computer"
                : opts?.kind === "terminal"
                  ? "Terminal"
                  : "Untitled"),
        body: opts?.body ?? "",
        sessionId: opts?.sessionId ?? null,
      };
      commitTabs([...prev, next], id);
      showCanvas();
    },
    [commitTabs, showCanvas]
  );

  const closeCanvas = useCallback(() => {
    setDrawerOpen(false);
    if (chrome?.drawer?.kind === "canvas") {
      chrome.closeDrawer();
    }
  }, [chrome]);

  const closeTab = useCallback(
    (tabId: string) => {
      const prev = tabsRef.current;
      const next = prev.filter((t) => t.id !== tabId);
      const nextActiveId =
        activeTabIdRef.current === tabId
          ? next[next.length - 1]?.id ?? null
          : activeTabIdRef.current;
      if (next.length === 0) {
        tabsRef.current = next;
        activeTabIdRef.current = null;
        setTabs(next);
        setActiveTabId(null);
        setDrawerOpen(false);
        if (chrome?.drawer?.kind === "canvas") {
          chrome.closeDrawer();
        }
        return;
      }
      commitTabs(next, nextActiveId);
    },
    [chrome, commitTabs]
  );

  const focusTab = useCallback(
    (tabId: string) => {
      if (!tabsRef.current.some((t) => t.id === tabId)) return;
      commitTabs(tabsRef.current, tabId);
      showCanvas();
    },
    [commitTabs, showCanvas]
  );

  const patchActive = useCallback(
    (patch: Partial<CollaborationCanvasTab>) => {
      const id =
        activeTabIdRef.current ??
        tabsRef.current[tabsRef.current.length - 1]?.id ??
        null;
      if (!id) return;
      const next = tabsRef.current.map((t) =>
        t.id === id ? { ...t, ...patch } : t
      );
      commitTabs(next, id);
    },
    [commitTabs]
  );

  const setCanvasKind = useCallback(
    (kind: CollaborationCanvasKind) => {
      if (!activeTabIdRef.current) {
        openCanvas({ kind });
        return;
      }
      patchActive({ kind });
    },
    [openCanvas, patchActive]
  );

  const setCanvasTitle = useCallback(
    (title: string) => {
      patchActive({ title });
    },
    [patchActive]
  );

  const setCanvasBody = useCallback(
    (body: string) => {
      patchActive({ body });
    },
    [patchActive]
  );

  const value = useMemo(
    () => ({
      canvas,
      tabs,
      activeTabId,
      openCanvas,
      closeCanvas,
      closeTab,
      focusTab,
      setCanvasKind,
      setCanvasTitle,
      setCanvasBody,
    }),
    [
      canvas,
      tabs,
      activeTabId,
      openCanvas,
      closeCanvas,
      closeTab,
      focusTab,
      setCanvasKind,
      setCanvasTitle,
      setCanvasBody,
    ]
  );

  return (
    <CollaborationCanvasContext.Provider value={value}>
      {children}
    </CollaborationCanvasContext.Provider>
  );
}

export function useCollaborationCanvas() {
  const ctx = useContext(CollaborationCanvasContext);
  if (!ctx) {
    throw new Error(
      "useCollaborationCanvas must be used within CollaborationCanvasProvider"
    );
  }
  return ctx;
}

/** Optional hook when the provider may be absent (e.g. floating Graph panel). */
export function useOptionalCollaborationCanvas() {
  return useContext(CollaborationCanvasContext);
}
