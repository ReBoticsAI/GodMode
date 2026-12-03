import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { MOBILE_BREAKPOINT } from "@/hooks/use-mobile";
import {
  AGENT_DRAWER_SECTIONS,
  type AgentDrawerSection,
} from "@/lib/agent-drawer-sections";
import type { GraphFloatingSurface } from "@/lib/graph-floating-surfaces";
import { useIntelligence } from "@/lib/intelligence-context";
import { DEFAULT_PUBLIC_RESOURCE_ID } from "@/lib/public-resources";
import { useTenant } from "@/lib/tenant-context";
import { isVisitorUser } from "@/lib/visitor-capabilities";

export type ShellDrawerApp = {
  surface: GraphFloatingSurface;
};

export type ShellDrawerAgentOccupant = {
  kind: "agent";
  agentId: string;
  label?: string;
  section?: AgentDrawerSection;
};

/** Plugin Structure page mounted in the chat-shell page drawer (stay on home). */
export type ShellDrawerPluginPageOccupant = {
  kind: "plugin-page";
  nodeId: string;
  label: string;
  pageKind: string;
  path: string | null;
  rightSidebar: string | null;
};

/** Kernel Structure page mounted via Directory (OpenCode shell cleanup). */
export type ShellDrawerStructureOccupant = {
  kind: "structure";
  nodeId: string;
  label?: string;
};

export type ShellDrawerOccupant =
  | { kind: "conversation-members"; conversationId: string; label?: string }
  | { kind: "canvas" }
  | ShellDrawerAgentOccupant
  | { kind: "dashboard" }
  | { kind: "app"; app: ShellDrawerApp }
  | { kind: "public-resource"; resourceId: string }
  | ShellDrawerPluginPageOccupant
  | ShellDrawerStructureOccupant;

export function isShellDrawerPage(
  occupant: ShellDrawerOccupant | null
): occupant is Exclude<
  ShellDrawerOccupant,
  { kind: "canvas" } | ShellDrawerAgentOccupant
> {
  return (
    occupant != null &&
    occupant.kind !== "canvas" &&
    occupant.kind !== "agent"
  );
}

export function isNotificationsDrawerOccupant(
  occupant: ShellDrawerOccupant | null
): boolean {
  return (
    occupant?.kind === "app" && occupant.app.surface.tab === "notifications"
  );
}

/** Landscape drawer width as a share of the shell body. */
export type ShellDrawerWidthPercent = 25 | 50 | 75;

export const SHELL_DRAWER_WIDTHS: ShellDrawerWidthPercent[] = [25, 50, 75];

const DRAWER_WIDTH_STORAGE_KEY = "godmode.shell.drawerWidthPercent";

function readStoredDrawerWidth(): ShellDrawerWidthPercent {
  if (typeof window === "undefined") return 50;
  try {
    const raw = window.localStorage.getItem(DRAWER_WIDTH_STORAGE_KEY);
    const n = Number(raw);
    if (n === 25 || n === 50 || n === 75) return n;
  } catch {
    // ignore
  }
  return 50;
}

const LAST_AGENT_DRAWER_STORAGE_KEY = "godmode.shell.lastAgentDrawer";

function readStoredAgentDrawer(): ShellDrawerAgentOccupant | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LAST_AGENT_DRAWER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      agentId?: unknown;
      label?: unknown;
      section?: unknown;
    };
    const agentId =
      typeof parsed.agentId === "string" ? parsed.agentId.trim() : "";
    if (!agentId) return null;
    const section = AGENT_DRAWER_SECTIONS.find(
      (item) => item.id === parsed.section
    )?.id;
    const label =
      typeof parsed.label === "string" && parsed.label.trim()
        ? parsed.label.trim()
        : null;
    return {
      kind: "agent",
      agentId,
      ...(label ? { label } : {}),
      ...(section ? { section } : {}),
    };
  } catch {
    return null;
  }
}

function writeStoredAgentDrawer(occupant: ShellDrawerAgentOccupant): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      LAST_AGENT_DRAWER_STORAGE_KEY,
      JSON.stringify({
        agentId: occupant.agentId,
        ...(occupant.label ? { label: occupant.label } : {}),
        ...(occupant.section ? { section: occupant.section } : {}),
      })
    );
  } catch {
    // ignore
  }
}

