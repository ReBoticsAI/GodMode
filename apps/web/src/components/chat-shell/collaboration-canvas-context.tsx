import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type CollaborationCanvasKind =
  | "document"
  | "code"
  | "image"
  | "video"
  | "audio"
  | "browser"
  | "computer";

export type CollaborationCanvasState = {
  open: boolean;
  kind: CollaborationCanvasKind;
  title: string;
  body: string;
};

type CollaborationCanvasContextValue = {
  canvas: CollaborationCanvasState;
  openCanvas: (opts?: {
    kind?: CollaborationCanvasKind;
    title?: string;
    body?: string;
  }) => void;
  closeCanvas: () => void;
  setCanvasKind: (kind: CollaborationCanvasKind) => void;
  setCanvasTitle: (title: string) => void;
  setCanvasBody: (body: string) => void;
};

const DEFAULT_CANVAS: CollaborationCanvasState = {
  open: false,
  kind: "document",
  title: "Untitled",
  body: "",
};

const CollaborationCanvasContext =
  createContext<CollaborationCanvasContextValue | null>(null);

export function CollaborationCanvasProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [canvas, setCanvas] = useState<CollaborationCanvasState>(DEFAULT_CANVAS);

  const openCanvas = useCallback(
    (opts?: {
      kind?: CollaborationCanvasKind;
      title?: string;
      body?: string;
    }) => {
      setCanvas((prev) => ({
        open: true,
        kind: opts?.kind ?? prev.kind,
        title: opts?.title ?? (prev.open ? prev.title : "Untitled"),
        body: opts?.body ?? (prev.open ? prev.body : ""),
      }));
    },
    []
  );

  const closeCanvas = useCallback(() => {
    setCanvas((prev) => ({ ...prev, open: false }));
  }, []);

  const setCanvasKind = useCallback((kind: CollaborationCanvasKind) => {
    setCanvas((prev) => ({ ...prev, kind }));
  }, []);

  const setCanvasTitle = useCallback((title: string) => {
    setCanvas((prev) => ({ ...prev, title }));
  }, []);

  const setCanvasBody = useCallback((body: string) => {
    setCanvas((prev) => ({ ...prev, body }));
  }, []);

  const value = useMemo(
    () => ({
      canvas,
      openCanvas,
      closeCanvas,
      setCanvasKind,
      setCanvasTitle,
      setCanvasBody,
    }),
    [
      canvas,
      openCanvas,
      closeCanvas,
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
