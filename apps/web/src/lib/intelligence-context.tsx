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
import { useLocation } from "react-router-dom";
import { toast } from "sonner";
import { capturePageScreenshot } from "@/lib/capture-page-screenshot";
import { NOTIFICATIONS_SURFACE_EVENT } from "@/lib/graph-floating-surfaces";
import {
  createDmConversation,
  fetchDmConversations,
  fetchDmUnread,
  fetchNotificationUnreadCount,
  type DmConversation,
  type DmMessage,
  type GraphProjectionNode,
} from "@/api";
import {
  chromelessHeaderSegments,
  departmentFromPath,
  divisionFromPath,
  isChromelessPath,
  type DepartmentNode,
} from "./navigation";
import { useStructure } from "./structure-context";
import { useTenant } from "./tenant-context";
import { isVisitorUser } from "./visitor-capabilities";
import {
  focusOwnerFromGraphNode,
  type FocusOwner,
} from "./graph-focus-owner";
import { floatingSurfaceForNodeId } from "./graph-floating-surfaces";
import {
  ACTIVE_AGENT_KEY,
  AGENTS_SECTION_KEY,
  AUTO_ACCEPT_TOOLS_KEY,
  CHAT_MODE_KEY,
  PASSENGER_MODE_KEY,
  TOOL_AUTONOMY_KEY,
  COMPOSER_WIDTH_KEY,
  LEGACY_ACTIVE_AGENT_KEY,
  LEGACY_AGENTS_MODE_KEY_OLD,
  LEGACY_AGENTS_SECTION_KEY,
  LEGACY_COMPOSER_WIDTH_KEY,
  LEGACY_PANEL_HEIGHT_KEY,
  LEGACY_PANEL_TAB_KEY,
  LEGACY_PANEL_X_KEY,
  LEGACY_PANEL_Y_KEY,
  PANEL_HEIGHT_KEY,
  PANEL_LAYOUT_GEN_KEY,
  PANEL_TAB_KEY,
  PANEL_X_KEY,
  PANEL_Y_KEY,
  readMigratedKey,
  readStorageKey,
  readTenantId,
  readVisualChatEnabled,
  writeMigratedKey,
  writeStorageKey,
} from "./storage-keys";
import {
  chatWindowIdForAgent,
  chatWindowIdForConversation,
  type ChatEtherLine,
  type OpenChatWindow,
  type OpenChatWindowTarget,
} from "./chat-windows";
import { setActiveFloatingWindow } from "./floating-window-registry";
import { isPhoneViewport } from "./graph-phone-shell";
import {
  dismissPhoneSurface,
  getPhoneSurfaceCurrent,
  isApplyingPhoneHistory,
  phoneCanGoBack as phoneCanGoBackFn,
  phoneGoBack as phoneGoBackFn,
  pushPhoneSurface,
  replacePhoneSurface,
  setPhoneSurfaceRestoreHandler,
  type PhoneSurfaceEntry,
} from "./phone-surface-stack";

export interface PageContextSnapshot {
  /** Stable key for the publishing page, e.g. "trading-plan". */
  kind: string;
  /** Short human label shown in the context chip. */
  label?: string;
  /** Arbitrary structured data the model should treat as ground truth. */
  data: unknown;
}

export interface MentionSource {
  id: string;
  label: string;
  /** Group label for the Add context menu and @ autocomplete. */
  category?: string;
  /** Lazily resolve the data so we don't serialize until mentioned. */
  resolve: () => unknown | Promise<unknown>;
}

export type IntelligenceChatMode = "agent" | "plan" | "ask";
export type ToolAutonomyLevel = "off" | "writes" | "full";

export interface PlatformContextPayload {
  breadcrumb: string[];
  pathname: string;
  pageKind?: string;
  pageLabel?: string;
  pageSnapshot?: unknown;
  mentionedSources?: Array<{ id: string; label: string; data: unknown }>;
  /** When true, guide tools may open floating windows. */
  visualChat?: boolean;
}

/** What the unified chat window is talking to. */
export type ChatTarget =
  | { kind: "agent"; agentId: string }
  | { kind: "conversation"; conversationId: string };

interface IntelligenceContextValue {
  breadcrumb: string[];
  pathname: string;
  pageSnapshot: PageContextSnapshot | null;
  setPageSnapshot: (snap: PageContextSnapshot | null) => void;
  mentionSources: MentionSource[];
  registerMentionSource: (src: MentionSource) => () => void;
  buildPlatformContext: (
    mentionIds: string[]
  ) => Promise<PlatformContextPayload>;
  captureScreenshot: () => Promise<string | null>;
  /** Panel UI state shared between the footer launcher and the docked panel. */
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  togglePanel: () => void;
  /** Whether the docked panel is maximized to fill the content area. */
  panelMaximized: boolean;
  setPanelMaximized: (v: boolean) => void;
  /** Open the panel, optionally jumping to a tab, agent, conversation, chat, and/or maximizing it. */
  openPanel: (opts?: {
    tab?: PanelTab;
    agentId?: string;
    conversationId?: string;
    contactUserId?: string;
    /** Load this Intelligence ChatSession (e.g. dogfood bench:… traces). */
    chatId?: string;
    maximized?: boolean;
    prompt?: string;
    autoSend?: boolean;
    knowledgeSubTab?: KnowledgeSubTab;
    artifactId?: string;
    artifactName?: string;
  }) => void;
  /** Companion floating Information window for the selected Graph node. */
  informationPanelOpen: boolean;
  setInformationPanelOpen: (open: boolean) => void;
  informationNode: GraphProjectionNode | null;
  /**
   * Owner for Calendar / Automations / Vault / Bank derived from
   * `informationNode` (see docs/GRAPH_CHROME.md). Not a second write path.
   */
  focusOwner: FocusOwner;
  openInformationPanel: (node: GraphProjectionNode) => void;
  /** Open one Information window and close the other Information windows. */
  replaceInformationPanel: (node: GraphProjectionNode) => void;
  closeInformationPanel: () => void;
  /** Focus an already-open Information canvas without closing others. */
  focusInformationCanvas: (canvasId: string) => void;
  /** Close one Information canvas by id (keeps siblings open). */
  closeInformationCanvas: (canvasId: string) => void;
  openLeftRailTab: (tab: LeftRailTab) => void;
  /** Open Canvas pages (Information and future kinds) for Chat "Select a page". */
  openCanvases: Array<{
    id: string;
    title: string;
    kind: string;
    nodeId?: string;
    node?: GraphProjectionNode;
  }>;
  focusedCanvasId: string | null;
  setFocusedCanvasId: (id: string | null) => void;
  /** Unified chat target: agent-only (ai_chats) or a dm/group conversation. */
  chatTarget: ChatTarget;
  setChatTarget: (target: ChatTarget) => void;
  /** DM conversations for the target selector + history. */
  dmConversations: DmConversation[];
  refreshDmConversations: () => Promise<void>;
  dmUnreadCount: number;
  onDmIncomingMessage: (
    cb: (msg: DmMessage, conversationId: string) => void
  ) => () => void;
  /** Push a locally authored DM into listeners (live thread update without waiting on WS). */
  emitDmIncomingMessage: (msg: DmMessage, conversationId: string) => void;
  /** Unread notification count for the current user (sidebar + tab badge). */
  notificationsUnread: number;
  refreshNotificationsUnread: () => Promise<void>;
  /** Text seeded from the footer composer to prefill the in-panel composer. */
  seedText: string;
  setSeedText: (text: string) => void;
  /** When set, Intelligence chat auto-sends this prompt on the next open. */
  autoSendPrompt: string | null;
  setAutoSendPrompt: (text: string | null) => void;
  /** Images to attach on the next auto-send (e.g. bug pill screenshot). */
  pendingComposerImages: string[];
  setPendingComposerImages: (images: string[]) => void;
  /** When set, the panel should load this chat id. */
  pendingChatId: string | null;
  setPendingChatId: (id: string | null) => void;
  /** Width (px) of the floating modal. */
  composerWidth: number;
  setComposerWidth: (width: number, opts?: { persist?: boolean }) => void;
  /** Height (px) of the floating modal. */
  panelHeight: number;
  setPanelHeight: (height: number, opts?: { persist?: boolean }) => void;
  /** Top-left position (px, relative to the content area) of the floating
   * modal. `null` means "not placed yet" → the panel picks a default. */
  panelX: number | null;
  panelY: number | null;
  setPanelPos: (x: number, y: number) => void;
  /** Active tab in the floating panel content area. */
  panelTab: PanelTab;
  setPanelTab: (tab: PanelTab) => void;
  /** Section within the Agents workspace. */
  agentsSection: AgentsSection;
  setAgentsSection: (section: AgentsSection) => void;
  /** Subagent used for the next chat turn (defaults to intelligence). */
  activeAgentId: string;
  /** Possess an agent for secondary tabs. By default also retargets Chat to that agent. */
  setActiveAgentId: (
    id: string,
    opts?: { retainChatTarget?: boolean }
  ) => void;
  /** Count of autonomous runs awaiting review (drives the Projects tab badge). */
  reviewUnread: number;
  bumpReviewUnread: () => void;
  clearReviewUnread: () => void;
  /** Sub-tab within Knowledge (Rules, Skills, Memory, Artifacts, Reflection). */
  knowledgeSubTab: KnowledgeSubTab;
  setKnowledgeSubTab: (tab: KnowledgeSubTab) => void;
  /** Currently open artifact in the full-screen viewer (null = closed). */
  artifactViewer: { id: string; name?: string } | null;
  openArtifactViewer: (opts: { id: string; name?: string }) => void;
  closeArtifactViewer: () => void;
  /** Artifacts pinned to the next chat message(s) as @ context. */
  artifactMentions: Array<{ id: string; name: string }>;
  addArtifactMention: (artifact: { id: string; name: string }) => void;
  removeArtifactMention: (id: string) => void;
  clearArtifactMentions: () => void;
  /** Open chat with a page agent (or given agent), new thread, and pin an artifact. */
  discussArtifactInChat: (opts: {
    id: string;
    name: string;
    agentId?: string;
    prompt?: string;
  }) => void;
  /** Open Intelligence chat and start a fresh thread once. */
  startNewChat: () => void;
  /** When true, IntelligencePanel should start a fresh chat thread once. */
  requestNewChat: boolean;
  clearNewChatRequest: () => void;
  /** Session toggle: auto-approve confirm-gated tools (kill-switches still prompt). */
  autoAcceptTools: boolean;
  setAutoAcceptTools: (enabled: boolean) => void;
  /** Legacy Agent / Plan / Ask mode. UI removed; Auto router owns routing. */
  chatMode: IntelligenceChatMode;
  setChatMode: (mode: IntelligenceChatMode) => void;
  /** Tool autonomy profile for the session. */
  toolAutonomy: ToolAutonomyLevel;
  setToolAutonomy: (level: ToolAutonomyLevel) => void;
  /**
   * Passenger: Agent drives the GodMode shell while the User watches.
   * Never call this takeover.
   */
  passengerMode: boolean;
  setPassengerMode: (enabled: boolean) => void;
  /** Recent chat lines for the minimized bottom ticker (pre-auth / dock). */
  chatTickerLines: string[];
  publishChatTicker: (lines: string[]) => void;
  /** Floating Intelligence window minimize state. */
  panelMinimized: boolean;
  setPanelMinimized: (minimized: boolean) => void;
  /** Phone (&lt;640px): hardware/title Back for the single-window stack. */
  phoneCanGoBack: boolean;
  phoneGoBack: () => void;
  /** Floating Information window minimize state. */
  informationPanelMinimized: boolean;
  setInformationPanelMinimized: (minimized: boolean) => void;
  /** Active tab for the left-side tool / information panel. */
  activeLeftTab: LeftRailTab;
  setActiveLeftTab: (tab: LeftRailTab) => void;
  /** Graph multi-window chat threads (transcripts); bottom composer replies to focus. */
  openChatWindows: OpenChatWindow[];
  focusedChatWindowId: string | null;
  draftByWindowId: Record<string, string>;
  focusChatWindow: (id: string | null, currentComposerText?: string) => string;
  openOrFocusChatWindow: (
    target: OpenChatWindowTarget,
    currentComposerText?: string
  ) => string;
  closeChatWindow: (id: string) => void;
  closeAllChatWindows: () => void;
  setChatWindowMinimized: (id: string, minimized: boolean) => void;
  updateChatWindowEtherLines: (
    id: string,
    lines: ChatEtherLine[] | ((prev: ChatEtherLine[]) => ChatEtherLine[])
  ) => void;
  clearComposerDraft: (windowId: string | null) => void;
  /** Inbox popover above the Graph composer (DMs / Channels search). */
  chatInboxOpen: boolean;
  setChatInboxOpen: (open: boolean) => void;
  chatInboxMinimized: boolean;
  setChatInboxMinimized: (minimized: boolean) => void;
}