type ChatShellChromeContextValue = {
  directoryOpen: boolean;
  setDirectoryOpen: (open: boolean) => void;
  toggleDirectory: () => void;
  /** Active secondary surface. Null means chat-only (+ directory when open). */
  drawer: ShellDrawerOccupant | null;
  /** Last page occupant, restored when leaving Person / Agent or Canvas tabs. */
  pageDrawer: ShellDrawerOccupant;
  /** Last agent shown in the Person / Agent tab, so tab switching keeps its scope. */
  agentDrawer: ShellDrawerAgentOccupant | null;
  drawerOpen: boolean;
  drawerWidthPercent: ShellDrawerWidthPercent;
  setDrawerWidthPercent: (percent: ShellDrawerWidthPercent) => void;
  cycleDrawerWidth: () => void;
  /** Show channel or DM members in the dynamic drawer tab. */
  openConversationMembersDrawer: (
    conversationId: string,
    options?: { label?: string }
  ) => void;
  openAgentDrawer: (
    agentId: string,
    options?: { label?: string; section?: AgentDrawerSection }
  ) => void;
  openCanvasDrawer: () => void;
  openDashboardDrawer: () => void;
  /** `transient` keeps the previous drawer for notifications and similar popovers. */
  openAppDrawer: (
    surface: GraphFloatingSurface,
    options?: { transient?: boolean }
  ) => void;
  /** Restore the last page tab after Person / Agent or Canvas was selected. */
  openPageDrawer: (occupant: ShellDrawerOccupant) => void;
  /** Open an existing public marketing page as a read-only shell resource. */
  openPublicResourceDrawer: (resourceId: string) => void;
  closeDrawer: () => void;
  toggleDrawer: () => void;
};

const ChatShellChromeContext =
  createContext<ChatShellChromeContextValue | null>(null);

