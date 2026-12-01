import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  defaultTitleForCanvasKind,
  isCanvasStageKind,
} from "@/lib/canvas-stage-surfaces";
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

  const canvas = useMemo((): CollaborationCanvasState => {
    if (!drawerOpen) return { ...DEFAULT_CANVAS, open: false };
    const tab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
    if (!tab) return { ...DEFAULT_CANVAS, open: true };
    return tabToState(tab, true);
  }, [tabs, activeTabId, drawerOpen]);

  const openCanvas = useCallback(
    (opts?: OpenCanvasOpts) => {
      setTabs((prev) => {
        if (opts?.tabId) {
          const existing = prev.find((t) => t.id === opts.tabId);
          if (existing) {
            setActiveTabId(existing.id);
            return prev.map((t) =>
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
            );
          }
        }

        if (opts?.kind && isCanvasStageKind(opts.kind)) {
          const match = prev.find(
            (t) =>
              t.kind === opts.kind &&
              (opts.sessionId
                ? t.sessionId === opts.sessionId
                : true)
          );
          if (match) {
            setActiveTabId(match.id);
            return prev.map((t) =>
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
            );
          }
        }

        const id = opts?.tabId ?? newTabId();
        const kind = opts?.kind ?? "image";
        const next: CollaborationCanvasTab = {
          id,
          kind,
          title: opts?.title ?? defaultTitleForCanvasKind(kind),
          body: opts?.body ?? "",
          sessionId: opts?.sessionId ?? null,
        };
        setActiveTabId(id);
        return [...prev, next];
      });
      setDrawerOpen(true);
      chrome?.openCanvasDrawer();
    },
    [chrome]
  );

  const closeCanvas = useCallback(() => {
    setDrawerOpen(false);
    if (chrome?.drawer?.kind === "canvas") {
      chrome.closeDrawer();
    }
  }, [chrome]);

  const closeTab = useCallback(
    (tabId: string) => {
      setTabs((prev) => {
        const next = prev.filter((t) => t.id !== tabId);
        setActiveTabId((cur) => {
          if (cur !== tabId) return cur;
          return next[next.length - 1]?.id ?? null;
        });
        if (next.length === 0) {
          setDrawerOpen(false);
          if (chrome?.drawer?.kind === "canvas") {
            chrome.closeDrawer();
          }
        }
        return next;
      });
    },
    [chrome]
  );

  const focusTab = useCallback(
    (tabId: string) => {
      setActiveTabId(tabId);
      setDrawerOpen(true);
      chrome?.openCanvasDrawer();
    },
    [chrome]
  );

  const patchActive = useCallback(
    (patch: Partial<CollaborationCanvasTab>) => {
      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTabId ? { ...t, ...patch } : t
        )
      );
    },
    [activeTabId]
  );

  const setCanvasKind = useCallback(
    (kind: CollaborationCanvasKind) => {
      // Stage kinds keep one durable tab each so switching Write ↔ Browser
      // does not destroy the other session. Media kinds still retarget the
      // active tab (or open a blank one). Always openCanvas when the drawer
      // showed Canvas without seeding a tab (chrome-only openCanvasDrawer).
      if (isCanvasStageKind(kind)) {
        openCanvas({ kind, title: defaultTitleForCanvasKind(kind) });
        return;
      }
      if (!activeTabId || !drawerOpen) {
        openCanvas({ kind });
        return;
      }
      patchActive({ kind });
    },
    [activeTabId, drawerOpen, openCanvas, patchActive]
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