export type LeftRailTab =
  | "info"
  | "contacts"
  | "dms"
  | "channels"
  | "notifications"
  | "calendar"
  | "projects"
  | "tasks"
  | "knowledge"
  | "bank"
  | "vault"
  | "personal-vault"
  | "platform-vault"
  | "admin"
  | "wiki"
  | "notebooks"
  | "support"
  | "settings"
  | "shared"
  | "marketplace"
  | "structure"
  | "coding"
  | "browser"
  | "releases"
  | "agents"
  | "users";

export type PanelTab =
  | "chat"
  | "contacts"
  | "notifications"
  | "calendar"
  | "projects"
  | "knowledge"
  | "bank"
  | "vault"
  | "benchmarks"
  | "personal-vault"
  | "platform-vault"
  | "admin"
  | "wiki"
  | "support"
  | "settings"
  | "shared"
  | "marketplace"
  | "structure"
  | "coding"
  | "browser"
  | "releases"
  | "agents"
  | "users"
  | "tasks"
  | "dms"
  | "channels";

export type AgentsSection =
  | "organization"
  | "pipeline"
  | "workflows"
  | "activity";

export type KnowledgeSubTab =
  | "harness"
  | "rules"
  | "skills"
  | "memory"
  | "artifacts"
  | "reflection"
  | "tools";

const IntelligenceCtx = createContext<IntelligenceContextValue | null>(null);

/** Shared sizing constants for the floating AI modal. */
export const MIN_COMPOSER_WIDTH = 320;
export const MAX_COMPOSER_WIDTH = 1100;
/** Usable Social floor (directory + thread). */
export const DEFAULT_COMPOSER_WIDTH = 560;
/** Desktop default aims for half the playfield. */
export const DEFAULT_COMPOSER_WIDTH_FRAC = 0.5;
/**
 * Typical screen-X fraction of the You / Intelligence hub column after fit.
 * Default Social stops just before this column.
 */
export const HUB_COLUMN_VIEWPORT_FRAC = 0.425;
/** Gap between Social's right edge and the hub column. */
export const HUB_COLUMN_GAP_PX = 56;
/** Matches solo left inset used by floating Social on desktop. */
export const SOCIAL_LEFT_INSET_PX = 48;
export const MIN_PANEL_HEIGHT = 240;
export const DEFAULT_PANEL_HEIGHT = 640;

/**
 * Bump when default Social geometry changes. Clears stored size/position once
 * so large screens are not stuck on a tiny layout (e.g. phone session wrote
 * ~390px width into godmode.composerWidth).
 */
export const PANEL_LAYOUT_GEN = 12;

/**
 * Desktop default Social width: half the viewport, cut off just before the
 * You / Intelligence hub column. Phone Social is fullscreen in the playfield
 * and ignores this geometry.
 */
export function defaultComposerWidthForViewport(
  viewportWidth =
    typeof window !== "undefined" ? window.innerWidth : 1280
): number {
  const half =
    viewportWidth * DEFAULT_COMPOSER_WIDTH_FRAC - SOCIAL_LEFT_INSET_PX;
  const hubCutoff =
    viewportWidth * HUB_COLUMN_VIEWPORT_FRAC -
    SOCIAL_LEFT_INSET_PX -
    HUB_COLUMN_GAP_PX;
  return clampComposerWidth(
    Math.round(
      Math.max(
        DEFAULT_COMPOSER_WIDTH,
        Math.min(half, hubCutoff, MAX_COMPOSER_WIDTH)
      )
    )
  );
}

/**
 * Desktop: reject phone-min / half-tile widths left in localStorage so Social
 * reopens at the viewport default instead of a ~320px strip.
 */
export function resolveComposerWidthForViewport(
  stored: number,
  viewportWidth =
    typeof window !== "undefined" ? window.innerWidth : 1280
): number {
  const fallback = defaultComposerWidthForViewport(viewportWidth);
  if (viewportWidth < 640) {
    return clampComposerWidth(
      Number.isFinite(stored) ? stored : fallback,
      viewportWidth
    );
  }
  // Phone full-bleed and narrow focus tiles land in ~320–420; reject those
  // and anything well below the hub-safe default.
  if (
    !Number.isFinite(stored) ||
    stored <= 420 ||
    stored < fallback * 0.55
  ) {
    return fallback;
  }
  return clampComposerWidth(stored);
}

/** ~72% of usable height (viewport minus chrome), floored at DEFAULT. */
export function defaultPanelHeightForViewport(
  viewportHeight =
    typeof window !== "undefined" ? window.innerHeight : 900
): number {
  const usable = Math.max(MIN_PANEL_HEIGHT, viewportHeight - 96);
  return clampPanelHeight(
    Math.round(Math.min(usable, Math.max(DEFAULT_PANEL_HEIGHT, usable * 0.72))),
    usable
  );
}

