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

/** Tabs + focus must update together. Split setState caused dogfood P1. */
export type CollaborationCanvasStore = {
  tabs: CollaborationCanvasTab[];
  activeTabId: string | null;
  drawerOpen: boolean;
};

const DEFAULT_CANVAS: CollaborationCanvasState = {
  open: false,
  kind: "image",
  title: "Untitled",
  body: "",
  sessionId: null,
};

export const EMPTY_CANVAS_STORE: CollaborationCanvasStore = {
  tabs: [],
  activeTabId: null,
  drawerOpen: false,
};

export function newTabId(): string {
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

export function canvasStateFromStore(
  store: CollaborationCanvasStore
): CollaborationCanvasState {
  if (!store.drawerOpen) return { ...DEFAULT_CANVAS, open: false };
  const tab =
    store.tabs.find((t) => t.id === store.activeTabId) ?? store.tabs[0];
  if (!tab) return { ...DEFAULT_CANVAS, open: true };
  return tabToState(tab, true);
}

/** Pure open reducer: never nest setActiveTabId inside setTabs. */
export function reduceOpenCanvas(
  prev: CollaborationCanvasStore,
  opts?: OpenCanvasOpts,
  createId: () => string = newTabId
): CollaborationCanvasStore {
  if (opts?.tabId) {
    const existing = prev.tabs.find((t) => t.id === opts.tabId);
    if (existing) {
      return {
        drawerOpen: true,
        activeTabId: existing.id,
        tabs: prev.tabs.map((t) =>
          t.id === existing.id
            ? {
                ...t,
                kind: opts.kind ?? t.kind,
                title: opts.title ?? t.title,
                body: opts.body ?? t.body,
                sessionId:
                  opts.sessionId !== undefined ? opts.sessionId : t.sessionId,
              }
            : t
        ),
      };
    }
  }

  if (opts?.kind && isCanvasStageKind(opts.kind)) {
    const match = prev.tabs.find(
      (t) =>
        t.kind === opts.kind &&
        (opts.sessionId ? t.sessionId === opts.sessionId : true)
    );
    if (match) {
      return {
        drawerOpen: true,
        activeTabId: match.id,
        tabs: prev.tabs.map((t) =>
          t.id === match.id
            ? {
                ...t,
                title: opts.title ?? t.title,
                sessionId:
                  opts.sessionId !== undefined ? opts.sessionId : t.sessionId,
              }
            : t
        ),
      };
    }
  }

  const id = opts?.tabId ?? createId();
  const kind = opts?.kind ?? "image";
  const next: CollaborationCanvasTab = {
    id,
    kind,
    title: opts?.title ?? defaultTitleForCanvasKind(kind),
    body: opts?.body ?? "",
    sessionId: opts?.sessionId ?? null,
  };
  return {
    drawerOpen: true,
    activeTabId: id,
    tabs: [...prev.tabs, next],
  };
}

export function reduceCloseTab(
  prev: CollaborationCanvasStore,
  tabId: string
): CollaborationCanvasStore {
  const tabs = prev.tabs.filter((t) => t.id !== tabId);
  const activeTabId =
    prev.activeTabId === tabId
      ? (tabs[tabs.length - 1]?.id ?? null)
      : prev.activeTabId;
  return {
    tabs,
    activeTabId,
    drawerOpen: tabs.length === 0 ? false : prev.drawerOpen,
  };
}

export function reducePatchActive(
  prev: CollaborationCanvasStore,
  patch: Partial<CollaborationCanvasTab>
): CollaborationCanvasStore {
  if (!prev.activeTabId) return prev;
  return {
    ...prev,
    tabs: prev.tabs.map((t) =>
      t.id === prev.activeTabId ? { ...t, ...patch } : t
    ),
  };
}

export function reduceSetCanvasKind(
  prev: CollaborationCanvasStore,
  kind: CollaborationCanvasKind,
  createId: () => string = newTabId
): CollaborationCanvasStore {
  if (isCanvasStageKind(kind)) {
    return reduceOpenCanvas(
      prev,
      { kind, title: defaultTitleForCanvasKind(kind) },
      createId
    );
  }
  if (!prev.activeTabId || !prev.drawerOpen) {
    return reduceOpenCanvas(prev, { kind }, createId);
  }
  return reducePatchActive(prev, { kind });
}

const CollaborationCanvasContext =
  createContext<CollaborationCanvasContextValue | null>(null);

export function CollaborationCanvasProvider({
  children,
}: {
  children: ReactNode;
}) {
  const chrome = useOptionalChatShellChrome();
  const [store, setStore] = useState<CollaborationCanvasStore>(EMPTY_CANVAS_STORE);

  const canvas = useMemo(() => canvasStateFromStore(store), [store]);

  const openCanvas = useCallback(
    (opts?: OpenCanvasOpts) => {
      setStore((prev) => reduceOpenCanvas(prev, opts));
      chrome?.openCanvasDrawer();
    },
    [chrome]
  );

  const closeCanvas = useCallback(() => {
    setStore((prev) => ({ ...prev, drawerOpen: false }));
    if (chrome?.drawer?.kind === "canvas") {
      chrome.closeDrawer();
    }
  }, [chrome]);

  const closeTab = useCallback(
    (tabId: string) => {
      setStore((prev) => {
        const next = reduceCloseTab(prev, tabId);
        if (next.tabs.length === 0 && chrome?.drawer?.kind === "canvas") {
          chrome.closeDrawer();
        }
        return next;
      });
    },
    [chrome]
  );

  const focusTab = useCallback(
    (tabId: string) => {
      setStore((prev) => ({
        ...prev,
        activeTabId: tabId,
        drawerOpen: true,
      }));
      chrome?.openCanvasDrawer();
    },
    [chrome]
  );

  const setCanvasKind = useCallback(
    (kind: CollaborationCanvasKind) => {
      setStore((prev) => reduceSetCanvasKind(prev, kind));
      chrome?.openCanvasDrawer();
    },
    [chrome]
  );

  const setCanvasTitle = useCallback((title: string) => {
    setStore((prev) => reducePatchActive(prev, { title }));
  }, []);

  const setCanvasBody = useCallback((body: string) => {
    setStore((prev) => reducePatchActive(prev, { body }));
  }, []);

  const value = useMemo(
    () => ({
      canvas,
      tabs: store.tabs,
      activeTabId: store.activeTabId,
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
      store.tabs,
      store.activeTabId,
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