function initialDirectoryOpen(): boolean {
  if (typeof window === "undefined") return true;
  return !window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`).matches;
}

export function ChatShellChromeProvider({ children }: { children: ReactNode }) {
  const { user, authenticated, loading } = useTenant();
  const { activeAgentId } = useIntelligence();
  // Desktop: rail visible by default. Mobile: sheet starts closed.
  const [directoryOpen, setDirectoryOpen] = useState(initialDirectoryOpen);
  // Wait for the session before painting a landing page. A real user must not
  // flash the public overview while their credentials are still resolving.
  const [drawer, setDrawer] = useState<ShellDrawerOccupant | null>(null);
  const [pageDrawer, setPageDrawer] = useState<ShellDrawerOccupant>({
    kind: "public-resource",
    resourceId: DEFAULT_PUBLIC_RESOURCE_ID,
  });
  const [agentDrawer, setAgentDrawer] =
    useState<ShellDrawerAgentOccupant | null>(null);
  const [drawerWidthPercent, setDrawerWidthPercentState] =
    useState<ShellDrawerWidthPercent>(50);
  const landingApplied = useRef(false);
  const interacted = useRef(false);
  const agentRestoreApplied = useRef(false);
  const lastDrawer = useRef<ShellDrawerOccupant>({
    kind: "public-resource",
    resourceId: DEFAULT_PUBLIC_RESOURCE_ID,
  });
  // Notifications behave like a header popover. The right drawer returns here
  // when the bell or close control is used.
  const transientReturn = useRef<ShellDrawerOccupant | null>(null);

  useEffect(() => {
    setDrawerWidthPercentState(readStoredDrawerWidth());
  }, []);

  // The drawer remounts on deep-route navigation. Keep the Agent tab backed by
  // the last selected agent so it does not turn gray after a reload.
  useEffect(() => {
    if (agentRestoreApplied.current || loading) return;
    agentRestoreApplied.current = true;
    if (isVisitorUser(user) || user?.temporary === true) return;
    const stored = readStoredAgentDrawer();
    if (!stored) return;
    if (activeAgentId && stored.agentId !== activeAgentId) return;
    setAgentDrawer(stored);
  }, [activeAgentId, loading, user]);

  useEffect(() => {
    if (
      drawer &&
      drawer.kind !== "agent" &&
      drawer.kind !== "canvas" &&
      !isNotificationsDrawerOccupant(drawer)
    ) {
      lastDrawer.current = drawer;
    }
  }, [drawer]);

  useEffect(() => {
    if (loading || landingApplied.current || interacted.current) return;
    landingApplied.current = true;
    if (
      authenticated &&
      user &&
      user.temporary !== true &&
      !isVisitorUser(user)
    ) {
      setPageDrawer({ kind: "dashboard" });
      setDrawer({ kind: "dashboard" });
      return;
    }
    const overview: ShellDrawerOccupant = {
      kind: "public-resource",
      resourceId: DEFAULT_PUBLIC_RESOURCE_ID,
    };
    setPageDrawer(overview);
    setDrawer(overview);
  }, [authenticated, loading, user]);

  const setDrawerWidthPercent = useCallback((percent: ShellDrawerWidthPercent) => {
    setDrawerWidthPercentState(percent);
    try {
      window.localStorage.setItem(DRAWER_WIDTH_STORAGE_KEY, String(percent));
    } catch {
      // ignore
    }
  }, []);

  const cycleDrawerWidth = useCallback(() => {
    setDrawerWidthPercentState((prev) => {
      const idx = SHELL_DRAWER_WIDTHS.indexOf(prev);
      const next =
        SHELL_DRAWER_WIDTHS[(idx + 1) % SHELL_DRAWER_WIDTHS.length] ?? 50;
      try {
        window.localStorage.setItem(DRAWER_WIDTH_STORAGE_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const consumeTransientReturn = useCallback(() => {
    const next = transientReturn.current;
    transientReturn.current = null;
    return next;
  }, []);

  const closeDrawer = useCallback(() => {
    interacted.current = true;
    setDrawer((current) => {
      if (isNotificationsDrawerOccupant(current)) {
        return consumeTransientReturn();
      }
      transientReturn.current = null;
      return null;
    });
  }, [consumeTransientReturn]);

  // Directory and the right drawer are independent. Opening one never
  // closes the other; the user controls each via its header button.
  const openConversationMembersDrawer = useCallback(
    (conversationId: string, options?: { label?: string }) => {
      interacted.current = true;
      transientReturn.current = null;
      const next: ShellDrawerOccupant = {
        kind: "conversation-members",
        conversationId,
        ...(options?.label?.trim() ? { label: options.label.trim() } : {}),
      };
      setPageDrawer(next);
      setDrawer(next);
    },
    []
  );

  const openAgentDrawer = useCallback(
    (
      agentId: string,
      options?: { label?: string; section?: AgentDrawerSection }
    ) => {
      interacted.current = true;
      transientReturn.current = null;
      const next: ShellDrawerAgentOccupant = {
        kind: "agent",
        agentId,
        ...(options?.label?.trim() ? { label: options.label.trim() } : {}),
        ...(options?.section ? { section: options.section } : {}),
      };
      setAgentDrawer(next);
      setDrawer(next);
      if (!isVisitorUser(user) && user?.temporary !== true) {
        writeStoredAgentDrawer(next);
      }
    },
    [user]
  );

  const openCanvasDrawer = useCallback(() => {
    interacted.current = true;
    transientReturn.current = null;
    setDrawer({ kind: "canvas" });
  }, []);

  const openDashboardDrawer = useCallback(() => {
    interacted.current = true;
    transientReturn.current = null;
    const next: ShellDrawerOccupant = { kind: "dashboard" };
    setPageDrawer(next);
    setDrawer(next);
  }, []);

  const openAppDrawer = useCallback(
    (
      surface: GraphFloatingSurface,
      options?: { transient?: boolean }
    ) => {
      interacted.current = true;
      const next: ShellDrawerOccupant = { kind: "app", app: { surface } };
      if (options?.transient) {
        setDrawer((current) => {
          if (isNotificationsDrawerOccupant(current)) return current;
          transientReturn.current = current;
          return next;
        });
        return;
      }
      transientReturn.current = null;
      setPageDrawer(next);
      setDrawer(next);
    },
    []
  );

  const openPageDrawer = useCallback((occupant: ShellDrawerOccupant) => {
    if (!isShellDrawerPage(occupant)) return;
    interacted.current = true;
    transientReturn.current = null;
    setPageDrawer(occupant);
    setDrawer(occupant);
  }, []);

  const openPublicResourceDrawer = useCallback((resourceId: string) => {
    interacted.current = true;
    transientReturn.current = null;
    const next: ShellDrawerOccupant = { kind: "public-resource", resourceId };
    setPageDrawer(next);
    setDrawer(next);
  }, []);

  const toggleDirectory = useCallback(() => {
    setDirectoryOpen((open) => !open);
  }, []);

  const toggleDrawer = useCallback(() => {
    interacted.current = true;
    setDrawer((current) => {
      if (isNotificationsDrawerOccupant(current)) {
        return consumeTransientReturn();
      }
      transientReturn.current = null;
      return current ? null : lastDrawer.current;
    });
  }, [consumeTransientReturn]);

  const value = useMemo(
    () => ({
      directoryOpen,
      setDirectoryOpen,
      toggleDirectory,
      drawer,
      pageDrawer,
      agentDrawer,
      drawerOpen: drawer != null,
      drawerWidthPercent,
      setDrawerWidthPercent,
      cycleDrawerWidth,
      openConversationMembersDrawer,
      openAgentDrawer,
      openCanvasDrawer,
      openDashboardDrawer,
      openAppDrawer,
      openPageDrawer,
      openPublicResourceDrawer,
      closeDrawer,
      toggleDrawer,
    }),
    [
      directoryOpen,
      toggleDirectory,
      drawer,
      pageDrawer,
      agentDrawer,
      drawerWidthPercent,
      setDrawerWidthPercent,
      cycleDrawerWidth,
      openConversationMembersDrawer,
      openAgentDrawer,
      openCanvasDrawer,
      openDashboardDrawer,
      openAppDrawer,
      openPageDrawer,
      openPublicResourceDrawer,
      closeDrawer,
      toggleDrawer,
    ]
  );

  return (
    <ChatShellChromeContext.Provider value={value}>
      {children}
    </ChatShellChromeContext.Provider>
  );
}

export function useChatShellChrome() {
  const ctx = useContext(ChatShellChromeContext);
  if (!ctx) {
    throw new Error(
      "useChatShellChrome must be used within ChatShellChromeProvider"
    );
  }
  return ctx;
}

export function useOptionalChatShellChrome() {
  return useContext(ChatShellChromeContext);
}