/** Drop stale Social geometry when layout generation advances. */
function migratePanelLayoutGen(): void {
  if (typeof window === "undefined") return;
  const raw = window.localStorage.getItem(PANEL_LAYOUT_GEN_KEY);
  const current = Number.parseInt(raw ?? "0", 10);
  if (Number.isFinite(current) && current >= PANEL_LAYOUT_GEN) return;
  const keys: Array<[string, string]> = [
    [COMPOSER_WIDTH_KEY, LEGACY_COMPOSER_WIDTH_KEY],
    [PANEL_HEIGHT_KEY, LEGACY_PANEL_HEIGHT_KEY],
    [PANEL_X_KEY, LEGACY_PANEL_X_KEY],
    [PANEL_Y_KEY, LEGACY_PANEL_Y_KEY],
  ];
  for (const [next, legacy] of keys) {
    window.localStorage.removeItem(next);
    window.localStorage.removeItem(legacy);
  }
  window.localStorage.setItem(PANEL_LAYOUT_GEN_KEY, String(PANEL_LAYOUT_GEN));
}

function readStoredPanelTab(): PanelTab {
  if (typeof window === "undefined") return "chat";
  const v = readMigratedKey(PANEL_TAB_KEY, LEGACY_PANEL_TAB_KEY);
  if (
    v === "builder" ||
    v === "workflow" ||
    v === "agents" ||
    v === "channels" ||
    v === "contacts" ||
    v === "dms"
  ) {
    return "chat";
  }
  return v === "notifications" ||
    v === "calendar" ||
    v === "projects" ||
    v === "knowledge" ||
    v === "bank" ||
    v === "vault" ||
    v === "benchmarks" ||
    v === "support"
    ? v
    : "chat";
}

function readStoredAgentsSection(): AgentsSection {
  if (typeof window === "undefined") return "organization";
  const stored = readMigratedKey(AGENTS_SECTION_KEY, LEGACY_AGENTS_SECTION_KEY);
  if (
    stored === "organization" ||
    stored === "pipeline" ||
    stored === "workflows" ||
    stored === "activity"
  ) {
    return stored;
  }
  const legacyTab = readMigratedKey(PANEL_TAB_KEY, LEGACY_PANEL_TAB_KEY);
  if (legacyTab === "workflow") return "workflows";
  const legacyMode = readMigratedKey(
    "godmode.agents.mode",
    LEGACY_AGENTS_MODE_KEY_OLD
  );
  return legacyMode === "pipeline" ? "pipeline" : "organization";
}

/** Clamp the composer width to [MIN, min(MAX, availableWidth)]. */
export function clampComposerWidth(width: number, availableWidth?: number): number {
  const upper = availableWidth && availableWidth > 0 ? availableWidth : MAX_COMPOSER_WIDTH;
  return Math.max(MIN_COMPOSER_WIDTH, Math.min(upper, Math.round(width)));
}

/** Clamp the modal height to [MIN, maxAvailable]. */
export function clampPanelHeight(height: number, maxAvailable?: number): number {
  const upper =
    maxAvailable && maxAvailable > 0
      ? Math.max(MIN_PANEL_HEIGHT, maxAvailable)
      : Number.POSITIVE_INFINITY;
  return Math.max(MIN_PANEL_HEIGHT, Math.min(upper, Math.round(height)));
}

function readStoredNumber(newKey: string, legacyKey: string, fallback: number): number {
  if (typeof window === "undefined") return fallback;
  const raw = readMigratedKey(newKey, legacyKey);
  if (raw == null) return fallback;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : fallback;
}

function readStoredNumberOrNull(newKey: string, legacyKey: string): number | null {
  if (typeof window === "undefined") return null;
  const raw = readMigratedKey(newKey, legacyKey);
  if (raw == null) return null;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : null;
}

function computeBreadcrumb(
  pathname: string,
  departments: DepartmentNode[]
): { crumb: string[]; pageKind?: string; pageLabel?: string } {
  const chromeless = chromelessHeaderSegments(pathname);
  if (chromeless) {
    const pageLabel = chromeless[chromeless.length - 1];
    return {
      crumb: chromeless,
      pageKind: isChromelessPath(pathname) ? "platform" : undefined,
      pageLabel,
    };
  }

  const dept = departmentFromPath(pathname, departments);
  const div = divisionFromPath(pathname, departments);
  const crumb: string[] = [];
  if (dept) crumb.push(dept.label);
  if (div) crumb.push(div.label);

  let pageKind: string | undefined;
  let pageLabel: string | undefined;
  if (div) {
    for (const p of div.pages) {
      const full =
        p.segment === ""
          ? div.basePath
          : `${div.basePath.replace(/\/$/, "")}/${p.segment}`;
      if (pathname === full || pathname === `${full}/`) {
        pageKind = p.kind;
        pageLabel = p.label;
        crumb.push(p.label);
        break;
      }
    }
  }

  return { crumb, pageKind, pageLabel };
}

export function IntelligenceProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { departments } = useStructure();
  const { user, activeTenantId } = useTenant();
  const isVisitor = isVisitorUser(user);
  const [pageSnapshot, setPageSnapshot] = useState<PageContextSnapshot | null>(
    null
  );
  const [mentionSources, setMentionSources] = useState<MentionSource[]>([]);
  const [panelOpen, setPanelOpen] = useState(false);
  const [phoneCanGoBack, setPhoneCanGoBack] = useState(false);
  const panelOpenRef = useRef(false);
  panelOpenRef.current = panelOpen;
  const informationPanelOpenRef = useRef(false);
  const informationNodeRef = useRef<GraphProjectionNode | null>(null);
  const activeLeftTabRef = useRef<LeftRailTab>("info");
  const focusedCanvasIdRef = useRef<string | null>(null);
  const panelTabRef = useRef<PanelTab>("chat");
  const chatTargetRef = useRef<ChatTarget>({ kind: "agent", agentId: "intelligence" });
  const openChatWindowsRef = useRef<OpenChatWindow[]>([]);
  const restoringPhoneRef = useRef(false);
  const openPanelRef = useRef<IntelligenceContextValue["openPanel"] | null>(
    null
  );
  const navigatePhoneSurfaceRef = useRef<
    ((next: PhoneSurfaceEntry) => void) | null
  >(null);
  const [panelMaximized, setPanelMaximized] = useState(false);
  const [seedText, setSeedText] = useState("");
  const [autoSendPrompt, setAutoSendPrompt] = useState<string | null>(null);
  const [pendingComposerImages, setPendingComposerImages] = useState<string[]>(
    []
  );
  const [pendingChatId, setPendingChatId] = useState<string | null>(null);
  const [composerWidth, setComposerWidthState] = useState(() => {
    migratePanelLayoutGen();
    const fallback = defaultComposerWidthForViewport();
    const stored = readStoredNumber(
      COMPOSER_WIDTH_KEY,
      LEGACY_COMPOSER_WIDTH_KEY,
      fallback
    );
    const resolved = resolveComposerWidthForViewport(stored);
    // Rewrite healed width so hard refresh does not keep a phone-min value.
    if (
      typeof window !== "undefined" &&
      !isPhoneViewport() &&
      resolved !== stored
    ) {
      writeMigratedKey(
        COMPOSER_WIDTH_KEY,
        LEGACY_COMPOSER_WIDTH_KEY,
        String(resolved)
      );
    }
    return resolved;
  });
  const [panelHeight, setPanelHeightState] = useState(() => {
    migratePanelLayoutGen();
    return clampPanelHeight(
      readStoredNumber(
        PANEL_HEIGHT_KEY,
        LEGACY_PANEL_HEIGHT_KEY,
        defaultPanelHeightForViewport()
      )
    );
  });
  const [panelX, setPanelXState] = useState<number | null>(() => {
    migratePanelLayoutGen();
    return readStoredNumberOrNull(PANEL_X_KEY, LEGACY_PANEL_X_KEY);
  });
  const [panelY, setPanelYState] = useState<number | null>(() => {
    migratePanelLayoutGen();
    return readStoredNumberOrNull(PANEL_Y_KEY, LEGACY_PANEL_Y_KEY);
  });
  const [panelTab, setPanelTabState] = useState<PanelTab>(readStoredPanelTab);
  const [agentsSection, setAgentsSectionState] = useState<AgentsSection>(
    readStoredAgentsSection
  );

  const [reviewUnread, setReviewUnread] = useState(0);
  const bumpReviewUnread = useCallback(() => setReviewUnread((n) => n + 1), []);
  const clearReviewUnread = useCallback(() => setReviewUnread(0), []);
  const [knowledgeSubTab, setKnowledgeSubTabState] = useState<KnowledgeSubTab>("rules");
  const setKnowledgeSubTab = useCallback(
    (tab: KnowledgeSubTab) => setKnowledgeSubTabState(tab),
    []
  );
  const [artifactViewer, setArtifactViewer] = useState<{
    id: string;
    name?: string;
  } | null>(null);
  const openArtifactViewer = useCallback((opts: { id: string; name?: string }) => {
    setArtifactViewer({ id: opts.id, name: opts.name });
  }, []);
  const closeArtifactViewer = useCallback(() => setArtifactViewer(null), []);
  const [artifactMentions, setArtifactMentions] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const addArtifactMention = useCallback((artifact: { id: string; name: string }) => {
    setArtifactMentions((prev) => {
      if (prev.some((a) => a.id === artifact.id)) return prev;
      return [...prev, artifact];
    });
  }, []);
  const removeArtifactMention = useCallback((id: string) => {
    setArtifactMentions((prev) => prev.filter((a) => a.id !== id));
  }, []);
  const clearArtifactMentions = useCallback(() => setArtifactMentions([]), []);
  const [requestNewChat, setRequestNewChat] = useState(false);
  const clearNewChatRequest = useCallback(() => setRequestNewChat(false), []);
  const [autoAcceptTools, setAutoAcceptToolsState] = useState(() => {
    if (typeof window === "undefined") return false;
    return readStorageKey(AUTO_ACCEPT_TOOLS_KEY) === "1";
  });
  const setAutoAcceptTools = useCallback((enabled: boolean) => {
    setAutoAcceptToolsState(enabled);
    writeStorageKey(AUTO_ACCEPT_TOOLS_KEY, enabled ? "1" : "0");
    if (enabled) {
      setToolAutonomyState("full");
      writeStorageKey(TOOL_AUTONOMY_KEY, "full");
    }
  }, []);
  const [chatMode, setChatModeState] = useState<IntelligenceChatMode>(() => {
    if (typeof window === "undefined") return "agent";
    const v = readStorageKey(CHAT_MODE_KEY);
    return v === "plan" || v === "ask" ? v : "agent";
  });
  const setChatMode = useCallback((mode: IntelligenceChatMode) => {
    setChatModeState(mode);
    writeStorageKey(CHAT_MODE_KEY, mode);
  }, []);
  const [toolAutonomy, setToolAutonomyState] = useState<ToolAutonomyLevel>(() => {
    if (typeof window === "undefined") return "off";
    const v = readStorageKey(TOOL_AUTONOMY_KEY);
    if (v === "writes" || v === "full") return v;
    return readStorageKey(AUTO_ACCEPT_TOOLS_KEY) === "1" ? "full" : "off";
  });
  const setToolAutonomy = useCallback((level: ToolAutonomyLevel) => {
    setToolAutonomyState(level);
    writeStorageKey(TOOL_AUTONOMY_KEY, level);
    setAutoAcceptToolsState(level === "full");
    writeStorageKey(AUTO_ACCEPT_TOOLS_KEY, level === "full" ? "1" : "0");
  }, []);
  const [passengerMode, setPassengerModeState] = useState(() => {
    if (typeof window === "undefined") return false;
    const v = readStorageKey(PASSENGER_MODE_KEY);
    return v === "1" || v === "true";
  });
  const setPassengerMode = useCallback((enabled: boolean) => {
    setPassengerModeState(enabled);
    writeStorageKey(PASSENGER_MODE_KEY, enabled ? "1" : "0");
    // Passenger needs tools to run so the Agent can drive the shell.
    if (enabled) {
      setToolAutonomyState("full");
      writeStorageKey(TOOL_AUTONOMY_KEY, "full");
      setAutoAcceptToolsState(true);
      writeStorageKey(AUTO_ACCEPT_TOOLS_KEY, "1");
    }
  }, []);
  const [chatTickerLines, setChatTickerLines] = useState<string[]>([]);
  const publishChatTicker = useCallback((lines: string[]) => {
    setChatTickerLines(
      lines.map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean).slice(-8)
    );
  }, []);
  const [activeAgentId, setActiveAgentIdState] = useState(() => {
    if (typeof window === "undefined") return "intelligence";
    const stored =
      readMigratedKey(ACTIVE_AGENT_KEY, LEGACY_ACTIVE_AGENT_KEY) ??
      readMigratedKey(ACTIVE_AGENT_KEY, "moneyai.activeAgentId");
    if (stored === "money-ai") return "intelligence";
    if (stored === "cursor" || stored === "pi") return "intelligence";
    return stored || "intelligence";
  });
  const [chatTarget, setChatTargetState] = useState<ChatTarget>(() => {
    if (typeof window === "undefined") {
      return { kind: "agent", agentId: "intelligence" };
    }
    const stored =
      readMigratedKey(ACTIVE_AGENT_KEY, LEGACY_ACTIVE_AGENT_KEY) ??
      readMigratedKey(ACTIVE_AGENT_KEY, "moneyai.activeAgentId");
    const id =
      stored === "money-ai" || stored === "cursor" || stored === "pi"
        ? "intelligence"
        : stored || "intelligence";
    return { kind: "agent", agentId: id };
  });
  const [dmConversations, setDmConversations] = useState<DmConversation[]>([]);
  const [dmUnreadCount, setDmUnreadCount] = useState(0);
  const [notificationsUnread, setNotificationsUnread] = useState(0);
  const [dmMessageListeners] = useState(
    () => new Set<(msg: DmMessage, conversationId: string) => void>()
  );
  const [openChatWindows, setOpenChatWindows] = useState<OpenChatWindow[]>([]);
  openChatWindowsRef.current = openChatWindows;
  const [focusedChatWindowId, setFocusedChatWindowId] = useState<string | null>(
    null
  );
  const [draftByWindowId, setDraftByWindowId] = useState<Record<string, string>>(
    {}
  );
  const [chatInboxOpen, setChatInboxOpenState] = useState(false);
  const [chatInboxMinimized, setChatInboxMinimized] = useState(false);
  const setChatInboxOpen = useCallback((open: boolean) => {
    setChatInboxOpenState(open);
    if (open) setChatInboxMinimized(false);
  }, []);
  const focusedChatWindowIdRef = useRef(focusedChatWindowId);
  focusedChatWindowIdRef.current = focusedChatWindowId;
  const draftByWindowIdRef = useRef(draftByWindowId);
  draftByWindowIdRef.current = draftByWindowId;

  const setChatTarget = useCallback((target: ChatTarget) => {
    chatTargetRef.current = target;
    setChatTargetState((prev) => {
      if (
        prev.kind === "agent" &&
        target.kind === "agent" &&
        prev.agentId === target.agentId
      ) {
        return prev;
      }
      if (
        prev.kind === "conversation" &&
        target.kind === "conversation" &&
        prev.conversationId === target.conversationId
      ) {
        return prev;
      }
      return target;
    });
    if (target.kind === "agent") {
      setActiveAgentIdState(target.agentId);
      if (typeof window !== "undefined") {
        writeMigratedKey(ACTIVE_AGENT_KEY, LEGACY_ACTIVE_AGENT_KEY, target.agentId);
      }
    }
  }, []);

  const focusChatWindow = useCallback(
    (id: string | null, currentComposerText?: string) => {
      const prev = focusedChatWindowIdRef.current;
      const draftKey = prev ?? "__ether__";
      if (typeof currentComposerText === "string") {
        const nextDrafts = {
          ...draftByWindowIdRef.current,
          [draftKey]: currentComposerText,
        };
        draftByWindowIdRef.current = nextDrafts;
        setDraftByWindowId(nextDrafts);
      }
      setFocusedChatWindowId(id);
      focusedChatWindowIdRef.current = id;
      if (id) {
        setActiveFloatingWindow(id);
        setOpenChatWindows((wins) => {
          const win = wins.find((w) => w.id === id);
          if (!win) return wins;
          if (win.kind === "agent" && win.agentId) {
            setChatTarget({ kind: "agent", agentId: win.agentId });
          } else if (win.conversationId) {
            setChatTarget({
              kind: "conversation",
              conversationId: win.conversationId,
            });
          }
          return wins.map((w) =>
            w.id === id ? { ...w, minimized: false } : w
          );
        });
      }
      const nextKey = id ?? "__ether__";
      return draftByWindowIdRef.current[nextKey] ?? "";
    },
    [setChatTarget]
  );

  const openOrFocusChatWindow = useCallback(
    (target: OpenChatWindowTarget, currentComposerText?: string) => {
      const phone = isPhoneViewport();
      // Agent DMs on phone use Social (single window), not a second Sheet.
      if (phone && target.kind === "agent") {
        openPanelRef.current?.({
          tab: "chat",
          agentId: target.agentId,
        });
        return chatWindowIdForAgent(target.agentId, target.agentChatId);
      }

      const id =
        target.kind === "agent"
          ? chatWindowIdForAgent(target.agentId, target.agentChatId)
          : chatWindowIdForConversation(target.conversationId);

      if (phone) {
        const nextEntry: PhoneSurfaceEntry = {
          kind: "chat-thread",
          conversationId:
            target.kind === "agent" ? undefined : target.conversationId,
          canvasId: id,
          label: target.title,
        };
        navigatePhoneSurfaceRef.current?.(nextEntry);
        setInformationPanelOpen(false);
        setInformationPanelMinimized(false);
        setPanelOpen(false);
        setPanelMinimized(false);
      } else {
        // desktop: unchanged
      }

      setOpenChatWindows((prev) => {
        const existing = prev.find((w) => w.id === id);
        const nextWin: OpenChatWindow =
          target.kind === "agent"
            ? {
                id,
                kind: "agent",
                title: target.title ?? "Intelligence",
                agentId: target.agentId,
                agentChatId: target.agentChatId ?? null,
                etherLines: target.etherLines ?? [],
                minimized: false,
              }
            : {
                id,
                kind: target.kind,
                title: target.title,
                conversationId: target.conversationId,
                minimized: false,
              };
        if (phone) {
          // One primary thread Sheet only.
          return existing
            ? [
                {
                  ...existing,
                  ...nextWin,
                  minimized: false,
                },
              ]
            : [nextWin];
        }
        if (existing) {
          return prev.map((w) =>
            w.id === id
              ? {
                  ...w,
                  minimized: false,
                  title:
                    target.kind === "agent" ? target.title ?? w.title : target.title,
                  etherLines:
                    target.kind === "agent" && target.etherLines
                      ? target.etherLines
                      : w.etherLines,
                  agentChatId:
                    target.kind === "agent"
                      ? target.agentChatId ?? w.agentChatId
                      : w.agentChatId,
                }
              : w
          );
        }
        return [...prev, nextWin];
      });

      const restored = focusChatWindow(id, currentComposerText);
      void restored;
      return id;
    },
    [focusChatWindow]
  );

  const closeChatWindow = useCallback((id: string) => {
    if (isPhoneViewport()) {
      if (restoringPhoneRef.current || isApplyingPhoneHistory()) return;
      dismissPhoneSurface();
      return;
    }
    setOpenChatWindows((prev) => prev.filter((w) => w.id !== id));
    setDraftByWindowId((d) => {
      const next = { ...d };
      delete next[id];
      return next;
    });
    setFocusedChatWindowId((cur) => (cur === id ? null : cur));
  }, []);

  const closeAllChatWindows = useCallback(() => {
    setOpenChatWindows([]);
    setDraftByWindowId({});
    setFocusedChatWindowId(null);
  }, []);

  const setChatWindowMinimized = useCallback((id: string, minimized: boolean) => {
    setOpenChatWindows((prev) =>
      prev.map((w) => (w.id === id ? { ...w, minimized } : w))
    );
  }, []);

  const updateChatWindowEtherLines = useCallback(
    (
      id: string,
      lines: ChatEtherLine[] | ((prev: ChatEtherLine[]) => ChatEtherLine[])
    ) => {
      setOpenChatWindows((prev) =>
        prev.map((w) => {
          if (w.id !== id) return w;
          const next =
            typeof lines === "function" ? lines(w.etherLines ?? []) : lines;
          return { ...w, etherLines: next };
        })
      );
    },
    []
  );

  const clearComposerDraft = useCallback((windowId: string | null) => {
    const key = windowId ?? "__ether__";
    setDraftByWindowId((d) => {
      if (!(key in d)) return d;
      const next = { ...d };
      delete next[key];
      return next;
    });
  }, []);

  const refreshDmConversations = useCallback(async () => {
    try {
      const res = await fetchDmConversations();
      setDmConversations(res.conversations);
      const total = res.conversations.reduce((s, c) => s + c.unreadCount, 0);
      setDmUnreadCount(total);
    } catch {
      /* ignore */
    }
  }, []);

  const onDmIncomingMessage = useCallback(
    (cb: (msg: DmMessage, conversationId: string) => void) => {
      dmMessageListeners.add(cb);
      return () => dmMessageListeners.delete(cb);
    },
    [dmMessageListeners]
  );

  const emitDmIncomingMessage = useCallback(
    (msg: DmMessage, conversationId: string) => {
      for (const cb of dmMessageListeners) {
        cb(msg, conversationId);
      }
    },
    [dmMessageListeners]
  );

  const refreshNotificationsUnread = useCallback(async () => {
    try {
      const res = await fetchNotificationUnreadCount();
      setNotificationsUnread(res.unreadCount);
    } catch {
      /* ignore */
    }
  }, []);

  const setActiveAgentId = useCallback(
    (id: string, opts?: { retainChatTarget?: boolean }) => {
      setActiveAgentIdState(id);
      if (!opts?.retainChatTarget) {
        setChatTargetState({ kind: "agent", agentId: id });
      }
      if (typeof window !== "undefined") {
        writeMigratedKey(ACTIVE_AGENT_KEY, LEGACY_ACTIVE_AGENT_KEY, id);
      }
    },
    []
  );

  const setPanelTab = useCallback((tab: PanelTab) => {
    panelTabRef.current = tab;
    setPanelTabState(tab);
    if (typeof window !== "undefined") {
      writeMigratedKey(PANEL_TAB_KEY, LEGACY_PANEL_TAB_KEY, tab);
    }
  }, []);

  // Keep refs warm for phone stack capture (panelTab / chatTarget initial).
  panelTabRef.current = panelTab;
  chatTargetRef.current = chatTarget;

  const setAgentsSection = useCallback((section: AgentsSection) => {
    setAgentsSectionState(section);
    if (typeof window !== "undefined") {
      writeMigratedKey(AGENTS_SECTION_KEY, LEGACY_AGENTS_SECTION_KEY, section);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored =
      readMigratedKey(ACTIVE_AGENT_KEY, LEGACY_ACTIVE_AGENT_KEY) ??
      readMigratedKey(ACTIVE_AGENT_KEY, "moneyai.activeAgentId");
    if (stored === "money-ai") {
      writeMigratedKey(ACTIVE_AGENT_KEY, LEGACY_ACTIVE_AGENT_KEY, "intelligence");
      setActiveAgentIdState("intelligence");
    }
    const legacyTab = readMigratedKey(PANEL_TAB_KEY, LEGACY_PANEL_TAB_KEY);
    if (
      legacyTab === "workflow" ||
      legacyTab === "channels" ||
      legacyTab === "contacts" ||
      legacyTab === "dms"
    ) {
      if (legacyTab === "workflow") {
        setAgentsSectionState("workflows");
        writeMigratedKey(AGENTS_SECTION_KEY, LEGACY_AGENTS_SECTION_KEY, "workflows");
      }
      writeMigratedKey(PANEL_TAB_KEY, LEGACY_PANEL_TAB_KEY, "chat");
    }
  }, []);

  const setPanelPos = useCallback((x: number, y: number) => {
    setPanelXState(x);
    setPanelYState(y);
    // Phone Social is full-bleed; never persist that geometry for desktop.
    if (typeof window !== "undefined" && !isPhoneViewport()) {
      writeMigratedKey(PANEL_X_KEY, LEGACY_PANEL_X_KEY, String(Math.round(x)));
      writeMigratedKey(PANEL_Y_KEY, LEGACY_PANEL_Y_KEY, String(Math.round(y)));
    }
  }, []);

  const setComposerWidth = useCallback(
    (width: number, opts?: { persist?: boolean }) => {
      setComposerWidthState(width);
      const persist = opts?.persist !== false;
      // Phone full-bleed and focus-tile applyLayout must not shrink desktop prefs.
      if (
        persist &&
        typeof window !== "undefined" &&
        !isPhoneViewport()
      ) {
        writeMigratedKey(
          COMPOSER_WIDTH_KEY,
          LEGACY_COMPOSER_WIDTH_KEY,
          String(Math.round(width))
        );
      }
    },
    []
  );

  const setPanelHeight = useCallback(
    (height: number, opts?: { persist?: boolean }) => {
      setPanelHeightState(height);
      const persist = opts?.persist !== false;
      if (
        persist &&
        typeof window !== "undefined" &&
        !isPhoneViewport()
      ) {
        writeMigratedKey(
          PANEL_HEIGHT_KEY,
          LEGACY_PANEL_HEIGHT_KEY,
          String(Math.round(height))
        );
      }
    },
    []
  );

  const [panelMinimized, setPanelMinimized] = useState(false);
  const [informationPanelMinimized, setInformationPanelMinimized] =
    useState(false);
  const [activeLeftTab, setActiveLeftTab] = useState<LeftRailTab>("info");
  activeLeftTabRef.current = activeLeftTab;

  const togglePanel = useCallback(() => {
    setPanelOpen((o) => {
      if (!o) setPanelMinimized(false);
      return !o;
    });
  }, []);

  const [informationPanelOpen, setInformationPanelOpen] = useState(false);
  informationPanelOpenRef.current = informationPanelOpen;
  const [informationNode, setInformationNode] =
    useState<GraphProjectionNode | null>(null);
  informationNodeRef.current = informationNode;
  const [openCanvases, setOpenCanvases] = useState<
    Array<{
      id: string;
      title: string;
      kind: string;
      nodeId?: string;
      node?: GraphProjectionNode;
    }>
  >([]);
  const [focusedCanvasId, setFocusedCanvasId] = useState<string | null>(null);
  focusedCanvasIdRef.current = focusedCanvasId;

  const focusOwner = useMemo(
    () => focusOwnerFromGraphNode(informationNode),
    [informationNode]
  );

  useEffect(() => {
    if (focusOwner.kind !== "agent") return;
    if (focusOwner.agentId === activeAgentId) return;
    setActiveAgentId(focusOwner.agentId);
  }, [focusOwner, activeAgentId, setActiveAgentId]);

  const capturePhoneSurface = useCallback((): PhoneSurfaceEntry | null => {
    if (!isPhoneViewport()) return null;
    // Prefer the stack module: openSurface can call navigate twice in one tick
    // before React refs (panelOpen / informationPanelOpen) update.
    const tracked = getPhoneSurfaceCurrent();
    if (tracked) return tracked;
    if (informationPanelOpenRef.current) {
      return {
        kind: "information",
        tab: activeLeftTabRef.current,
        canvasId: focusedCanvasIdRef.current ?? undefined,
        node: informationNodeRef.current,
        label: informationNodeRef.current?.label ?? activeLeftTabRef.current,
      };
    }
    const focusedId = focusedChatWindowIdRef.current;
    const wins = openChatWindowsRef.current;
    const focusedWin = focusedId
      ? wins.find((w) => w.id === focusedId)
      : undefined;
    if (focusedWin && focusedWin.kind !== "agent") {
      return {
        kind: "chat-thread",
        conversationId: focusedWin.conversationId,
        canvasId: focusedWin.id,
        label: focusedWin.title,
      };
    }
    if (panelOpenRef.current) {
      const target = chatTargetRef.current;
      return {
        kind: "social",
        tab: panelTabRef.current,
        agentId: target.kind === "agent" ? target.agentId : undefined,
        conversationId:
          target.kind === "conversation" ? target.conversationId : undefined,
        label: "Social",
      };
    }
    return null;
  }, []);

  const navigatePhoneSurface = useCallback(
    (next: PhoneSurfaceEntry) => {
      if (!isPhoneViewport()) return;
      if (restoringPhoneRef.current || isApplyingPhoneHistory()) {
        replacePhoneSurface(next);
        return;
      }
      const from = capturePhoneSurface();
      const same =
        from &&
        from.kind === next.kind &&
        (from.canvasId ?? "") === (next.canvasId ?? "") &&
        (from.tab ?? "") === (next.tab ?? "") &&
        (from.conversationId ?? "") === (next.conversationId ?? "");
      // One Information shell: tab/node changes replace, they do not stack.
      const infoTabSwitch =
        from?.kind === "information" && next.kind === "information";
      if (same || !from || infoTabSwitch) {
        replacePhoneSurface(next);
        return;
      }
      pushPhoneSurface(next, from);
    },
    [capturePhoneSurface]
  );
  navigatePhoneSurfaceRef.current = navigatePhoneSurface;

  const applyPhoneSurfaceRestore = useCallback(
    (entry: PhoneSurfaceEntry | null) => {
      restoringPhoneRef.current = true;
      try {
        if (!entry) {
          setPanelOpen(false);
          setPanelMinimized(false);
          setInformationPanelOpen(false);
          setInformationPanelMinimized(false);
          setOpenChatWindows([]);
          setDraftByWindowId({});
          setFocusedChatWindowId(null);
          return;
        }
        if (entry.kind === "social") {
          setInformationPanelOpen(false);
          setInformationPanelMinimized(false);
          setOpenChatWindows([]);
          setDraftByWindowId({});
          setFocusedChatWindowId(null);
          if (entry.conversationId) {
            setChatTarget({
              kind: "conversation",
              conversationId: entry.conversationId,
            });
          } else if (entry.agentId) {
            setChatTarget({ kind: "agent", agentId: entry.agentId });
          } else {
            setChatTarget({ kind: "agent", agentId: activeAgentId });
          }
          if (entry.tab === "chat" || !entry.tab) setPanelTab("chat");
          else setPanelTab(entry.tab as PanelTab);
          setPanelOpen(true);
          setPanelMinimized(false);
          queueMicrotask(() => setActiveFloatingWindow("chat"));
          return;
        }
        if (entry.kind === "information") {
          setPanelOpen(false);
          setPanelMinimized(false);
          setOpenChatWindows([]);
          setDraftByWindowId({});
          setFocusedChatWindowId(null);
          if (entry.node) setInformationNode(entry.node);
          if (entry.tab) setActiveLeftTab(entry.tab as LeftRailTab);
          else setActiveLeftTab("info");
          setInformationPanelOpen(true);
          setInformationPanelMinimized(false);
          if (entry.canvasId) setFocusedCanvasId(entry.canvasId);
          queueMicrotask(() =>
            setActiveFloatingWindow(entry.canvasId ?? "information")
          );
          return;
        }
        if (entry.kind === "chat-thread" && entry.conversationId) {
          setPanelOpen(false);
          setPanelMinimized(false);
          setInformationPanelOpen(false);
          setInformationPanelMinimized(false);
          const id =
            entry.canvasId ??
            chatWindowIdForConversation(entry.conversationId);
          setOpenChatWindows([
            {
              id,
              kind: "dm",
              title: entry.label ?? "Chat",
              conversationId: entry.conversationId,
              minimized: false,
            },
          ]);
          setFocusedChatWindowId(id);
          setChatTarget({
            kind: "conversation",
            conversationId: entry.conversationId,
          });
          queueMicrotask(() => setActiveFloatingWindow(id));
        }
      } finally {
        // Sheet onOpenChange(false) runs after this tick when Information closes
        // during a Social restore. Keep the guard until then.
        queueMicrotask(() => {
          restoringPhoneRef.current = false;
        });
      }
    },
    [activeAgentId, setChatTarget, setPanelTab]
  );

  useEffect(() => {
    setPhoneSurfaceRestoreHandler(applyPhoneSurfaceRestore);
    const onStack = () => setPhoneCanGoBack(phoneCanGoBackFn());
    onStack();
    window.addEventListener("godmode:phone-surface-stack", onStack);
    return () => {
      setPhoneSurfaceRestoreHandler(null);
      window.removeEventListener("godmode:phone-surface-stack", onStack);
    };
  }, [applyPhoneSurfaceRestore]);

  const phoneGoBack = useCallback(() => {
    phoneGoBackFn();
  }, []);

  const presentInformationPanel = useCallback((node: GraphProjectionNode, replace = false) => {
    const canvasId = `information:${node.id}`;
    if (isPhoneViewport()) {
      navigatePhoneSurface({
        kind: "information",
        tab: "info",
        canvasId,
        node,
        label: node.label,
      });
      setOpenChatWindows([]);
      setDraftByWindowId({});
      setFocusedChatWindowId(null);
      setPanelOpen(false);
      setPanelMinimized(false);
    }
    setInformationNode(node);
    setActiveLeftTab("info");
    setInformationPanelOpen(true);
    setInformationPanelMinimized(false);
    queueMicrotask(() => setActiveFloatingWindow(canvasId));
    const canvas = {
      id: canvasId,
      title: `Information · ${node.label}`,
      kind: "information" as const,
      nodeId: node.id,
      node,
    };
    setOpenCanvases((prev) => {
      if (replace) {
        return [...prev.filter((c) => c.kind !== "information"), canvas];
      }
      const existing = prev.find((c) => c.id === canvasId);
      if (existing) {
        return prev.map((c) => (c.id === canvasId ? { ...c, ...canvas } : c));
      }
      return [...prev, canvas];
    });
    setFocusedCanvasId(canvasId);
  }, [navigatePhoneSurface]);

  const openInformationPanel = useCallback(
    (node: GraphProjectionNode) => presentInformationPanel(node, false),
    [presentInformationPanel]
  );
  const replaceInformationPanel = useCallback(
    (node: GraphProjectionNode) => presentInformationPanel(node, true),
    [presentInformationPanel]
  );

  const focusInformationCanvas = useCallback((canvasId: string) => {
    setOpenCanvases((prev) => {
      const hit = prev.find((c) => c.id === canvasId);
      if (hit?.node) {
        setInformationNode(hit.node);
        const surface = floatingSurfaceForNodeId(hit.node.id);
        setActiveLeftTab(
          surface ? (surface.tab as LeftRailTab) : "info"
        );
      }
      return prev;
    });
    setFocusedCanvasId(canvasId);
    setInformationPanelOpen(true);
    setInformationPanelMinimized(false);
    queueMicrotask(() => setActiveFloatingWindow(canvasId));
  }, []);

  const closeInformationCanvas = useCallback((canvasId: string) => {
    setOpenCanvases((prev) => {
      const next = prev.filter((c) => c.id !== canvasId);
      const closingFocused = focusedCanvasId === canvasId;
      if (closingFocused) {
        const fallback = next.filter((c) => c.kind === "information").at(-1);
        if (fallback?.node) {
          setInformationNode(fallback.node);
          setFocusedCanvasId(fallback.id);
          queueMicrotask(() => setActiveFloatingWindow(fallback.id));
        } else {
          setInformationPanelOpen(false);
          setInformationPanelMinimized(false);
          setFocusedCanvasId(null);
        }
      }
      return next;
    });
  }, [focusedCanvasId]);

  const closeInformationPanel = useCallback(() => {
    if (isPhoneViewport()) {
      if (restoringPhoneRef.current || isApplyingPhoneHistory()) return;
      // X dismisses to Graph but keeps the surface on the back stack.
      dismissPhoneSurface();
      return;
    }
    if (focusedCanvasId) {
      closeInformationCanvas(focusedCanvasId);
      return;
    }
    setInformationPanelOpen(false);
    setInformationPanelMinimized(false);
    setOpenCanvases((prev) => {
      const nodeId = informationNode?.id;
      if (!nodeId) return prev.filter((c) => c.kind !== "information");
      return prev.filter((c) => c.id !== `information:${nodeId}`);
    });
    setFocusedCanvasId((id) =>
      id?.startsWith("information:") ? null : id
    );
  }, [closeInformationCanvas, focusedCanvasId, informationNode?.id]);

  const openLeftRailTab = useCallback((tab: LeftRailTab) => {
    if (tab === "dms" || tab === "channels" || tab === "contacts") {
      if (isPhoneViewport()) {
        navigatePhoneSurface({
          kind: "social",
          tab: "chat",
          label: "Social",
        });
        setInformationPanelOpen(false);
        setInformationPanelMinimized(false);
        setOpenChatWindows([]);
        setFocusedChatWindowId(null);
      }
      setPanelTab("chat");
      setPanelOpen(true);
      setPanelMinimized(false);
      queueMicrotask(() => setActiveFloatingWindow("chat"));
      return;
    }
    if (isPhoneViewport()) {
      navigatePhoneSurface({
        kind: "information",
        tab,
        canvasId: focusedCanvasId ?? "information",
        node: informationNode,
        label: tab,
      });
      setOpenChatWindows([]);
      setDraftByWindowId({});
      setFocusedChatWindowId(null);
      setPanelOpen(false);
      setPanelMinimized(false);
    }
    setActiveLeftTab(tab);
    setInformationPanelOpen(true);
    setInformationPanelMinimized(false);
    queueMicrotask(() =>
      setActiveFloatingWindow(focusedCanvasId ?? "information")
    );
  }, [focusedCanvasId, informationNode, navigatePhoneSurface]);

  const openPanel = useCallback(
    (opts?: {
      tab?: PanelTab;
      agentId?: string;
      conversationId?: string;
      contactUserId?: string;
      chatId?: string;
      maximized?: boolean;
      prompt?: string;
      autoSend?: boolean;
      knowledgeSubTab?: KnowledgeSubTab;
      artifactId?: string;
      artifactName?: string;
    }) => {
      if (opts?.conversationId) {
        setChatTarget({ kind: "conversation", conversationId: opts.conversationId });
      } else if (opts?.chatId) {
        setChatTarget({
          kind: "agent",
          agentId: opts.agentId ?? "intelligence",
        });
        setPendingChatId(opts.chatId);
      } else if (opts?.agentId) {
        setChatTarget({ kind: "agent", agentId: opts.agentId });
        // Agent chat uses IntelligencePanel. The page composer sends the turn.
      } else if (opts?.contactUserId) {
        void createDmConversation({
          kind: "direct",
          memberUserIds: [opts.contactUserId],
        })
          .then((r) => {
            setChatTarget({
              kind: "conversation",
              conversationId: r.conversation.id,
            });
            void refreshDmConversations();
          })
          .catch(() => undefined);
      }

      const requestedTab =
        opts?.tab === "dms" ||
        opts?.tab === "channels" ||
        opts?.tab === "contacts"
          ? "chat"
          : opts?.chatId && !opts?.tab
            ? "chat"
            : opts?.tab;

      const phone = isPhoneViewport();
      const openAsInformation =
        Boolean(requestedTab && requestedTab !== "chat") ||
        Boolean(opts?.artifactId);

      if (phone) {
        setOpenChatWindows([]);
        setDraftByWindowId({});
        setFocusedChatWindowId(null);
        if (openAsInformation) {
          const tab = (requestedTab ?? "knowledge") as LeftRailTab;
          navigatePhoneSurface({
            kind: "information",
            tab,
            label: tab,
          });
          setPanelOpen(false);
          setPanelMinimized(false);
        } else {
          navigatePhoneSurface({
            kind: "social",
            tab: "chat",
            agentId: opts?.agentId,
            conversationId: opts?.conversationId,
            label: "Social",
          });
          setInformationPanelOpen(false);
          setInformationPanelMinimized(false);
          setPanelOpen(true);
          setPanelMinimized(false);
        }
      } else {
        setPanelOpen(true);
        setPanelMinimized(false);
      }
      if (requestedTab) {
        setPanelTab(requestedTab);
        if (requestedTab !== "chat") {
          setActiveLeftTab(requestedTab as LeftRailTab);
          setInformationPanelOpen(true);
          setInformationPanelMinimized(false);
        }
      }
      if (opts?.knowledgeSubTab) setKnowledgeSubTab(opts.knowledgeSubTab);
      if (opts?.artifactId) {
        setKnowledgeSubTab("artifacts");
        setPanelTab("knowledge");
        setArtifactViewer({ id: opts.artifactId, name: opts.artifactName });
        if (phone) {
          setPanelOpen(false);
          setInformationPanelOpen(true);
          setInformationPanelMinimized(false);
        }
      }
      if (typeof opts?.maximized === "boolean") {
        setPanelMaximized(opts.maximized);
      }
      if (opts?.prompt) {
        if (opts.autoSend) setAutoSendPrompt(opts.prompt);
        else setSeedText(opts.prompt);
      }
    },
    [
      setPanelTab,
      setChatTarget,
      setPendingChatId,
      refreshDmConversations,
      setKnowledgeSubTab,
      navigatePhoneSurface,
    ]
  );

  openPanelRef.current = openPanel;

  const setPanelOpenAware = useCallback((open: boolean) => {
    if (!open && isPhoneViewport()) {
      if (restoringPhoneRef.current || isApplyingPhoneHistory()) return;
      dismissPhoneSurface();
      return;
    }
    if (open && isPhoneViewport() && !restoringPhoneRef.current) {
      navigatePhoneSurfaceRef.current?.({
        kind: "social",
        tab: panelTabRef.current || "chat",
        label: "Social",
      });
    }
    setPanelOpen(open);
    if (open) setPanelMinimized(false);
  }, []);

  const discussArtifactInChat = useCallback(
    (opts: { id: string; name: string; agentId?: string; prompt?: string }) => {
      const agentId = opts.agentId ?? activeAgentId;
      setChatTarget({ kind: "agent", agentId });
      setPanelTab("chat");
      if (isPhoneViewport()) {
        navigatePhoneSurface({
          kind: "social",
          tab: "chat",
          agentId,
          label: "Social",
        });
        setInformationPanelOpen(false);
        setOpenChatWindows([]);
        setFocusedChatWindowId(null);
      }
      setPanelOpen(true);
      addArtifactMention({ id: opts.id, name: opts.name });
      setRequestNewChat(true);
      setSeedText(
        opts.prompt ??
          `I have questions about the attached report "${opts.name}".`
      );
    },
    [
      activeAgentId,
      setChatTarget,
      setPanelTab,
      addArtifactMention,
      navigatePhoneSurface,
    ]
  );

  const startNewChat = useCallback(() => {
    setPanelTab("chat");
    if (isPhoneViewport()) {
      navigatePhoneSurface({
        kind: "social",
        tab: "chat",
        label: "Social",
      });
      setInformationPanelOpen(false);
      setOpenChatWindows([]);
      setFocusedChatWindowId(null);
    }
    setPanelOpen(true);
    setRequestNewChat(true);
  }, [setPanelTab, navigatePhoneSurface]);

  useEffect(() => {
    if (!user || isVisitor) return;
    void refreshDmConversations();
    void refreshNotificationsUnread();
  }, [
    user,
    isVisitor,
    activeTenantId,
    refreshDmConversations,
    refreshNotificationsUnread,
  ]);

  useEffect(() => {
    if (!user || isVisitor) return;
    let sock: WebSocket | null = null;
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const host = window.location.host;
    const tenantId = readTenantId();
    const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : "";
    sock = new WebSocket(`${proto}//${host}/ws${qs}`);

    sock.onopen = () => {
      if (tenantId) {
        sock?.send(JSON.stringify({ type: "join_room", room: `tenant:${tenantId}` }));
      }
      sock?.send(JSON.stringify({ type: "join_room", room: `user:${user.id}` }));
    };

    sock.onmessage = (ev) => {
      try {
        const raw = JSON.parse(ev.data) as {
          type?: string;
          data?: {
            message?: DmMessage;
            conversationId?: string;
            conversation?: DmConversation;
          };
        };
        if (raw.type === "dm_message" && raw.data?.message) {
          const incoming = raw.data.message;
          const convId = raw.data.conversationId ?? incoming.conversationId;
          for (const cb of dmMessageListeners) {
            cb(incoming, convId);
          }
          const activeConvId =
            chatTarget.kind === "conversation" ? chatTarget.conversationId : null;
          if (
            incoming.senderUserId !== user.id &&
            (!panelOpen || activeConvId !== convId)
          ) {
            setDmUnreadCount((n) => n + 1);
            const preview = incoming.bodyText?.trim() || "New message";
            toast(preview, {
              action: {
                label: "Open",
                onClick: () =>
                  openPanel({ conversationId: convId, tab: "chat" }),
              },
            });
          }
          void refreshDmConversations();
        }
        if (
          raw.type === "dm_conversation_created" ||
          raw.type === "dm_member_added" ||
          raw.type === "dm_member_removed"
        ) {
          void refreshDmConversations();
        }
        if (raw.type === "dm_read") {
          void fetchDmUnread()
            .then((r) => setDmUnreadCount(r.unread))
            .catch(() => undefined);
        }
        if (raw.type === "notification") {
          setNotificationsUnread((n) => n + 1);
          const notif = (
            raw.data as {
              notification?: {
                id?: string;
                title?: string;
                body?: string;
                link?: string;
              };
            } | undefined
          )?.notification;
          if (notif?.title) {
            toast(notif.title, {
              // Ties the ephemeral toast to its durable hub notification row.
              id: notif.id ? `server-notification:${notif.id}` : undefined,
              description: notif.body ?? undefined,
              // The toast keeps its own link in the drawer row; this action
              // points straight at the header bell's notification list.
              action: {
                label: "View notifications",
                onClick: () => {
                  window.dispatchEvent(
                    new CustomEvent(NOTIFICATIONS_SURFACE_EVENT)
                  );
                },
              },
            });
          }
        }
      } catch {
        /* ignore */
      }
    };

    return () => {
      sock?.close();
    };
  }, [
    user,
    isVisitor,
    activeTenantId,
    dmMessageListeners,
    refreshDmConversations,
    panelOpen,
    chatTarget,
    openPanel,
  ]);

  // Global Ctrl/Cmd+L toggles the Intelligence panel, mirroring Cursor.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "l") {
        e.preventDefault();
        setPanelOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Reset the per-page snapshot whenever the route changes so stale page
  // data from a previous page doesn't leak into the model's context.
  useEffect(() => {
    setPageSnapshot(null);
  }, [pathname]);

  const { crumb, pageKind, pageLabel } = useMemo(
    () => computeBreadcrumb(pathname, departments),
    [pathname, departments]
  );

  const registerMentionSource = useCallback((src: MentionSource) => {
    setMentionSources((prev) => {
      const next = prev.filter((s) => s.id !== src.id);
      next.push(src);
      return next;
    });
    return () => {
      setMentionSources((prev) => prev.filter((s) => s.id !== src.id));
    };
  }, []);

  const buildPlatformContext = useCallback(
    async (mentionIds: string[]): Promise<PlatformContextPayload> => {
      const mentioned: Array<{ id: string; label: string; data: unknown }> = [];
      for (const id of mentionIds) {
        const src = mentionSources.find((s) => s.id === id);
        if (!src) continue;
        try {
          mentioned.push({ id: src.id, label: src.label, data: await src.resolve() });
        } catch {
          /* skip sources that fail to resolve */
        }
      }
      return {
        breadcrumb: crumb,
        pathname,
        pageKind,
        pageLabel,
        pageSnapshot: pageSnapshot?.data,
        mentionedSources: mentioned.length ? mentioned : undefined,
        visualChat: readVisualChatEnabled(),
      };
    },
    [crumb, pathname, pageKind, pageLabel, pageSnapshot, mentionSources]
  );

  const captureScreenshot = useCallback(async (): Promise<string | null> => {
    return capturePageScreenshot();
  }, []);

  const value = useMemo<IntelligenceContextValue>(
    () => ({
      breadcrumb: crumb,
      pathname,
      pageSnapshot,
      setPageSnapshot,
      mentionSources,
      registerMentionSource,
      buildPlatformContext,
      captureScreenshot,
      panelOpen,
      setPanelOpen: setPanelOpenAware,
      togglePanel,
      phoneCanGoBack,
      phoneGoBack,
      panelMaximized,
      setPanelMaximized,
      panelMinimized,
      setPanelMinimized,
      openPanel,
      informationPanelOpen,
      setInformationPanelOpen,
      informationNode,
      focusOwner,
      informationPanelMinimized,
      setInformationPanelMinimized,
      activeLeftTab,
      setActiveLeftTab,
      openChatWindows,
      focusedChatWindowId,
      draftByWindowId,
      focusChatWindow,
      openOrFocusChatWindow,
      closeChatWindow,
      closeAllChatWindows,
      setChatWindowMinimized,
      updateChatWindowEtherLines,
      clearComposerDraft,
      chatInboxOpen,
      setChatInboxOpen,
      chatInboxMinimized,
      setChatInboxMinimized,
      openInformationPanel,
      replaceInformationPanel,
      closeInformationPanel,
      focusInformationCanvas,
      closeInformationCanvas,
      openLeftRailTab,
      openCanvases,
      focusedCanvasId,
      setFocusedCanvasId,
      seedText,
      setSeedText,
      autoSendPrompt,
      setAutoSendPrompt,
      pendingComposerImages,
      setPendingComposerImages,
      pendingChatId,
      setPendingChatId,
      composerWidth,
      setComposerWidth,
      panelHeight,
      setPanelHeight,
      panelX,
      panelY,
      setPanelPos,
      panelTab,
      setPanelTab,
      agentsSection,
      setAgentsSection,
      activeAgentId,
      setActiveAgentId,
      chatTarget,
      setChatTarget,
      dmConversations,
      refreshDmConversations,
      dmUnreadCount,
      onDmIncomingMessage,
      emitDmIncomingMessage,
      notificationsUnread,
      refreshNotificationsUnread,
      reviewUnread,
      bumpReviewUnread,
      clearReviewUnread,
      knowledgeSubTab,
      setKnowledgeSubTab,
      artifactViewer,
      openArtifactViewer,
      closeArtifactViewer,
      artifactMentions,
      addArtifactMention,
      removeArtifactMention,
      clearArtifactMentions,
      discussArtifactInChat,
      startNewChat,
      requestNewChat,
      clearNewChatRequest,
      autoAcceptTools,
      setAutoAcceptTools,
      chatMode,
      setChatMode,
      toolAutonomy,
      setToolAutonomy,
      passengerMode,
      setPassengerMode,
      chatTickerLines,
      publishChatTicker,
    }),
    [
      crumb,
      pathname,
      pageSnapshot,
      mentionSources,
      registerMentionSource,
      buildPlatformContext,
      captureScreenshot,
      panelOpen,
      setPanelOpenAware,
      togglePanel,
      phoneCanGoBack,
      phoneGoBack,
      panelMaximized,
      panelMinimized,
      openPanel,
      informationPanelOpen,
      setInformationPanelOpen,
      informationNode,
      focusOwner,
      informationPanelMinimized,
      activeLeftTab,
      openInformationPanel,
      replaceInformationPanel,
      closeInformationPanel,
      focusInformationCanvas,
      closeInformationCanvas,
      openLeftRailTab,
      openChatWindows,
      focusedChatWindowId,
      draftByWindowId,
      focusChatWindow,
      openOrFocusChatWindow,
      closeChatWindow,
      closeAllChatWindows,
      setChatWindowMinimized,
      updateChatWindowEtherLines,
      clearComposerDraft,
      chatInboxOpen,
      setChatInboxOpen,
      chatInboxMinimized,
      setChatInboxMinimized,
      openCanvases,
      focusedCanvasId,
      setFocusedCanvasId,
      seedText,
      autoSendPrompt,
      pendingComposerImages,
      pendingChatId,
      composerWidth,
      setComposerWidth,
      panelHeight,
      setPanelHeight,
      panelX,
      panelY,
      setPanelPos,
      panelTab,
      setPanelTab,
      agentsSection,
      setAgentsSection,
      activeAgentId,
      setActiveAgentId,
      chatTarget,
      setChatTarget,
      dmConversations,
      refreshDmConversations,
      dmUnreadCount,
      onDmIncomingMessage,
      emitDmIncomingMessage,
      notificationsUnread,
      refreshNotificationsUnread,
      reviewUnread,
      bumpReviewUnread,
      clearReviewUnread,
      knowledgeSubTab,
      setKnowledgeSubTab,
      artifactViewer,
      openArtifactViewer,
      closeArtifactViewer,
      artifactMentions,
      addArtifactMention,
      removeArtifactMention,
      clearArtifactMentions,
      discussArtifactInChat,
      startNewChat,
      requestNewChat,
      clearNewChatRequest,
      autoAcceptTools,
      setAutoAcceptTools,
      chatMode,
      setChatMode,
      toolAutonomy,
      setToolAutonomy,
      passengerMode,
      setPassengerMode,
      chatTickerLines,
      publishChatTicker,
    ]
  );

  return <IntelligenceCtx.Provider value={value}>{children}</IntelligenceCtx.Provider>;
}

export function useIntelligence(): IntelligenceContextValue {
  const ctx = useContext(IntelligenceCtx);
  if (!ctx) {
    throw new Error("useIntelligence must be used within IntelligenceProvider");
  }
  return ctx;
}

/**
 * Pages call this to publish their structured data to Intelligence. The snapshot
 * is automatically cleared on navigation. `data` should be cheap to serialize.
 */
export function usePageContext(snapshot: PageContextSnapshot | null): void {
  const ctx = useContext(IntelligenceCtx);
  const serialized = snapshot ? JSON.stringify(snapshot) : null;
  useEffect(() => {
    if (!ctx) return;
    ctx.setPageSnapshot(snapshot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialized]);
}

/**
 * Registers an @-mentionable context source for the lifetime of the component.
 */
export function useMentionSource(src: MentionSource | null): void {
  const ctx = useContext(IntelligenceCtx);
  const key = src ? `${src.id}|${src.label}` : null;
  useEffect(() => {
    if (!ctx || !src) return;
    return ctx.registerMentionSource(src);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
