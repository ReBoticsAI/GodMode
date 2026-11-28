import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ErrorInfo,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  BotIcon,
  BrainIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ClockIcon,
  FileCodeIcon,
  ImageIcon,
  Maximize2Icon,
  MessageCircleIcon,
  Minimize2Icon,
  MinusIcon,
  PlusIcon,
  Share2Icon,
  Trash2Icon,
  UsersIcon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useTheme } from "next-themes";
import { ChatAttachmentImage } from "@/components/intelligence/ChatAttachmentLightbox";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { cn } from "@/lib/utils";
import { GRAPH_CHAT_WINDOW_Z } from "@/lib/graph-chrome-layout";
import { getMaximizedFocusBounds } from "@/lib/floating-window-bounds";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  clampComposerWidth,
  clampPanelHeight,
  MIN_COMPOSER_WIDTH,
  useIntelligence,
  type PanelTab,
} from "@/lib/intelligence-context";
import {
  INTELLIGENCE_ALLOWANCE_OUT_MESSAGE,
  INTELLIGENCE_ENTRY_ACTIONS,
  INTELLIGENCE_ENTRY_QUESTION,
  INTELLIGENCE_ENTRY_TITLE,
  INTELLIGENCE_VISITOR_SIGNUP_MESSAGE,
  type IntelligenceEntryActionId,
} from "@/lib/intelligence-interests";
import { isInferenceAllowanceExhaustedError } from "@/lib/explore-buy-tour";
import {
  CLOUD_GUIDE_DONE_EVENT,
  openCloudSignupFallback,
  playCloudGuide,
} from "@/lib/cloud-guide";
import { isPhoneViewport } from "@/lib/graph-phone-shell";
import {
  INFERENCE_OFFER_DONE_EVENT,
  playInferenceOffer,
  type InferenceOfferKind,
} from "@/lib/inference-offer";
import { AI_NAME } from "@/lib/navigation";
import { detectDesktopOsFromNavigator } from "@/lib/desktop-os";
import {
  canonicalGuideChoice,
  choiceOptionsForUserAgent,
  GUIDE_CHOICE_EVENT,
  isCanonicalGuideChoice,
  SECURE_CAPTURE_EVENT,
  type GuideChoiceCard,
  type SecureCaptureCard,
} from "@/lib/guide-next-choice";
import {
  displayNameForAgent,
  fallbackAgentLabel,
  isChannelAgentId,
  isPersonaAgent,
  sharesUserTooling,
} from "@/lib/focus-chrome";
import { ChatTurn } from "./ChatTurn";
import { useAiStatus } from "@/hooks/use-ai-status";
import { useIsMobile, useIsPhone } from "@/hooks/use-mobile";
import {
  focusWindowAnchors,
  soloWindowAnchor,
  snapToFocusAnchor,
} from "@/lib/floating-window-anchors";
import { snapRectToGrid } from "@/lib/floating-window-grid";
import {
  anchorWindowAndMirror,
  registerFloatingWindow,
  applyActiveFocusLayout,
  floatingTitleWindowIdAt,
  setTileSwapHighlight,
  swapFocusWindowSlots,
  setActiveFloatingWindow,
} from "@/lib/floating-window-registry";
import { useAgentMentionSources } from "@/hooks/use-agent-mention-sources";
import { useKanbanTodosForChat } from "@/hooks/use-kanban-todos-for-chat";
import {
  createAiMemory,
  deleteAiChat,
  fetchAiAgent,
  fetchAiAgents,
  fetchAiChats,
  fetchAiChat,
  fetchAiMessages,
  fetchAiQueue,
  fetchChatSession,
  startSharedChatSession,
  confirmAiTool,
  streamAiChat,
  truncateAiChat,
  deleteAiChatMessage,
  fetchAiArtifact,
  ensureAgentDm,
  fetchDmMessages,
  fetchDmDirectory,
  fetchCloudLobbyMessages,
  fetchModelCatalog,
  getActiveTenantId,
  markDmConversationRead,
  sendDmMessage,
  refreshCursorSession,
  selectIntelligenceModel,
  type AiChat,
  type CatalogModel,
  type DmMessage,
  type PublicChannelRow,
  type PublicChatEntitlement,
} from "@/api";
import { useTenant } from "@/lib/tenant-context";
import {
  VISITOR_AGENT_ID,
  VISITOR_MODEL_LABEL,
  isVisitorUser,
} from "@/lib/visitor-capabilities";
import { WindowDensityControls } from "@/components/floating/WindowDensityControls";
import AuthGate from "@/pages/AuthGate";
import Bank from "@/pages/Bank";
import Vault from "@/pages/Vault";
import { SupportContent } from "@/pages/Support";
import {
  getWindowDensity,
  WINDOW_DENSITY_EVENT,
} from "@/lib/floating-window-density";
import { CalendarBoard } from "./calendar/CalendarBoard";
import { BenchmarksPanel } from "./BenchmarksPanel";
import { AutomationsPanel } from "@/pages/Automations";
import { KnowledgePanel } from "@/pages/intelligence-flow/KnowledgePanel";
import { NotificationsList } from "@/components/NotificationsList";
import {
  ChatDirectorySidebar,
  homeLabelFromUser,
} from "./ChatDirectorySidebar";
import { GuideChoiceChart } from "./GuideChoiceChart";
import { UserSecureCaptureCard } from "./UserSecureCaptureCard";
import { AgentSearch } from "./AgentSearch";
import { ActiveWorkPanel } from "./projects/ActiveWorkPanel";
import { Markdown } from "./Markdown";
import { ArtifactViewerDialog, artifactViewerHref } from "./ArtifactViewerDialog";
import { useOptionalChatShellChrome } from "@/components/chat-shell/chat-shell-chrome-context";
import { useOptionalCollaborationCanvas } from "@/components/chat-shell/collaboration-canvas-context";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  applyGuideUiAction,
  cancelGraphTour,
  GRAPH_TOUR_DONE_EVENT,
  GRAPH_TOUR_LINE_EVENT,
  GRAPH_TOUR_RESET_EVENT,
  guideUiActionFromToolResult,
} from "@/lib/guide-ui-action";
import { chatScrollAction } from "@/lib/chat-scroll-policy";
import { DigitalYouIcon } from "./DigitalYouIcon";
import {
  PartsBuilder,
  estimateTokens,
  partsToPlainText,
  partsAnswerText,
  type MsgPart,
} from "./chat-parts";
import {
  IntelligenceComposer,
  type ComposerSubmit,
} from "./IntelligenceComposer";
import { syncMissionsAfterChat } from "@/components/graph/GraphMissionsPanel";

/** Persist last agent ChatSession across browser tabs (#872 continuous thread). */
function lastAgentChatStorageKey(agentId: string): string {
  return `godmode:lastAgentChat:${agentId}`;
}

function readLastAgentChatHint(agentId: string): string | null {
  try {
    const v = localStorage.getItem(lastAgentChatStorageKey(agentId));
    return v?.trim() || null;
  } catch {
    return null;
  }
}

function writeLastAgentChatHint(agentId: string, chatId: string | null): void {
  try {
    const key = lastAgentChatStorageKey(agentId);
    if (!chatId) localStorage.removeItem(key);
    else localStorage.setItem(key, chatId);
  } catch {
    // ignore quota / private mode
  }
}

interface UiMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  images?: string[];
  thinking?: string | null;
  /** Structured Cursor-style parts for assistant turns (tools/thinking/todos/text). */
  parts?: MsgPart[];
  streaming?: boolean;
  /** Live status while waiting for the first token (e.g. Starting Cursor…). */
  statusText?: string;
  dmSenderKind?: "user" | "agent";
  dmSenderName?: string;
  isOwn?: boolean;
}

interface PanelBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

class PanelErrorBoundary extends Component<
  { children: ReactNode; resetKey: string },
  { error: string | null; resetKey: string }
> {
  state = { error: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: unknown) {
    return {
      error: error instanceof Error ? error.message : "Intelligence panel crashed",
    };
  }

  static getDerivedStateFromProps(
    props: { resetKey: string },
    state: { error: string | null; resetKey: string }
  ) {
    if (props.resetKey !== state.resetKey) {
      return { error: null, resetKey: props.resetKey };
    }
    return null;
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("[intelligence] panel render failed", error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="m-3 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          Intelligence panel failed to render: {this.state.error}
        </div>
      );
    }
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {this.props.children}
      </div>
    );
  }
}

/**
 * Social / chat uses the same rail-aware playfield as other Graph floaters so
 * it never covers the left tabs rail or right tools rail.
 */
function getPanelBounds(): PanelBounds {
  return getMaximizedFocusBounds();
}

function clampPanelPos(
  x: number,
  y: number,
  width: number,
  height: number,
  bounds: PanelBounds
): { x: number; y: number } {
  const maxX = Math.max(bounds.x, bounds.x + bounds.width - width);
  const maxY = Math.max(bounds.y, bounds.y + bounds.height - height);
  return {
    x: Math.round(Math.max(bounds.x, Math.min(maxX, x))),
    y: Math.round(Math.max(bounds.y, Math.min(maxY, y))),
  };
}

const AGENT_WINDOW_TABS = [
  "projects",
  "calendar",
  "knowledge",
  "bank",
  "vault",
  "benchmarks",
  "notifications",
  "support",
] as const;

type AgentWindowTab = (typeof AGENT_WINDOW_TABS)[number];

function isAgentWindowTab(tab: PanelTab): tab is AgentWindowTab {
  return (AGENT_WINDOW_TABS as readonly string[]).includes(tab);
}

function ChatHistoryMenu({
  chats,
  conversations,
  onOpenChat,
  onDeleteChat,
  onOpenConversation,
}: {
  chats: AiChat[];
  conversations: Array<{
    id: string;
    displayTitle: string;
    unreadCount: number;
  }>;
  onOpenChat: (id: string) => void;
  onDeleteChat: (id: string) => void;
  onOpenConversation: (id: string) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-[10px] text-muted-foreground hover:bg-muted hover:text-foreground"
            title="Chat history"
          >
            <ClockIcon className="size-3" />
            History
          </button>
        }
      />
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel>Agent chats</DropdownMenuLabel>
        {chats.length === 0 && (
          <DropdownMenuItem disabled>No saved chats</DropdownMenuItem>
        )}
        {chats.map((c) => (
          <DropdownMenuItem
            key={c.id}
            onClick={() => onOpenChat(c.id)}
            className="group/chat"
          >
            <span className="truncate">{c.title}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteChat(c.id);
              }}
              className="ml-auto opacity-0 transition-opacity group-hover/chat:opacity-100"
            >
              <Trash2Icon className="size-3.5 text-muted-foreground hover:text-destructive" />
            </button>
          </DropdownMenuItem>
        ))}
        {conversations.length > 0 && (
          <>
            <DropdownMenuLabel>Conversations</DropdownMenuLabel>
            {conversations.map((c) => (
              <DropdownMenuItem
                key={c.id}
                onClick={() => onOpenConversation(c.id)}
              >
                <span className="truncate">{c.displayTitle}</span>
                {c.unreadCount > 0 ? (
                  <span className="ml-auto rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground">
                    {c.unreadCount}
                  </span>
                ) : null}
              </DropdownMenuItem>
            ))}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ChatWindowTabs({
  tab,
  onTabChange,
}: {
  tab: PanelTab;
  onTabChange: (tab: PanelTab) => void;
}) {
  const group = isAgentWindowTab(tab) ? "profile" : "chat";
  const [agentTab, setAgentTab] = useState<AgentWindowTab>("projects");

  useEffect(() => {
    if (isAgentWindowTab(tab)) setAgentTab(tab);
  }, [tab]);

  const subtabClass = "min-w-max px-3 text-xs";
  const topTabClass =
    "inline-flex h-[calc(100%-1px)] min-w-0 flex-1 items-center justify-center rounded-md px-2 py-0.5 text-sm font-medium";

  return (
    <div className="flex min-w-0 shrink-0 flex-col gap-1 border-b pt-1">
      <div className="px-2 pb-1">
        <div
          role="tablist"
          aria-label="Conversation"
          className="flex h-9 w-full items-center rounded-lg bg-muted p-[3px]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={group === "chat"}
            className={cn(
              topTabClass,
              group === "chat"
                ? "bg-background text-foreground shadow-sm dark:bg-input/30 dark:text-foreground"
                : "text-foreground/60 hover:text-foreground dark:text-muted-foreground dark:hover:text-foreground"
            )}
            onClick={() => onTabChange("chat")}
          >
            Chat
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={group === "profile"}
            className={cn(
              topTabClass,
              group === "profile"
                ? "bg-background text-foreground shadow-sm dark:bg-input/30 dark:text-foreground"
                : "text-foreground/60 hover:text-foreground dark:text-muted-foreground dark:hover:text-foreground"
            )}
            onClick={() => onTabChange(agentTab)}
          >
            Profile
          </button>
        </div>
      </div>
      {group === "profile" && (
        <>
          <div className="flex items-center px-2 pb-1">
            <AgentSearch appearance="inline" />
          </div>
          <Tabs
            value={tab}
            onValueChange={(value) => onTabChange(value as PanelTab)}
            className="min-w-0"
          >
            <TabsList
              variant="line"
              className="h-auto w-full min-w-0 flex-nowrap justify-start overflow-x-auto px-1 pb-1.5"
            >
              <TabsTrigger value="projects" className={subtabClass}>
                Automations
              </TabsTrigger>
              <TabsTrigger value="calendar" className={subtabClass}>
                Calendar
              </TabsTrigger>
              <TabsTrigger value="knowledge" className={subtabClass}>
                Knowledge
              </TabsTrigger>
              <TabsTrigger value="bank" className={subtabClass}>
                Bank
              </TabsTrigger>
              <TabsTrigger value="vault" className={subtabClass}>
                Agent Vault
              </TabsTrigger>
              <TabsTrigger value="benchmarks" className={subtabClass}>
                Benchmarks
              </TabsTrigger>
              <TabsTrigger value="notifications" className={subtabClass}>
                Notifications
              </TabsTrigger>
              <TabsTrigger value="support" className={subtabClass}>
                Support
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </>
      )}
    </div>
  );
}

export function IntelligencePanel({
  chromeLocks,
  layout = "floating",
}: {
  chromeLocks?: {
    lockClose?: boolean;
    lockResize?: boolean;
    lockCreate?: boolean;
    onLockedClose?: () => void;
    onLockedResize?: () => void;
    onLockedCreate?: () => void;
    onActiveChatId?: (id: string | null) => void;
  };
  /** `shell` = chat-first AppShell (fill parent, no floating chrome). */
  layout?: "floating" | "shell";
} = {}) {
  const isShell = layout === "shell";
  const {
    panelOpen,
    setPanelOpen,
    openPanel,
    autoSendPrompt,
    setAutoSendPrompt,
    pendingComposerImages,
    setPendingComposerImages,
    pendingChatId,
    setPendingChatId,
    buildPlatformContext,
    composerWidth,
    setComposerWidth,
    panelHeight,
    setPanelHeight,
    panelX,
    panelY,
    setPanelPos,
    panelTab,
    setPanelTab,
    activeAgentId,
    setActiveAgentId,
    panelMaximized,
    setPanelMaximized,
    panelMinimized,
    setPanelMinimized,
    informationPanelOpen,
    chatTarget,
    setChatTarget,
    dmConversations,
    refreshDmConversations,
    onDmIncomingMessage,
    artifactMentions,
    clearArtifactMentions,
    requestNewChat,
    clearNewChatRequest,
    toolAutonomy,
    chatMode,
    seedText,
    setSeedText,
    phoneCanGoBack,
    phoneGoBack,
  } = useIntelligence();
  const lockClose = chromeLocks?.lockClose ?? false;
  const lockResize = chromeLocks?.lockResize ?? false;
  const lockCreate = chromeLocks?.lockCreate ?? false;
  const onLockedClose = chromeLocks?.onLockedClose;
  const onLockedResize = chromeLocks?.onLockedResize;
  const onLockedCreate = chromeLocks?.onLockedCreate;
  const { user, authenticated, activeTenantId } = useTenant();
  const isVisitor = isVisitorUser(user);
  /** Discord directory for signed-in users and temporary visitors. */
  const showChatDirectory = Boolean(user);
  const [installChannels, setInstallChannels] = useState<PublicChannelRow[]>(
    []
  );
  const [cloudChannels, setCloudChannels] = useState<PublicChannelRow[]>([]);
  const [cloudLobbyOnline, setCloudLobbyOnline] = useState(true);
  const [publicEntitlement, setPublicEntitlement] =
    useState<PublicChatEntitlement | null>(null);
  const { status } = useAiStatus({ enabled: panelOpen || isShell });
  const [activeModel, setActiveModel] = useState<CatalogModel | null>(null);
  const [modelCatalog, setModelCatalog] = useState<CatalogModel[]>([]);
  const isMobile = useIsMobile();
  const isPhone = useIsPhone();
  useEffect(() => {
    const onGreeting = (ev: Event) => {
      const detail = (ev as CustomEvent<{ ready?: boolean }>).detail;
      if (detail?.ready) {
        window.dispatchEvent(new CustomEvent("godmode:model-selected"));
      }
    };
    window.addEventListener("godmode:trial-greeting", onGreeting);
    return () => window.removeEventListener("godmode:trial-greeting", onGreeting);
  }, []);
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === "light";
  const isDmMode = chatTarget.kind === "conversation";
  const homeLabel = useMemo(() => homeLabelFromUser(user), [user]);
  const homeAgentId = !isVisitor && user?.id ? `user-${user.id}` : null;

  // Visitors never own a persona or specialized agent. Their turns stay on
  // Intelligence even if the UI was restored from an earlier signed-in state.
  useEffect(() => {
    if (!isVisitor) return;
    if (activeAgentId !== VISITOR_AGENT_ID) {
      setActiveAgentId(VISITOR_AGENT_ID);
    }
    if (chatTarget.kind !== "agent" || chatTarget.agentId !== VISITOR_AGENT_ID) {
      setChatTarget({ kind: "agent", agentId: VISITOR_AGENT_ID });
    }
    if (panelTab !== "chat") setPanelTab("chat");
  }, [
    activeAgentId,
    chatTarget,
    isVisitor,
    panelTab,
    setActiveAgentId,
    setChatTarget,
    setPanelTab,
  ]);

  /** Specialized agents only (not Intelligence, persona, or channel-*). */
  const [otherAgents, setOtherAgents] = useState<
    Array<{ agentId: string; label: string }>
  >([]);
  // Possess public channel agents when Chat is on that public conversation.
  useEffect(() => {
    if (isVisitor || chatTarget.kind !== "conversation") return;
    const channel = [...installChannels, ...cloudChannels].find(
      (c) => c.id === chatTarget.conversationId
    );
    if (!channel?.agentId) return;
    if (activeAgentId === channel.agentId) return;
    setActiveAgentId(channel.agentId, { retainChatTarget: true });
  }, [
    activeAgentId,
    chatTarget,
    cloudChannels,
    installChannels,
    isVisitor,
    setActiveAgentId,
  ]);

  // When Chat is on a channel-agent DM, possess that agent for secondary tabs.
  useEffect(() => {
    if (isVisitor || chatTarget.kind !== "conversation") return;
    const conv = dmConversations.find((c) => c.id === chatTarget.conversationId);
    if (!conv || conv.kind === "public") return;
    const agentMember = conv.members.find(
      (m) => m.memberKind === "agent" && m.agentId && isChannelAgentId(m.agentId)
    );
    if (!agentMember?.agentId) return;
    if (activeAgentId === agentMember.agentId) return;
    setActiveAgentId(agentMember.agentId, { retainChatTarget: true });
  }, [
    activeAgentId,
    chatTarget,
    dmConversations,
    isVisitor,
    setActiveAgentId,
  ]);
  const allowedTabs: PanelTab[] = [
    "chat",
    "support",
    "notifications",
    "calendar",
    "projects",
    "knowledge",
    "bank",
    "vault",
    "benchmarks",
  ];
  const effectiveTab: PanelTab = isVisitor
    ? "chat"
    : allowedTabs.includes(panelTab)
      ? panelTab
      : "chat";
  const userTooling = sharesUserTooling(activeAgentId);
  useAgentMentionSources(
    activeAgentId,
    !isDmMode && (panelOpen || isShell) && effectiveTab === "chat"
  );
  const activeConversationId =
    chatTarget.kind === "conversation" ? chatTarget.conversationId : null;
  const activePublicConversation =
    isDmMode && activeConversationId
      ? [...installChannels, ...cloudChannels].find(
          (c) => c.id === activeConversationId
        ) ??
        (dmConversations.find(
          (c) => c.id === activeConversationId && c.kind === "public"
        )
          ? (() => {
              const slug =
                dmConversations.find((c) => c.id === activeConversationId)
                  ?.slug ?? "channel";
              return {
                id: activeConversationId,
                slug,
                title:
                  dmConversations.find((c) => c.id === activeConversationId)
                    ?.title ?? "#channel",
                plane: "install" as const,
                kind: "public" as const,
                agentId: `channel-${slug}`,
                lastMessageAt: null,
                lastMessagePreview: null,
                displayTitle:
                  dmConversations.find((c) => c.id === activeConversationId)
                    ?.displayTitle ?? "#channel",
                unreadCount: 0,
              } satisfies PublicChannelRow;
            })()
          : undefined)
      : null;
  // Cloud lobby needs a seat/Seller/paid Inference. This-install `#local`
  // unlocks for any signed-in non-temporary account (installLocalOk).
  const publicChatLocked =
    Boolean(activePublicConversation) &&
    (isVisitor ||
      (activePublicConversation?.plane === "cloud"
        ? publicEntitlement?.ok !== true
        : publicEntitlement?.installLocalOk !== true));
  const channelAgentWriteLocked = useMemo(() => {
    if (!activeAgentId.startsWith("channel-")) return false;
    const row = [...installChannels, ...cloudChannels].find(
      (c) => c.agentId === activeAgentId
    );
    return row?.viewerRole !== "admin";
  }, [activeAgentId, cloudChannels, installChannels]);

  // Directory is visible in shell on every tab (Chat + Profile). Fetch lobbies
  // and specialized agents whenever the shell/panel is open, not only on Chat.
  useEffect(() => {
    if (!user) return;
    if (!isShell && (!panelOpen || effectiveTab !== "chat")) return;
    let cancelled = false;
    void fetchDmDirectory()
      .then((res) => {
        if (cancelled) return;
        setInstallChannels(res.installChannels);
        setCloudChannels(res.cloudChannels);
        setCloudLobbyOnline(res.cloudLobbyOnline);
        setPublicEntitlement(res.entitlement);
        if (!isVisitor) void refreshDmConversations();
      })
      .catch(() => {
        if (cancelled) return;
        setInstallChannels([]);
        setCloudChannels([]);
        setCloudLobbyOnline(false);
      });
    if (isVisitor) {
      setOtherAgents([]);
    } else {
      void fetchAiAgents()
        .then((res) => {
          if (cancelled) return;
          const rows = res.agents
            .filter((a) => a.enabled && !a.isTemplate)
            .filter((a) => a.id !== "intelligence")
            .filter((a) => !isPersonaAgent(a.id))
            .filter((a) => !isChannelAgentId(a.id))
            .map((a) => ({
              agentId: a.id,
              label: a.name?.trim() || a.id,
            }));
          setOtherAgents(rows);
        })
        .catch(() => {
          if (!cancelled) setOtherAgents([]);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [
    user,
    activeTenantId,
    isVisitor,
    panelOpen,
    isShell,
    effectiveTab,
    refreshDmConversations,
  ]);

  const activeConversation =
    activeConversationId
      ? dmConversations.find((c) => c.id === activeConversationId) ?? null
      : null;
  const dmMemberSummary =
    activeConversation?.members
      .map((m) => m.user?.displayName ?? m.agent?.name)
      .filter(Boolean)
      .join(", ") ?? "";
  const dmTitle = activeConversation?.displayTitle ?? "Conversation";

  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [contentDensity, setContentDensity] = useState(() =>
    getWindowDensity("chat")
  );
  useEffect(() => {
    const onChange = (ev: Event) => {
      const detail = (ev as CustomEvent<{ windowId?: string; density?: number }>)
        .detail;
      if (detail?.windowId !== "chat") return;
      if (typeof detail.density === "number") {
        setContentDensity(detail.density);
        return;
      }
      setContentDensity(getWindowDensity("chat"));
    };
    window.addEventListener(WINDOW_DENSITY_EVENT, onChange);
    return () => window.removeEventListener(WINDOW_DENSITY_EVENT, onChange);
  }, []);
  const [emptyOnboardingStep, setEmptyOnboardingStep] = useState<
    "entry" | "login"
  >("entry");
  const [tourLines, setTourLines] = useState<Array<{ label: string; say: string }>>([]);
  const [holdTourReply, setHoldTourReply] = useState(false);
  const [guideChoice, setGuideChoice] = useState<GuideChoiceCard | null>(null);
  const [secureCapture, setSecureCapture] = useState<SecureCaptureCard | null>(
    null
  );
  const allowanceOutNudgedRef = useRef(false);
  const tourReplyId = useMemo(() => {
    if (tourLines.length === 0) return null;
    for (let i = messages.length - 1; i >= 0; i--) {
      const row = messages[i];
      if (row.role === "assistant") return row.id;
    }
    return null;
  }, [messages, tourLines.length]);
  const [chats, setChats] = useState<AiChat[]>([]);
  const shellChrome = useOptionalChatShellChrome();
  const selectedResourceId =
    shellChrome?.drawer?.kind === "public-resource"
      ? shellChrome.drawer.resourceId
      : null;
  const collaborationCanvas = useOptionalCollaborationCanvas();
  const [localDirectoryOpen, setLocalDirectoryOpen] = useState(false);
  const directoryOpen = shellChrome?.directoryOpen ?? localDirectoryOpen;
  const setDirectoryOpen =
    shellChrome?.setDirectoryOpen ?? setLocalDirectoryOpen;
  /** Directory sheet is mobile-only. Desktop docks the rail when open. */
  const directoryAsSheet = isMobile;
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  /** When true, skip auto-resume until the user sends or picks History. */
  const forceNewChatRef = useRef(false);
  const resumeInFlightRef = useRef<string | null>(null);
  const kanbanTodoCards = useKanbanTodosForChat(
    activeAgentId,
    activeChatId,
    !isDmMode && effectiveTab === "chat"
  );
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  // "Engine vs Work" UI state: whether the active agent is shared TO the user
  // (so chats save to THEIR workspace), the opt-in to contribute new memories
  // back to the agent owner, and whether this conversation is a shared session.
  const [agentShared, setAgentShared] = useState(false);
  const [agentName, setAgentName] = useState<string>(AI_NAME);
  const [contributeMemory, setContributeMemory] = useState(false);
  const [sharedSession, setSharedSession] = useState(false);
  const [sharingSession, setSharingSession] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [queuePending, setQueuePending] = useState(0);
  const pendingConfirmRef = useRef<PartsBuilder | null>(null);
  const pendingAssistantIdRef = useRef<string | null>(null);
  const abortRef = useRef<(() => void) | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  // Refs let the singleton WS handler read live values without reconnecting.
  const activeChatIdRef = useRef<string | null>(null);
  const busyRef = useRef(false);
  const asideRef = useRef<HTMLElement>(null);
  const [bounds, setBounds] = useState<PanelBounds>(() => getPanelBounds());
  const isMaximized = panelMaximized;

  // Live context-usage meter: estimate tokens from the whole conversation
  // (including streamed parts) against the model's context window. Falls back to
  // a sensible window when no local model reports one (e.g. Cursor backend).
  const contextPct = useMemo(() => {
    const ctx = status?.ctxSize && status.ctxSize > 0 ? status.ctxSize : 128_000;
    const text = messages
      .map((m) =>
        m.role === "assistant" && m.parts?.length
          ? partsToPlainText(m.parts)
          : m.text
      )
      .join("\n");
    const tokens = estimateTokens(text);
    if (tokens <= 0) return 0;
    return Math.min(100, Math.max(1, Math.round((tokens / ctx) * 100)));
  }, [messages, status?.ctxSize]);

  useEffect(() => {
    const t = setInterval(() => {
      fetchAiQueue()
        .then((r) => setQueuePending(r.jobs.filter((j) => j.status === "pending" || j.status === "running").length))
        .catch(() => undefined);
    }, 8000);
    return () => clearInterval(t);
  }, []);

  // viewport changes. Latest tile rect lives on the ref so a resize
  // does not pull a swapped chat window back to its mount position.
  const chatLayoutRef = useRef({ x: 0, y: 0, width: 0, height: 0 });
  const defaultChatAnchor = (
    nextBounds: PanelBounds,
    width: number,
    height: number,
    paired: boolean
  ) =>
    paired
      ? focusWindowAnchors(nextBounds, width, height).left
      : soloWindowAnchor(nextBounds, width, height);

  useEffect(() => {
    const recompute = () => {
      const nextBounds = getPanelBounds();
      setBounds(nextBounds);
      // Phone uses full-bleed sheet styles; skip floating geometry so a narrow
      // viewport cannot shrink persisted desktop Social size.
      if (isPhoneViewport()) return;
      const layout = chatLayoutRef.current;
      const width = clampComposerWidth(
        layout.width || composerWidth,
        nextBounds.width
      );
      const height = clampPanelHeight(
        layout.height || panelHeight,
        nextBounds.height
      );
      setComposerWidth(width);
      setPanelHeight(height);
      const fallback = defaultChatAnchor(
        nextBounds,
        width,
        height,
        informationPanelOpen
      );
      const pos = clampPanelPos(
        layout.width ? layout.x : (panelX ?? fallback.x),
        layout.height ? layout.y : (panelY ?? fallback.y),
        width,
        height,
        nextBounds
      );
      setPanelPos(pos.x, pos.y);
    };
    recompute();
    window.addEventListener("resize", recompute);
    // `<main>` width also changes when a right sidebar mounts/unmounts on route
    // changes (no window resize fires), which would leave bounds stale and let
    // a maximized panel spill under the sidebar. Observe the element directly.
    const main = document.querySelector("main");
    const observer = main ? new ResizeObserver(() => recompute()) : null;
    if (main && observer) observer.observe(main);
    return () => {
      window.removeEventListener("resize", recompute);
      observer?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onReset = () => {
      if (isMaximized) return;
      const activeBounds = getPanelBounds();
      setBounds(activeBounds);
      const width = clampComposerWidth(composerWidth, activeBounds.width);
      const height = clampPanelHeight(panelHeight, activeBounds.height);
      setComposerWidth(width);
      setPanelHeight(height);
      const anchor = defaultChatAnchor(
        activeBounds,
        width,
        height,
        informationPanelOpen
      );
      setPanelPos(anchor.x, anchor.y);
      if (!panelOpen) setPanelOpen(true);
    };
    window.addEventListener("godmode:reset-window-anchors", onReset);
    return () =>
      window.removeEventListener("godmode:reset-window-anchors", onReset);
  }, [
    isMaximized,
    composerWidth,
    panelHeight,
    panelOpen,
    informationPanelOpen,
    setComposerWidth,
    setPanelHeight,
    setPanelPos,
    setPanelOpen,
  ]);

  const [anchorPickMode, setAnchorPickMode] = useState(false);
  useEffect(() => {
    const onPick = (ev: Event) => {
      setAnchorPickMode(
        Boolean((ev as CustomEvent<{ active?: boolean }>).detail?.active)
      );
    };
    window.addEventListener("godmode:anchor-pick-mode", onPick);
    return () => window.removeEventListener("godmode:anchor-pick-mode", onPick);
  }, []);

  const handleDrag = (e: ReactPointerEvent<HTMLElement>) => {
    const target = e.target;
    if (target instanceof Element && target.closest("button,[role='button']")) {
      return;
    }

    if (anchorPickMode) {
      e.preventDefault();
      e.stopPropagation();
      anchorWindowAndMirror("chat");
      window.dispatchEvent(
        new CustomEvent("godmode:anchor-pick-mode", {
          detail: { active: false },
        })
      );
      return;
    }

    setActiveFloatingWindow("chat");
    e.preventDefault();
    const activeBounds = getPanelBounds();
    setBounds(activeBounds);
    const startX = e.clientX;
    const startY = e.clientY;
    const fallback = defaultChatAnchor(
      activeBounds,
      composerWidth,
      panelHeight,
      informationPanelOpen
    );
    const startPanelX = panelX ?? fallback.x;
    const startPanelY = panelY ?? fallback.y;
    let lastX = startPanelX;
    let lastY = startPanelY;
    const onMove = (ev: PointerEvent) => {
      const pos = clampPanelPos(
        startPanelX + ev.clientX - startX,
        startPanelY + ev.clientY - startY,
        composerWidth,
        panelHeight,
        activeBounds
      );
      lastX = pos.x;
      lastY = pos.y;
      setPanelPos(pos.x, pos.y);
      setTileSwapHighlight(floatingTitleWindowIdAt(ev.clientX, ev.clientY, "chat"));
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      const swapTarget = floatingTitleWindowIdAt(ev.clientX, ev.clientY, "chat");
      setTileSwapHighlight(null);
      if (swapTarget && swapFocusWindowSlots("chat", swapTarget)) return;
      const focusSnapped = snapToFocusAnchor(
        lastX,
        lastY,
        composerWidth,
        panelHeight,
        activeBounds
      );
      if (focusSnapped) {
        setPanelPos(focusSnapped.x, focusSnapped.y);
      } else {
        const gridSnapped = snapRectToGrid(
          {
            x: lastX,
            y: lastY,
            width: composerWidth,
            height: panelHeight,
          },
          activeBounds
        );
        setPanelPos(gridSnapped.x, gridSnapped.y);
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    document.body.style.cursor = "move";
    document.body.style.userSelect = "none";
  };

  const handleWidthResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const activeBounds = getPanelBounds();
    setBounds(activeBounds);
    const startX = e.clientX;
    const startWidth = composerWidth;
    const currentX =
      panelX ??
      defaultChatAnchor(
        activeBounds,
        composerWidth,
        panelHeight,
        informationPanelOpen
      ).x;
    const onMove = (ev: PointerEvent) => {
      const available = activeBounds.x + activeBounds.width - currentX;
      setComposerWidth(
        clampComposerWidth(startWidth + (ev.clientX - startX), available)
      );
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    document.body.style.cursor = "ew-resize";
    document.body.style.userSelect = "none";
  };

  const handleHeightResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const activeBounds = getPanelBounds();
    setBounds(activeBounds);
    const startY = e.clientY;
    const startHeight = panelHeight;
    const currentY =
      panelY ?? activeBounds.y + activeBounds.height - panelHeight - 12;
    const onMove = (ev: PointerEvent) => {
      const available = activeBounds.y + activeBounds.height - currentY;
      setPanelHeight(
        clampPanelHeight(startHeight + (ev.clientY - startY), available)
      );
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    document.body.style.cursor = "ns-resize";
    document.body.style.userSelect = "none";
  };

  const handleCornerResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const activeBounds = getPanelBounds();
    setBounds(activeBounds);
    const startX = e.clientX;
    const startY = e.clientY;
    const startWidth = composerWidth;
    const startHeight = panelHeight;
    const currentX =
      panelX ??
      defaultChatAnchor(
        activeBounds,
        composerWidth,
        panelHeight,
        informationPanelOpen
      ).x;
    const currentY =
      panelY ?? activeBounds.y + activeBounds.height - panelHeight - 12;
    const onMove = (ev: PointerEvent) => {
      setComposerWidth(
        clampComposerWidth(
          startWidth + ev.clientX - startX,
          activeBounds.x + activeBounds.width - currentX
        )
      );
      setPanelHeight(
        clampPanelHeight(
          startHeight + ev.clientY - startY,
          activeBounds.y + activeBounds.height - currentY
        )
      );
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    document.body.style.cursor = "nwse-resize";
    document.body.style.userSelect = "none";
  };

  const refreshChats = useCallback(() => {
    if (isVisitor) {
      setChats([]);
      return;
    }
    fetchAiChats()
      .then(setChats)
      .catch(() => setChats([]));
  }, [isVisitor]);

  useEffect(() => {
    refreshChats();
  }, [refreshChats]);

  // Resolve whether the active agent is shared TO this user. When owned,
  // engine === work, so the ownership UI stays hidden and behavior is unchanged.
  useEffect(() => {
    let cancelled = false;
    if (!activeAgentId) {
      setAgentShared(false);
      setAgentName(AI_NAME);
      return;
    }
    fetchAiAgent(activeAgentId)
      .then((a) => {
        if (cancelled) return;
        setAgentShared(Boolean(a.shared));
        // Persona chat shows the user's first name, not "Digital You".
        setAgentName(
          isPersonaAgent(a.id)
            ? homeLabel
            : displayNameForAgent(a.id, a.name)
        );
      })
      .catch(() => {
        if (!cancelled) {
          setAgentShared(false);
          setAgentName(
            isPersonaAgent(activeAgentId)
              ? homeLabel
              : fallbackAgentLabel(activeAgentId)
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeAgentId, homeLabel]);

  // Resolve whether the open chat is already a collaborative shared session.
  useEffect(() => {
    let cancelled = false;
    if (!activeChatId) {
      setSharedSession(false);
      return;
    }
    fetchChatSession(activeChatId)
      .then((r) => {
        if (!cancelled) setSharedSession(r.shared);
      })
      .catch(() => {
        if (!cancelled) setSharedSession(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeChatId]);

  const handleShareSession = useCallback(async () => {
    if (!activeChatId) {
      toast.error("Send a message first, then share the conversation.");
      return;
    }
    setSharingSession(true);
    try {
      await startSharedChatSession(activeChatId, activeAgentId);
      setSharedSession(true);
      toast.success("Conversation shared. Collaborators can now join live.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to share conversation");
    } finally {
      setSharingSession(false);
    }
  }, [activeChatId, activeAgentId]);

  // Seed text from launchers / Edit into the composer.
  useEffect(() => {
    if (!seedText) return;
    setInput(seedText);
    setSeedText("");
  }, [seedText, setSeedText]);

  const loadChat = useCallback(
    async (chatId: string, opts?: { agentId?: string }): Promise<boolean> => {
      try {
        const stored = await fetchAiMessages(chatId);
        setMessages(
          stored.map((m) => {
            const answer =
              m.role === "user"
                ? m.content.text ?? ""
                : m.content.answer ?? m.content.content ?? "";
            const storedParts = Array.isArray(m.content.parts)
              ? (m.content.parts as MsgPart[])
              : undefined;
            // Reconstruct parts from legacy thinking+answer when none persisted.
            const parts: MsgPart[] | undefined =
              m.role === "assistant"
                ? storedParts && storedParts.length
                  ? storedParts
                  : [
                      ...(m.content.thinking
                        ? [
                            {
                              kind: "thinking" as const,
                              text: m.content.thinking,
                              startedAt: 0,
                              endedAt: 0,
                            },
                          ]
                        : []),
                      ...(answer
                        ? [{ kind: "text" as const, text: answer }]
                        : []),
                    ]
                : undefined;
            return {
              id: m.id,
              role: m.role,
              text: answer,
              images: m.content.images,
              thinking: m.content.thinking ?? null,
              parts,
            };
          })
        );
        setActiveChatId(chatId);
        forceNewChatRef.current = false;
        const agentForHint = opts?.agentId ?? activeAgentId;
        if (agentForHint) writeLastAgentChatHint(agentForHint, chatId);
        return true;
      } catch {
        setErrorMsg("Failed to load chat");
        setErrorCode(null);
        return false;
      }
    },
    [activeAgentId]
  );

  const resumeLatestAgentChat = useCallback(
    async (agentId: string) => {
      if (!agentId || isDmMode || isVisitor) return;
      if (forceNewChatRef.current) return;
      if (resumeInFlightRef.current === agentId) return;
      resumeInFlightRef.current = agentId;
      try {
        const hint = readLastAgentChatHint(agentId);
        if (hint) {
          const ok = await loadChat(hint, { agentId });
          if (ok) return;
          writeLastAgentChatHint(agentId, null);
        }
        const list = await fetchAiChats({ agentId });
        const latest = list[0];
        if (latest?.id) {
          await loadChat(latest.id, { agentId });
        }
      } catch {
        // leave empty starter; user can still send
      } finally {
        if (resumeInFlightRef.current === agentId) {
          resumeInFlightRef.current = null;
        }
      }
    },
    [isDmMode, isVisitor, loadChat]
  );

  const onDirectorySelectAgent = useCallback(
    (id: string) => {
      if (isVisitor && id !== VISITOR_AGENT_ID) return;
      if (isChannelAgentId(id)) {
        void ensureAgentDm(id)
          .then((res) => {
            setChatTarget({
              kind: "conversation",
              conversationId: res.conversation.id,
            });
            setActiveAgentId(id, { retainChatTarget: true });
            setPanelTab("chat");
            void refreshDmConversations();
            if (directoryAsSheet) setDirectoryOpen(false);
          })
          .catch((err) => {
            toast.error(
              err instanceof Error
                ? err.message
                : "Could not open channel agent DM"
            );
          });
        return;
      }
      // Persona / Intelligence: chat with that agent. Calendar / Tasks /
      // Knowledge stay on Profile tabs for the active agent (same plane).
      // Close Apps drawer so a second Calendar does not stack over Profile.
      setChatTarget({ kind: "agent", agentId: id });
      setActiveAgentId(id);
      setPanelTab("chat");
      shellChrome?.closeDrawer();
      if (directoryAsSheet) setDirectoryOpen(false);
    },
    [
      directoryAsSheet,
      isVisitor,
      refreshDmConversations,
      setActiveAgentId,
      setChatTarget,
      setDirectoryOpen,
      setPanelTab,
      shellChrome,
    ]
  );

  const onDirectorySelectConversation = useCallback(
    (id: string) => {
      if (isVisitor) return;
      setChatTarget({ kind: "conversation", conversationId: id });
      if (directoryAsSheet) setDirectoryOpen(false);
    },
    [directoryAsSheet, isVisitor, setChatTarget, setDirectoryOpen]
  );

  const onDirectorySelectCloudChannel = useCallback(
    (slug: string) => {
      if (isVisitor) return;
      const cloudRow = cloudChannels.find((c) => c.slug === slug);
      if (!cloudRow) return;
      setChatTarget({
        kind: "conversation",
        conversationId: cloudRow.id,
      });
      if (directoryAsSheet) setDirectoryOpen(false);
    },
    [cloudChannels, directoryAsSheet, isVisitor, setChatTarget, setDirectoryOpen]
  );

  const onOpenPublicResource = useCallback(
    (resourceId: string) => {
      shellChrome?.openPublicResourceDrawer(resourceId);
    },
    [shellChrome]
  );

  const recoverAfterBridgeDrop = useCallback(
    async (chatId: string) => {
      const deadline = Date.now() + 120_000;
      let delayMs = 0;
      while (Date.now() < deadline) {
        if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
        delayMs = Math.min(Math.max(delayMs, 400) * 2, 8000);
        if (activeChatIdRef.current !== chatId) return;
        try {
          const [stored, chat] = await Promise.all([
            fetchAiMessages(chatId),
            fetchAiChat(chatId),
          ]);
          const status = chat.turn_state?.status;
          const hasAssistant = stored.some((m) => m.role === "assistant");
          if (status === "resuming" || status === "running") {
            setBusy(true);
            busyRef.current = true;
            setErrorMsg(null);
            setErrorCode(null);
            setMessages((prev) =>
              prev.map((m) =>
                m.role === "assistant" &&
                (m.streaming || m.text?.startsWith("⚠️"))
                  ? {
                      ...m,
                      streaming: true,
                      statusText: "Bridge restarted. Continuing this turn.",
                      text: m.text?.startsWith("⚠️") ? "" : m.text,
                    }
                  : m
              )
            );
            continue;
          }
          if (hasAssistant) {
            await loadChat(chatId);
            setErrorMsg(null);
            setErrorCode(null);
            setBusy(false);
            busyRef.current = false;
            return;
          }
          if (status === "interrupted_failed") {
            await loadChat(chatId);
            setErrorMsg(
              "This turn did not recover after a Bridge restart. Send again if needed."
            );
            setErrorCode(null);
            setBusy(false);
            busyRef.current = false;
            return;
          }
          // Idle with no assistant: user Stop or a finished error. Do not poll.
          setBusy(false);
          busyRef.current = false;
          return;
        } catch {
          /* Bridge is still coming up. Keep polling until the deadline. */
        }
      }
      if (activeChatIdRef.current === chatId) {
        setBusy(false);
        busyRef.current = false;
      }
    },
    [loadChat]
  );

  useEffect(() => {
    if (pendingChatId) {
      void loadChat(pendingChatId);
      setPendingChatId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingChatId]);

  const pinnedAssistantScrollIdRef = useRef<string | null>(null);
  /** After a freeform send, ignore Explore buy-card reinjection from tours/tools. */
  const blockCanonicalPlansRef = useRef(false);
  const [scrollEpoch, setScrollEpoch] = useState(0);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const action = chatScrollAction({
      conversationKind: activeConversation?.kind,
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role,
        streaming: m.streaming,
        text: m.text,
        hasParts: Boolean(m.parts?.length),
      })),
    });
    const apply = () => {
      const port = scrollRef.current;
      if (!port) return;
      if (action.type === "bottom") {
        pinnedAssistantScrollIdRef.current = null;
        port.scrollTo({ top: port.scrollHeight });
        return;
      }
      if (action.type === "message-start") {
        // Pin once per assistant reply so streaming tokens do not fight the reader.
        if (pinnedAssistantScrollIdRef.current === action.messageId) return;
        const node = port.querySelector<HTMLElement>(
          `[data-chat-msg="${CSS.escape(action.messageId)}"]`
        );
        if (!node) return;
        pinnedAssistantScrollIdRef.current = action.messageId;
        const top =
          node.getBoundingClientRect().top -
          port.getBoundingClientRect().top +
          port.scrollTop;
        port.scrollTo({ top: Math.max(0, top) });
      }
    };
    // Tour restore / phone sheet layout can lag one frame behind React commit.
    apply();
    const id = window.requestAnimationFrame(apply);
    return () => window.cancelAnimationFrame(id);
  }, [
    messages,
    tourLines,
    holdTourReply,
    guideChoice,
    activeConversation?.kind,
    scrollEpoch,
  ]);

  useEffect(() => {
    const onLine = (ev: Event) => {
      const detail = (ev as CustomEvent<{ label?: string; say?: string }>).detail;
      const say = detail?.say?.trim();
      if (!say) return;
      setHoldTourReply(true);
      // Phone narration lives on GraphTourCaption while Social is dismissed.
      // Do not also dump tour lines into the chat transcript.
      if (isPhoneViewport()) return;
      setTourLines((prev) => [
        ...prev,
        { label: detail.label?.trim() || "Graph", say },
      ]);
    };
    const onReset = () => {
      // Tour chrome only. Keep guideChoice buy cards (send/newChat cancel tours).
      setTourLines([]);
      setHoldTourReply(false);
    };
    const onDone = () => {
      // Allow the scroll effect to re-pin to the live assistant reply after
      // phone Social is restored from the Graph tour.
      pinnedAssistantScrollIdRef.current = null;
      setHoldTourReply(false);
      setTourLines([]);
      setScrollEpoch((n) => n + 1);
      // Mid-chat Graph tours must not re-open Explore Plans under the reply.
    };
    const onChoice = (ev: Event) => {
      const detail = (ev as CustomEvent<GuideChoiceCard>).detail;
      if (!detail?.options?.length) return;
      if (blockCanonicalPlansRef.current && isCanonicalGuideChoice(detail)) {
        return;
      }
      setGuideChoice({
        question: detail.question,
        why: detail.why,
        options: detail.options,
      });
    };
    const onSecureCapture = (ev: Event) => {
      const detail = (ev as CustomEvent<SecureCaptureCard>).detail;
      if (!detail?.reason?.trim()) return;
      setSecureCapture({
        reason: detail.reason,
        blockerKind: detail.blockerKind ?? "other",
        surface: detail.surface,
        sessionId: detail.sessionId,
        fields: Array.isArray(detail.fields) ? detail.fields : [],
        choices: Array.isArray(detail.choices) ? detail.choices : [],
      });
    };
    const onCloudDone = () => setHoldTourReply(false);
    const onOfferDone = () => setHoldTourReply(false);
    window.addEventListener(GRAPH_TOUR_LINE_EVENT, onLine);
    window.addEventListener(GRAPH_TOUR_RESET_EVENT, onReset);
    window.addEventListener(GRAPH_TOUR_DONE_EVENT, onDone);
    window.addEventListener(CLOUD_GUIDE_DONE_EVENT, onCloudDone);
    window.addEventListener(INFERENCE_OFFER_DONE_EVENT, onOfferDone);
    window.addEventListener(GUIDE_CHOICE_EVENT, onChoice);
    window.addEventListener(SECURE_CAPTURE_EVENT, onSecureCapture);
    return () => {
      window.removeEventListener(GRAPH_TOUR_LINE_EVENT, onLine);
      window.removeEventListener(GRAPH_TOUR_RESET_EVENT, onReset);
      window.removeEventListener(GRAPH_TOUR_DONE_EVENT, onDone);
      window.removeEventListener(CLOUD_GUIDE_DONE_EVENT, onCloudDone);
      window.removeEventListener(INFERENCE_OFFER_DONE_EVENT, onOfferDone);
      window.removeEventListener(GUIDE_CHOICE_EVENT, onChoice);
      window.removeEventListener(SECURE_CAPTURE_EVENT, onSecureCapture);
      // Do not cancelGraphTour() here: on phone the tour dismisses Social so
      // the Graph stays visible, which unmounts this panel mid-tour.
    };
  }, []);

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  // Multi-device live updates: subscribe to the active agent's room (server also
  // broadcasts to the tenant room every connection auto-joins) and refresh when
  // a chat_message arrives that this device did not just stream itself.
  useEffect(() => {
    if (!activeAgentId) return;
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    let sock: WebSocket | null = null;
    let closed = false;
    const tenantId = getActiveTenantId();
    const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : "";
    try {
      sock = new WebSocket(`${proto}//${window.location.host}/ws${qs}`);
    } catch {
      return;
    }
    sock.onopen = () => {
      sock?.send(
        JSON.stringify({ type: "join_resource", kind: "agent", resourceId: activeAgentId })
      );
    };
    sock.onmessage = (ev) => {
      let msg: { type?: string; data?: { chatId?: string } };
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg.type === "chat_message") {
        refreshChats();
        const chatId = msg.data?.chatId;
        // Reload only when another device/participant produced the message
        // (this device skips its own in-flight stream to avoid clobbering it).
        if (chatId && chatId === activeChatIdRef.current && !busyRef.current) {
          void loadChat(chatId);
        }
      } else if (msg.type === "chat_session_shared") {
        if (msg.data?.chatId && msg.data.chatId === activeChatIdRef.current) {
          setSharedSession(true);
        }
      }
    };
    return () => {
      closed = true;
      try {
        if (sock && sock.readyState <= 1) sock.close();
      } catch {
        /* ignore */
      }
      void closed;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAgentId]);

  const dmToUi = useCallback(
    (m: DmMessage): UiMessage => {
      const senderKind = m.senderKind ?? (m.senderAgentId ? "agent" : "user");
      const isOwn = senderKind === "user" && m.senderUserId === user?.id;
      const agentName = m.senderAgent?.name ?? "Agent";
      const humanName =
        (m.sender?.username ? `@${m.sender.username}` : null) ||
        m.sender?.displayName ||
        "User";
      const imageHrefs = (m.attachments ?? [])
        .filter((a) => a.kind === "image" && a.href)
        .map((a) => a.href!);
      return {
        id: m.id,
        role: senderKind === "agent" ? "assistant" : isOwn ? "user" : "assistant",
        text: m.bodyText ?? "",
        images: imageHrefs.length ? imageHrefs : undefined,
        dmSenderKind: senderKind,
        dmSenderName: senderKind === "agent" ? agentName : humanName,
        isOwn,
      };
    },
    [user?.id]
  );

  const loadDmConversation = useCallback(
    async (conversationId: string) => {
      try {
        const res = await fetchDmMessages(conversationId, { limit: 100 });
        setMessages(res.messages.map(dmToUi));
        setErrorMsg(null);
        setErrorCode(null);
        const last = res.messages[res.messages.length - 1];
        if (last) {
          await markDmConversationRead(conversationId, last.id);
          void refreshDmConversations();
        }
      } catch {
        setErrorMsg("Failed to load conversation");
        setErrorCode(null);
      }
    },
    [dmToUi, refreshDmConversations]
  );

  const loadCloudLobbyBySlug = useCallback(
    async (slug: string) => {
      try {
        const res = await fetchCloudLobbyMessages(slug, { limit: 100 });
        setMessages(res.messages.map(dmToUi));
      } catch {
        setErrorMsg("Failed to load Cloud lobby");
        setErrorCode(null);
      }
    },
    [dmToUi]
  );

  useEffect(() => {
    if (!activeConversationId) return;
    const cloudRow = cloudChannels.find((c) => c.id === activeConversationId);
    const installRow = installChannels.find((c) => c.id === activeConversationId);
    // Remote Cloud lobby rows are not in this install's Users hub.
    if (cloudRow && !installRow && cloudRow.plane === "cloud") {
      void loadCloudLobbyBySlug(cloudRow.slug);
      return;
    }
    void loadDmConversation(activeConversationId);
  }, [
    activeConversationId,
    cloudChannels,
    installChannels,
    loadCloudLobbyBySlug,
    loadDmConversation,
  ]);

  useEffect(() => {
    if (!activeConversationId) return;
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const tenantId = getActiveTenantId();
    const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : "";
    const sock = new WebSocket(`${proto}//${window.location.host}/ws${qs}`);
    sock.onopen = () => {
      sock.send(
        JSON.stringify({
          type: "join_resource",
          kind: "conversation",
          resourceId: activeConversationId,
        })
      );
    };
    return () => sock.close();
  }, [activeConversationId]);

  useEffect(() => {
    return onDmIncomingMessage((msg, convId) => {
      if (convId !== activeConversationId) return;
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, dmToUi(msg)];
      });
      void markDmConversationRead(convId, msg.id);
      void refreshDmConversations();
    });
  }, [activeConversationId, onDmIncomingMessage, dmToUi, refreshDmConversations]);

  const prevChatTargetRef = useRef(chatTarget);
  useEffect(() => {
    const prev = prevChatTargetRef.current;
    prevChatTargetRef.current = chatTarget;
    if (chatTarget.kind !== "agent") return;
    // Re-targeting the same agent (tour done → reopen Social, openPanel) must
    // keep the in-flight Explore / agent thread. Only wipe on a real switch.
    const sameAgent =
      prev.kind === "agent" && prev.agentId === chatTarget.agentId;
    if (sameAgent) return;
    cancelGraphTour();
    setMessages([]);
    setTourLines([]);
    setHoldTourReply(false);
    setGuideChoice(null);
    setSecureCapture(null);
    setEmptyOnboardingStep("entry");
    setActiveChatId(null);
    allowanceOutNudgedRef.current = false;
    forceNewChatRef.current = false;
    void resumeLatestAgentChat(chatTarget.agentId);
  }, [chatTarget, resumeLatestAgentChat]);

  // Continuous thread: resume latest ChatSession for this agent on first open
  // (activeChatId is not persisted across browsers) (#872).
  useEffect(() => {
    if (chatTarget.kind !== "agent" || isDmMode) return;
    if (activeChatIdRef.current || forceNewChatRef.current) return;
    void resumeLatestAgentChat(chatTarget.agentId);
  }, [chatTarget, isDmMode, resumeLatestAgentChat]);

  const newChat = () => {
    abortRef.current?.();
    cancelGraphTour();
    setMessages([]);
    setTourLines([]);
    setHoldTourReply(false);
    setGuideChoice(null);
    setSecureCapture(null);
    blockCanonicalPlansRef.current = false;
    setEmptyOnboardingStep("entry");
    allowanceOutNudgedRef.current = false;
    forceNewChatRef.current = true;
    if (activeAgentId) writeLastAgentChatHint(activeAgentId, null);
    if (isDmMode) {
      setChatTarget({ kind: "agent", agentId: activeAgentId });
    } else {
      setActiveChatId(null);
    }
    setErrorMsg(null);
    setErrorCode(null);
  };

  useEffect(() => {
    if (!requestNewChat) return;
    newChat();
    clearNewChatRequest();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when discuss-in-chat requests a fresh thread
  }, [requestNewChat, clearNewChatRequest]);

  const handleDeleteChat = async (id: string) => {
    await deleteAiChat(id).catch(() => undefined);
    if (id === activeChatId) newChat();
    refreshChats();
  };

  const copyMessage = (text: string) => {
    void navigator.clipboard.writeText(text).then(() => toast("Copied"));
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (!activeChatId) return;
    await deleteAiChatMessage(activeChatId, messageId).catch(() => undefined);
    setMessages((prev) => prev.filter((m) => m.id !== messageId));
  };

  const handleRegenerate = async (assistantMsgId: string) => {
    if (!activeChatId || busy) return;
    const idx = messages.findIndex((m) => m.id === assistantMsgId);
    if (idx <= 0) return;
    const priorUser = [...messages.slice(0, idx)].reverse().find((m) => m.role === "user");
    if (!priorUser) return;
    const priorUserIdx = messages.findIndex((m) => m.id === priorUser.id);
    const keepThrough =
      priorUserIdx > 0 ? messages[priorUserIdx - 1] : null;
    if (keepThrough) {
      await truncateAiChat(activeChatId, keepThrough.id).catch(() => undefined);
    }
    setMessages(messages.slice(0, priorUserIdx));
    void send({ text: priorUser.text, images: priorUser.images ?? [], mentionIds: [] });
  };

  const nudgeAllowanceOut = useCallback(() => {
    if (allowanceOutNudgedRef.current) return;
    allowanceOutNudgedRef.current = true;
    setMessages((prev) => [
      ...prev,
      {
        id: `a-allowance-out-${Date.now()}`,
        role: "assistant",
        text: INTELLIGENCE_ALLOWANCE_OUT_MESSAGE,
      },
    ]);
    setGuideChoice(canonicalGuideChoice());
  }, []);

  const handleEntryAction = (_actionId: IntelligenceEntryActionId) => {
    if (busy) return;
    setEmptyOnboardingStep("login");
  };

  const handleVisitorSignup = () => {
    setEmptyOnboardingStep("entry");
    setErrorMsg(null);
    setErrorCode(null);
    setMessages((prev) => [
      ...prev,
      {
        id: `a-signup-${Date.now()}`,
        role: "assistant",
        text: INTELLIGENCE_VISITOR_SIGNUP_MESSAGE,
      },
    ]);
    setGuideChoice(canonicalGuideChoice());
  };

  const startCloudGuide = (label: string) => {
    if (busy) return;
    setErrorMsg(null);
    setErrorCode(null);
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: "user", text: label },
    ]);
    playCloudGuide();
  };

  const startInferenceOffer = (label: string, kind: InferenceOfferKind) => {
    if (busy) return;
    setErrorMsg(null);
    setErrorCode(null);
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: "user", text: label },
    ]);
    playInferenceOffer(kind);
  };

  const send = async ({
    text,
    images,
    mentionIds,
    dmAttachments,
    interestId,
    pathId,
  }: ComposerSubmit) => {
    if (busy) return;
    cancelGraphTour();
    // Typing a freeform question leaves Explore buy cards behind so the user
    // bubble is not sandwiched between the intro and Plans.
    setGuideChoice(null);
    setSecureCapture(null);
    blockCanonicalPlansRef.current = true;
    setErrorMsg(null);
    setErrorCode(null);

    if (isVisitor && isDmMode) {
      setChatTarget({ kind: "agent", agentId: VISITOR_AGENT_ID });
      return;
    }
    const turnAgentId = isVisitor ? VISITOR_AGENT_ID : activeAgentId;

    if (isDmMode && activeConversationId) {
      if (publicChatLocked) {
        setErrorMsg(
          publicEntitlement?.reason ??
            "Public chat needs a GodMode Cloud seat, Seller account, or paid GodMode Inference pack."
        );
        return;
      }
      const userMsg: UiMessage = {
        id: `u-${Date.now()}`,
        role: "user",
        text,
        images,
        isOwn: true,
      };
      setMessages((prev) => [...prev, userMsg]);
      setBusy(true);
      try {
        const res = await sendDmMessage(activeConversationId, {
          bodyText: text,
          attachments: dmAttachments,
        });
        setMessages((prev) =>
          prev.map((m) => (m.id === userMsg.id ? dmToUi(res.message) : m))
        );
        void refreshDmConversations();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Send failed");
        setErrorCode(null);
      } finally {
        setBusy(false);
      }
      return;
    }

    const userMsg: UiMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text,
      images,
    };
    const assistantId = `a-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      userMsg,
      {
        id: assistantId,
        role: "assistant",
        text: "",
        parts: [],
        streaming: true,
        statusText: "Working…",
      },
    ]);
    setBusy(true);
    busyRef.current = true;

    const history = messages.map((m) => ({
      role: m.role,
      content: m.text,
      ...(m.role === "assistant" && m.parts?.length
        ? {
            parts: m.parts.map((p) => {
              if (p.kind === "text") return { kind: "text", text: p.text };
              if (p.kind === "thinking") return { kind: "thinking", text: p.text };
              if (p.kind === "tool")
                return {
                  kind: "tool",
                  id: p.id,
                  name: p.name,
                  args: p.args,
                  status: p.status,
                  result: p.result,
                };
              if (p.kind === "todos") return { kind: "todos", items: p.items };
              return { kind: "text", text: "" };
            }),
          }
        : {}),
    }));

    const platformContext = await buildPlatformContext(mentionIds);
    if (artifactMentions.length > 0) {
      const artifactSources = await Promise.all(
        artifactMentions.map(async (a) => {
          try {
            const r = await fetchAiArtifact(a.id, turnAgentId, true);
            return {
              id: `artifact:${a.id}`,
              label: a.name,
              data: {
                id: a.id,
                name: r.name,
                kind: r.kind,
                description: r.description,
                content: r.content,
              },
            };
          } catch {
            return {
              id: `artifact:${a.id}`,
              label: a.name,
              data: { id: a.id, name: a.name, error: "failed to load artifact content" },
            };
          }
        })
      );
      platformContext.mentionedSources = [
        ...(platformContext.mentionedSources ?? []),
        ...artifactSources,
      ];
    }

    // Incremental builder that turns SSE events into interleaved parts.
    const builder = new PartsBuilder();
    const sync = () =>
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, parts: builder.snapshot() } : m
        )
      );

    abortRef.current = streamAiChat(
      {
        chatId: activeChatId ?? undefined,
        message: text,
        history,
        platformContext,
        images,
        agentId: turnAgentId,
        contributeMemory: agentShared ? contributeMemory : undefined,
        chatMode,
        toolAutonomy,
        autoAcceptTools: toolAutonomy === "full",
        interestId,
        pathId,
        clientOs:
          interestId || pathId
            ? detectDesktopOsFromNavigator() ?? undefined
            : undefined,
      },
      {
        onChatId: (chatId) => {
          activeChatIdRef.current = chatId;
          if (!activeChatId) setActiveChatId(chatId);
          forceNewChatRef.current = false;
          if (turnAgentId) writeLastAgentChatHint(turnAgentId, chatId);
        },
        onStatus: ({ message }) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId && m.streaming
                ? { ...m, statusText: message }
                : m
            )
          );
        },
        onToken: (content) => {
          builder.onToken(content);
          sync();
        },
        onReasoning: (content) => {
          builder.onReasoning(content);
          sync();
        },
        onToolCall: (name, args, toolCallId) => {
          builder.onToolCall(name, args, toolCallId ?? `t-${Date.now()}`);
          sync();
        },
        onToolCallDelta: (toolCallId, name, args) => {
          builder.onToolCallDelta(toolCallId, name, args);
          sync();
        },
        onToolResult: (name, result, toolCallId, isError) => {
          builder.onToolResult(
            toolCallId ?? "",
            result,
            isError ?? false
          );
          if (
            !isError &&
            name === "save_artifact" &&
            result &&
            typeof result === "object" &&
            "id" in result
          ) {
            const saved = result as { id: string; name?: string };
            const label = saved.name ?? "artifact";
            builder.onToken(
              `\n\n[Open **${label}**](${artifactViewerHref(saved.id)})\n`
            );
          }
          if (
            !isError &&
            name === "browser_session_create" &&
            result &&
            typeof result === "object" &&
            "openBrowserStage" in result &&
            (result as { openBrowserStage?: boolean }).openBrowserStage
          ) {
            const sessionId =
              "sessionId" in result &&
              typeof (result as { sessionId?: unknown }).sessionId === "string"
                ? (result as { sessionId: string }).sessionId
                : "id" in result &&
                    typeof (result as { id?: unknown }).id === "string"
                  ? (result as { id: string }).id
                  : null;
            window.dispatchEvent(
              new CustomEvent("godmode:open-browser-canvas", {
                detail: { sessionId },
              })
            );
            window.dispatchEvent(new CustomEvent("godmode:open-browser"));
          }
          if (
            !isError &&
            name === "computer_session_create" &&
            result &&
            typeof result === "object"
          ) {
            const sessionId =
              "sessionId" in result &&
              typeof (result as { sessionId?: unknown }).sessionId === "string"
                ? (result as { sessionId: string }).sessionId
                : "id" in result &&
                    typeof (result as { id?: unknown }).id === "string"
                  ? (result as { id: string }).id
                  : null;
            window.dispatchEvent(
              new CustomEvent("godmode:open-computer-canvas", {
                detail: { sessionId },
              })
            );
          }
          if (!isError) {
            const uiAction = guideUiActionFromToolResult(result);
            if (uiAction) applyGuideUiAction(uiAction);
          }
          sync();
        },
        onTerminalOutput: ({ toolCallId, stream, text }) => {
          builder.onTerminalOutput(toolCallId, stream, text);
          sync();
        },
        onTerminalMonitor: ({ toolCallId, text }) => {
          builder.onTerminalMonitor(toolCallId, text);
          sync();
        },
        onDone: (data) => {
          const finalParts = builder.finalize();
          clearArtifactMentions();
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    parts: finalParts,
                    text:
                      partsAnswerText(finalParts) ||
                      data.answer ||
                      data.content,
                    thinking: data.thinking,
                    streaming: false,
                    statusText: undefined,
                  }
                : m
            )
          );
          setBusy(false);
          busyRef.current = false;
          abortRef.current = null;
          refreshChats();
          void syncMissionsAfterChat();
        },
        onError: (error, code, meta) => {
          const raw =
            String(error ?? "").trim() ||
            "Chat connection dropped. Try sending again.";
          const staleFromMsg = raw.includes("CURSOR_SESSION_STALE");
          const errorText = raw.replace(/^CURSOR_SESSION_STALE:\s*/i, "");
          const convertLine = meta?.convertHint
            ? `\n\n${meta.convertHint}`
            : "";
          const display = `⚠️ ${errorText}${convertLine}`;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    parts: [
                      ...builder.finalize(),
                      { kind: "text", text: display },
                    ],
                    text: display,
                    streaming: false,
                    statusText: undefined,
                  }
                : m
            )
          );
          setErrorMsg(errorText);
          setErrorCode(
            code === "CURSOR_SESSION_STALE" || staleFromMsg
              ? "CURSOR_SESSION_STALE"
              : code ?? null
          );
          if (isInferenceAllowanceExhaustedError(errorText, code)) {
            nudgeAllowanceOut();
          }
          setBusy(false);
          busyRef.current = false;
          abortRef.current = null;
          const chatId = activeChatIdRef.current;
          if (chatId) void recoverAfterBridgeDrop(chatId);
        },
        onToolConfirmRequired: (payload) => {
          builder.onToolConfirmRequired(payload.toolCallId, {
            previewDiff: payload.previewDiff,
            previewError: payload.previewError,
          });
          pendingConfirmRef.current = builder;
          pendingAssistantIdRef.current = assistantId;
          sync();
          if (toolAutonomy === "full") {
            const chatId = activeChatIdRef.current;
            if (chatId) void confirmAiTool(payload.toolCallId, true, chatId);
          }
        },
      }
    );
  };

  // Auto-send onboarding or launcher prompts (e.g. "Create New Agent").
  useEffect(() => {
    if (
      !autoSendPrompt ||
      !(panelOpen || isShell) ||
      effectiveTab !== "chat" ||
      busy
    ) {
      return;
    }
    const text = autoSendPrompt;
    const images = pendingComposerImages.slice();
    setAutoSendPrompt(null);
    setPendingComposerImages([]);
    void send({ text, images, mentionIds: [] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSendPrompt, panelOpen, isShell, panelTab, busy, setAutoSendPrompt]);

  const resolveInlineToolConfirm = useCallback((toolCallId: string, approved: boolean) => {
    const builder = pendingConfirmRef.current;
    const assistantId = pendingAssistantIdRef.current;
    if (builder && assistantId) {
      if (approved) builder.markToolRunning(toolCallId);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, parts: builder.snapshot() } : m
        )
      );
    }
    const chatId = activeChatIdRef.current;
    if (chatId) void confirmAiTool(toolCallId, approved, chatId);
  }, []);

  const handleApproveTool = useCallback(
    (toolCallId: string) => resolveInlineToolConfirm(toolCallId, true),
    [resolveInlineToolConfirm]
  );

  const handleDenyTool = useCallback(
    (toolCallId: string) => resolveInlineToolConfirm(toolCallId, false),
    [resolveInlineToolConfirm]
  );

  const stop = () => {
    abortRef.current?.();
    abortRef.current = null;
    setBusy(false);
    setMessages((prev) =>
      prev.map((m) => (m.streaming ? { ...m, streaming: false } : m))
    );
  };

  const running = status?.state === "running";

  const catalogBySource = useMemo(() => {
    const groups: Record<CatalogModel["source"], CatalogModel[]> = {
      local: [],
      cursor: [],
      provider: [],
      remote: [],
    };
    for (const m of modelCatalog) {
      if (m?.source && groups[m.source]) groups[m.source].push(m);
    }
    return groups;
  }, [modelCatalog]);

  const catalogGodModeInference = useMemo(
    () =>
      catalogBySource.provider.filter((m) => m.managedGodModeInference),
    [catalogBySource.provider]
  );
  const catalogVaultProviders = useMemo(
    () =>
      catalogBySource.provider.filter((m) => !m.managedGodModeInference),
    [catalogBySource.provider]
  );

  const signedOutModel =
    catalogGodModeInference.find((m) => m.active) ??
    catalogGodModeInference[0] ??
    null;
  const shownModel = isVisitor
    ? null
    : authenticated
      ? activeModel
      : signedOutModel;

  const modelLabel = isVisitor
    ? VISITOR_MODEL_LABEL
    : shownModel?.label ??
      (!authenticated
        ? "Select model"
        : running
          ? status?.modelName?.replace(/\.gguf$/i, "") ?? "Model"
          : status?.state === "starting"
            ? "Starting…"
            : "Select model");

  const modelDotClass = isVisitor
    ? "bg-sky-500"
    : shownModel?.source === "local"
      ? running
        ? "bg-emerald-500"
        : status?.state === "starting"
          ? "bg-amber-500"
          : "bg-muted-foreground/60"
      : shownModel
        ? "bg-sky-500"
        : "bg-muted-foreground/60";

  const handleCatalogSelect = useCallback(
    async (model: CatalogModel) => {
      if (isVisitor) return;
      try {
        const res = await selectIntelligenceModel({
          id: model.id,
          source: model.source,
          path: model.path,
          model: model.model,
          provider: model.provider,
          endpointId: model.endpointId,
          transport: model.transport,
        });
        // select_model is queued as a durable operation; the action can resolve
        // before the new active model is reflected in the catalog. Poll briefly.
        let active =
          res.active && typeof res.active.id === "string" ? res.active : null;
        for (let attempt = 0; !active && attempt < 20; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 250));
          const catalog = await fetchModelCatalog();
          if (catalog.active && catalog.active.id === model.id) {
            active = catalog.active;
          }
        }
        if (!active) {
          throw new Error("Model switch did not apply");
        }
        setActiveModel(active);
        setModelCatalog((prev) =>
          prev
            .filter((m) => m && typeof m.id === "string")
            .map((m) => ({ ...m, active: m.id === active.id }))
        );
        window.dispatchEvent(new Event("godmode:model-selected"));
        toast.success(`Using ${active.label}`);
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Failed to switch model"
        );
      }
    },
    [isVisitor]
  );

  useEffect(() => {
    if (!panelOpen || isDmMode) return;
    let cancelled = false;
    const refreshModel = () => {
      fetchModelCatalog()
        .then((r) => {
          if (cancelled) return;
          setActiveModel(r.active);
          setModelCatalog(
            (r.models ?? []).filter((m) => m && typeof m.id === "string")
          );
        })
        .catch(() => {
          if (cancelled) return;
          setActiveModel(null);
          setModelCatalog([]);
        });
    };
    refreshModel();
    const onModelSelected = () => refreshModel();
    window.addEventListener("godmode:model-selected", onModelSelected);
    return () => {
      cancelled = true;
      window.removeEventListener("godmode:model-selected", onModelSelected);
    };
  }, [panelOpen, isDmMode]);

  // Only half-width when Information is open beside Social. Solo Social keeps
  // the hub-safe default; phone full-bleed ignores these floating sizes.
  const maxPairedWidth =
    informationPanelOpen && bounds.width < 1440
      ? Math.max(MIN_COMPOSER_WIDTH, Math.floor((bounds.width - 120) / 2))
      : bounds.width;
  const currentWidth = clampComposerWidth(composerWidth, maxPairedWidth);
  const currentHeight = clampPanelHeight(panelHeight, bounds.height);
  const fallback = defaultChatAnchor(
    bounds,
    currentWidth,
    currentHeight,
    informationPanelOpen
  );
  const defaultX = fallback.x;
  const defaultY = fallback.y;
  const pos = clampPanelPos(
    panelX ?? defaultX,
    panelY ?? defaultY,
    currentWidth,
    currentHeight,
    bounds
  );

  chatLayoutRef.current = {
    x: pos.x,
    y: pos.y,
    width: currentWidth,
    height: currentHeight,
  };

  useEffect(() => {
    if (!panelOpen || isMaximized || isMobile) return;
    const unregister = registerFloatingWindow({
      id: "chat",
      role: "chat",
      pairGroup: "focus-pair",
      getLayout: () => chatLayoutRef.current,
      applyLayout: (rect) => {
        chatLayoutRef.current = {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
        };
        setPanelPos(rect.x, rect.y);
        // Focus-tile layouts are temporary; do not overwrite solo Social prefs.
        setComposerWidth(rect.width, { persist: false });
        setPanelHeight(rect.height, { persist: false });
      },
    });
    const id = requestAnimationFrame(() => applyActiveFocusLayout());
    return () => {
      cancelAnimationFrame(id);
      unregister();
    };
  }, [
    panelOpen,
    isMaximized,
    isMobile,
    setPanelPos,
    setComposerWidth,
    setPanelHeight,
  ]);

  if (!isShell && !panelOpen) return null;
  // Phone: open (playfield fullscreen) or closed only. Minimized is treated as closed.
  if (!isShell && isPhone && panelMinimized) return null;

  const panelAccent = isDmMode ? "#38bdf8" : "#a78bfa";
  const panelShadow = isLight
    ? `0 18px 40px -18px rgb(15 23 42 / 0.28), 0 0 0 1px ${panelAccent}40`
    : `0 16px 48px -16px ${panelAccent}99`;
  const panelBorder = isLight ? `${panelAccent}55` : `${panelAccent}88`;
  const panelBorderMax = isLight ? `${panelAccent}40` : `${panelAccent}66`;

  const shellAsideStyle: CSSProperties | undefined = isShell
    ? undefined
    : isPhone
      ? {
          top: "var(--graph-top-chrome-band, 5.625rem)",
          bottom: "var(--graph-composer-band, 7.25rem)",
          borderColor: panelBorderMax,
        }
      : isMaximized
        ? {
            left: bounds.x,
            top: bounds.y,
            width: bounds.width,
            height: bounds.height,
            maxWidth: bounds.width,
            maxHeight: bounds.height,
            borderColor: panelBorderMax,
          }
        : {
            left: pos.x,
            top: pos.y,
            width: currentWidth,
            height: currentHeight,
            maxWidth: bounds.width,
            maxHeight: bounds.height,
            borderColor: panelBorder,
            boxShadow: panelShadow,
          };

  return (
    <aside
      ref={asideRef}
      style={shellAsideStyle}
      className={cn(
        "flex min-h-0 flex-col overflow-hidden text-foreground",
        isShell
          ? "relative min-h-0 w-full flex-1 border-0 bg-background shadow-none"
          : cn(
              "bg-muted shadow-xl",
              isPhone
                ? cn(
                    "fixed inset-x-0 rounded-t-xl border-t",
                    GRAPH_CHAT_WINDOW_Z
                  )
                : `absolute ${GRAPH_CHAT_WINDOW_Z} rounded-xl border-2 shadow-2xl`
            )
      )}
    >
      {!isShell && !isPhone && !isMaximized && !lockResize && (
        <>
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize Intelligence height"
            title="Drag to resize"
            onPointerDown={handleHeightResize}
            className={cn(
              "group absolute bottom-0 left-0 z-10 flex h-1.5 w-full cursor-ns-resize items-center justify-center"
            )}
          >
            <span className="h-0.5 w-8 rounded-full bg-border/0 transition-colors group-hover:bg-foreground/50" />
          </div>

          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Intelligence width"
            title="Drag to resize width"
            onPointerDown={handleWidthResize}
            className="group absolute right-0 top-0 z-10 flex h-full w-1.5 cursor-ew-resize items-center justify-center"
          >
            <span className="h-8 w-0.5 rounded-full bg-border/0 transition-colors group-hover:bg-foreground/50" />
          </div>

          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Intelligence size"
            title="Drag to resize"
            onPointerDown={handleCornerResize}
            className="absolute bottom-0 right-0 z-20 size-3 cursor-nwse-resize"
          />
        </>
      )}

      {!isShell ? (
      <div
        className="h-1 w-full shrink-0"
        style={{ backgroundColor: panelAccent }}
        aria-hidden
      />
      ) : null}

      {!isShell ? (
      <header
        data-floating-title
        data-window-id="chat"
        onPointerDown={isPhone || isMaximized ? undefined : handleDrag}
        className={cn(
          "flex h-9 shrink-0 items-center gap-2 border-b px-2 data-[tile-swap-target=true]:ring-2 data-[tile-swap-target=true]:ring-ring",
          !isPhone && !isMaximized && "cursor-move"
        )}
        style={{
          borderColor: `${panelAccent}40`,
          backgroundColor: `${panelAccent}14`,
        }}
      >
        {isPhone && phoneCanGoBack ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Back"
            title="Back"
            onClick={() => phoneGoBack()}
          >
            <ChevronLeftIcon />
          </Button>
        ) : null}
        <MessageCircleIcon className="size-4" style={{ color: panelAccent }} />
        <span className="min-w-0 truncate text-sm font-medium">Social</span>

        <div className="ml-auto flex items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className={cn(lockCreate && "godmode-chrome-entice")}
            aria-label="New chat"
            title={
              lockCreate
                ? "Unlock create chat (tutorial or pay to skip)"
                : "New chat"
            }
            onClick={() => {
              if (lockCreate) {
                onLockedCreate?.();
                return;
              }
              newChat();
            }}
          >
            <PlusIcon />
          </Button>
          <WindowDensityControls windowId="chat" size="icon-xs" />
          {!isPhone && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Minimize"
              title="Minimize"
              onClick={() => setPanelMinimized(true)}
            >
              <MinusIcon />
            </Button>
          )}
          {!isPhone && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className={cn(lockResize && "godmode-chrome-entice")}
              aria-label={isMaximized ? "Restore" : "Maximize"}
              title={
                lockResize
                  ? "Unlock window controls (tutorial or pay to skip)"
                  : isMaximized
                    ? "Restore"
                    : "Maximize"
              }
              onClick={() => {
                if (lockResize) {
                  onLockedResize?.();
                  return;
                }
                setPanelMaximized(!isMaximized);
              }}
            >
              {isMaximized ? <Minimize2Icon /> : <Maximize2Icon />}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className={cn(lockClose && "godmode-chrome-entice")}
            aria-label="Close"
            title={
              lockClose
                ? "Unlock close (tutorial or pay to skip)"
                : "Close (Ctrl/Cmd+L)"
            }
            onClick={() => {
              if (lockClose) {
                onLockedClose?.();
                return;
              }
              setPanelOpen(false);
            }}
          >
            <XIcon />
          </Button>
        </div>
      </header>
      ) : null}

      <div
        data-phone-sole-scroll={
          // Graph floating phone sheets only. Shell keeps a real flex column so
          // Profile tabs fill the pane and pin the footer.
          !isShell && isPhone && effectiveTab !== "chat" ? "" : undefined
        }
        className={cn(
          "flex min-h-0 flex-1 overflow-hidden",
          // Desktop with directory rail (hidden while unified drawer owns a pane).
          showChatDirectory &&
            !directoryAsSheet &&
            (isShell || effectiveTab === "chat")
            ? "flex-row"
            : "flex-col",
          // Floating Graph phone: sole scrollport for tall Profile tabs.
          !isShell &&
            isPhone &&
            effectiveTab !== "chat" &&
            "overflow-y-auto overscroll-y-contain touch-pan-y"
        )}
        style={
          {
            // Zoom on the shell flex column breaks height containment on mobile.
            ...(isShell
              ? { ["--gm-window-density"]: String(contentDensity) }
              : {
                  zoom: contentDensity,
                  ["--gm-window-density"]: String(contentDensity),
                }),
            WebkitOverflowScrolling: "touch",
          } as CSSProperties
        }
      >
      {showChatDirectory &&
      (isShell || effectiveTab === "chat") &&
      directoryAsSheet ? (
        <Sheet open={directoryOpen} onOpenChange={setDirectoryOpen}>
          <SheetContent side="left" className="w-[min(92vw,18rem)] p-0">
            <SheetHeader className="sr-only">
              <SheetTitle>Directory</SheetTitle>
            </SheetHeader>
            <ChatDirectorySidebar
              homeLabel={homeLabel}
              homeAgentId={homeAgentId}
              otherAgents={otherAgents}
              chatTarget={chatTarget}
              conversations={
                isVisitor
                  ? []
                  : dmConversations.filter(
                      (c) => c.kind === "direct" || c.kind === "group"
                    )
              }
              installChannels={installChannels}
              cloudChannels={cloudChannels}
              cloudLobbyOnline={cloudLobbyOnline}
              entitlement={publicEntitlement}
              isVisitor={isVisitor}
              selectedResourceId={selectedResourceId}
              className="w-full border-0"
              onSelectAgent={onDirectorySelectAgent}
              onSelectConversation={onDirectorySelectConversation}
              onSelectCloudChannel={onDirectorySelectCloudChannel}
              onOpenResource={onOpenPublicResource}
              onOpenProfile={(tab) => setPanelTab(tab ?? "projects")}
              onCreated={() => void refreshDmConversations()}
              onOpenDocument={(doc) => {
                collaborationCanvas?.openCanvas({
                  kind: "document",
                  title: doc.title,
                  body: doc.body,
                });
              }}
            />
          </SheetContent>
        </Sheet>
      ) : null}

      {showChatDirectory &&
      (isShell || effectiveTab === "chat") &&
      !directoryAsSheet &&
      directoryOpen ? (
        <ChatDirectorySidebar
          homeLabel={homeLabel}
          homeAgentId={homeAgentId}
          otherAgents={otherAgents}
          chatTarget={chatTarget}
          conversations={dmConversations.filter(
            (c) => c.kind === "direct" || c.kind === "group"
          )}
          installChannels={installChannels}
          cloudChannels={cloudChannels}
          cloudLobbyOnline={cloudLobbyOnline}
          entitlement={publicEntitlement}
          isVisitor={isVisitor}
          selectedResourceId={selectedResourceId}
          onSelectAgent={onDirectorySelectAgent}
          onSelectConversation={onDirectorySelectConversation}
          onSelectCloudChannel={onDirectorySelectCloudChannel}
          onOpenResource={onOpenPublicResource}
          onOpenProfile={(tab) => setPanelTab(tab ?? "projects")}
          onCreated={() => void refreshDmConversations()}
          onOpenDocument={(doc) => {
            collaborationCanvas?.openCanvas({
              kind: "document",
              title: doc.title,
              body: doc.body,
            });
          }}
        />
      ) : null}

      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {isVisitor ? null : (
          <ChatWindowTabs tab={effectiveTab} onTabChange={setPanelTab} />
        )}

      <PanelErrorBoundary resetKey={effectiveTab}>
        {effectiveTab === "chat" && (
          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {effectiveTab === "chat" && !isDmMode && agentShared && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-muted/30 px-3 py-1.5 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <BotIcon className="size-3 text-amber-400" />
              Shared agent. Chats save to{" "}
              <span className="font-medium text-foreground">your project</span>
            </span>
            <label
              className="ml-auto inline-flex cursor-pointer items-center gap-1.5 select-none"
              title="Also save new memories from this chat to the agent owner's project"
            >
              <input
                type="checkbox"
                className="size-3 accent-amber-500"
                checked={contributeMemory}
                onChange={(e) => setContributeMemory(e.target.checked)}
              />
              Contribute memory back
            </label>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={sharingSession || sharedSession || !activeChatId}
              onClick={handleShareSession}
              title={
                sharedSession
                  ? "This conversation is a live shared session"
                  : "Start a shared session so collaborators can join live"
              }
            >
              {sharedSession ? (
                <>
                  <UsersIcon className="size-3" /> Shared session
                </>
              ) : (
                <>
                  <Share2Icon className="size-3" /> Share conversation
                </>
              )}
            </Button>
          </div>
        )}
        {effectiveTab === "chat" && !isDmMode && !isVisitor && (
          <ActiveWorkPanel
            agentId={activeAgentId}
            chatId={activeChatId}
            onOpenBoard={() => setPanelTab("projects")}
          />
        )}
        {effectiveTab === "chat" && (
        <div
          ref={scrollRef}
          className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3"
        >
          {messages.length === 0 &&
            !isDmMode &&
            activeAgentId === "intelligence" &&
            (!authenticated || user?.temporary) && (
            <Empty className="@container/intel-greeting h-full gap-5 border-0 px-4 @min-[32rem]/intel-greeting:gap-6">
              {emptyOnboardingStep === "login" ? (
                <EmptyContent className="max-w-md">
                  <AuthGate embedded onVisitorSignup={handleVisitorSignup} />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setEmptyOnboardingStep("entry")}
                  >
                    Back
                  </Button>
                </EmptyContent>
              ) : (
                <>
                  <EmptyHeader className="max-w-xl gap-3">
                    <EmptyMedia
                      variant="icon"
                      className="mb-1 size-[clamp(3.5rem,min(14cqi,28cqb),6rem)] rounded-xl [&_svg:not([class*='size-'])]:size-[55%]"
                    >
                      <BotIcon />
                    </EmptyMedia>
                    <EmptyTitle className="text-[clamp(1.25rem,min(3.4cqi,4.8cqb),1.625rem)]">
                      {INTELLIGENCE_ENTRY_TITLE}
                    </EmptyTitle>
                    {INTELLIGENCE_ENTRY_QUESTION ? (
                      <EmptyDescription className="text-[clamp(1.05rem,min(3cqi,4.2cqb),1.35rem)] text-foreground">
                        {INTELLIGENCE_ENTRY_QUESTION}
                      </EmptyDescription>
                    ) : null}
                  </EmptyHeader>
                  <EmptyContent className="max-w-2xl">
                    <div className="flex w-full flex-col gap-2.5 @min-[28rem]/intel-greeting:flex-row @min-[28rem]/intel-greeting:gap-3">
                      {INTELLIGENCE_ENTRY_ACTIONS.map((item) => (
                        <Button
                          key={item.id}
                          type="button"
                          variant="outline"
                          size="lg"
                          className="h-11 flex-1 @min-[40rem]/intel-greeting:h-12"
                          disabled={busy}
                          onClick={() => handleEntryAction(item.id)}
                        >
                          {item.label}
                        </Button>
                      ))}
                    </div>
                  </EmptyContent>
                </>
              )}
            </Empty>
          )}
          {messages.length === 0 &&
            !isDmMode &&
            activeAgentId === "intelligence" &&
            authenticated &&
            !user?.temporary && (
            <Empty className="h-full border-0">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BotIcon />
                </EmptyMedia>
                <EmptyTitle>{agentName}</EmptyTitle>
                <EmptyDescription>
                  Send a message to get started.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
          {messages.length === 0 && (isDmMode || activeAgentId !== "intelligence") && (
            <Empty className="h-full border-0">
              <EmptyHeader>
                {isPersonaAgent(activeAgentId) && !isDmMode ? (
                  <EmptyMedia>
                    <DigitalYouIcon />
                  </EmptyMedia>
                ) : (
                  <EmptyMedia variant="icon">
                    {isDmMode ? <BrainIcon /> : <BotIcon />}
                  </EmptyMedia>
                )}
                <EmptyTitle>{isDmMode ? dmTitle : agentName}</EmptyTitle>
                <EmptyDescription>
                  {isDmMode
                    ? "Say hello to start this conversation."
                    : "Send a message to get started."}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}

          {messages.map((m) => {
            const own = m.isOwn ?? m.role === "user";
            const deferTourReply = !own && m.id === tourReplyId;
            const visibleParts = deferTourReply
              ? (m.parts ?? []).filter((part) => part.kind !== "text")
              : (m.parts ?? []);
            if (deferTourReply && visibleParts.length === 0) return null;
            if (own) {
              return (
                <div
                  key={m.id}
                  data-chat-msg={m.id}
                  className="group flex flex-col items-end gap-0.5"
                >
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-muted px-3 py-2 text-sm">
                    {m.images && m.images.length > 0 && (
                      <div className="mb-1.5 flex flex-wrap gap-1.5">
                        {m.images.map((img, i) => (
                          <ChatAttachmentImage
                            key={i}
                            src={img}
                            alt="attachment"
                          />
                        ))}
                      </div>
                    )}
                    <span className="whitespace-pre-wrap">{m.text}</span>
                  </div>
                  {!isDmMode && (
                    <div className="flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                      <button
                        type="button"
                        className="text-[10px] text-muted-foreground hover:text-foreground"
                        onClick={() => copyMessage(m.text)}
                      >
                        Copy
                      </button>
                      <button
                        type="button"
                        className="text-[10px] text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          setSeedText(m.text);
                          void handleDeleteMessage(m.id);
                        }}
                      >
                        Edit
                      </button>
                    </div>
                  )}
                </div>
              );
            }
            return (
              <div
                key={m.id}
                data-chat-msg={m.id}
                className="group flex max-w-[90%] flex-col gap-0.5"
              >
                {m.dmSenderName && (
                  <span className="mb-0.5 text-[10px] font-medium text-muted-foreground">
                    {m.dmSenderKind === "agent" ? "🤖 " : ""}
                    {m.dmSenderName}
                  </span>
                )}
                {m.images && m.images.length > 0 && (
                  <div className="mb-1.5 flex flex-wrap gap-1.5">
                    {m.images.map((img, i) => (
                      <ChatAttachmentImage
                        key={i}
                        src={img}
                        alt="attachment"
                      />
                    ))}
                  </div>
                )}
                {(() => {
                  const hasParts = !isDmMode && visibleParts && visibleParts.length > 0;
                  const showWorking =
                    m.streaming && !hasParts && !m.text;
                  if (showWorking) {
                    return (
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                          <span className="flex gap-0.5">
                            <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.3s]" />
                            <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.15s]" />
                            <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground" />
                          </span>
                          {m.statusText?.trim() || "Working…"}
                        </span>
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          className="h-6 px-1.5 text-[10px]"
                          onClick={stop}
                        >
                          Stop
                        </Button>
                      </div>
                    );
                  }
                  if (hasParts) {
                    return (
                      <ChatTurn
                        parts={visibleParts!}
                        kanbanTodoCards={kanbanTodoCards}
                        onApproveTool={handleApproveTool}
                        onDenyTool={handleDenyTool}
                      />
                    );
                  }
                  if (deferTourReply) return null;
                  if (m.dmSenderKind === "agent" || !isDmMode) {
                    return <Markdown content={m.text} artifactLinks />;
                  }
                  return (
                    <div className="rounded-2xl rounded-bl-sm bg-muted/60 px-3 py-2 text-sm whitespace-pre-wrap">
                      {m.text}
                    </div>
                  );
                })()}
                {!isDmMode && !m.streaming && !deferTourReply && (
                  <div className="flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      className="text-[10px] text-muted-foreground hover:text-foreground"
                      onClick={() =>
                        copyMessage(
                          m.parts?.length
                            ? m.parts
                                .filter((p) => p.kind === "text")
                                .map((p) => (p as { text: string }).text)
                                .join("\n") || m.text
                            : m.text
                        )
                      }
                    >
                      Copy
                    </button>
                    <button
                      type="button"
                      className="text-[10px] text-muted-foreground hover:text-foreground"
                      onClick={() => void handleRegenerate(m.id)}
                    >
                      Regenerate
                    </button>
                    <button
                      type="button"
                      className="text-[10px] text-muted-foreground hover:text-foreground"
                      onClick={() => void handleDeleteMessage(m.id)}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          {tourLines.map((line, index) => (
            <div
              key={`${line.label}-${index}`}
              className="flex max-w-[85%] flex-col gap-1 rounded-2xl rounded-bl-sm bg-muted/60 px-3 py-2 text-sm text-foreground"
            >
              <p className="font-medium">{line.label}</p>
              <p>{line.say}</p>
            </div>
          ))}
          {tourReplyId && !holdTourReply && (() => {
            const reply = messages.find((row) => row.id === tourReplyId);
            const text = reply
              ? reply.parts?.length
                ? partsAnswerText(reply.parts)
                : reply.text.trim()
              : "";
            if (!reply || !text) return null;
            return (
              <div key={`${reply.id}-after-tour`} className="group flex max-w-[90%] flex-col gap-0.5">
                <Markdown content={text} artifactLinks />
                {!isDmMode && !reply.streaming && (
                  <div className="flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      className="text-[10px] text-muted-foreground hover:text-foreground"
                      onClick={() => copyMessage(text)}
                    >
                      Copy
                    </button>
                    <button
                      type="button"
                      className="text-[10px] text-muted-foreground hover:text-foreground"
                      onClick={() => void handleRegenerate(reply.id)}
                    >
                      Regenerate
                    </button>
                    <button
                      type="button"
                      className="text-[10px] text-muted-foreground hover:text-foreground"
                      onClick={() => void handleDeleteMessage(reply.id)}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            );
          })()}
          {secureCapture && !holdTourReply && (
            <UserSecureCaptureCard
              card={secureCapture}
              disabled={busy}
              agentId={userTooling ? null : activeAgentId}
              onDismiss={() => setSecureCapture(null)}
              onChoice={(choice) => {
                void send({
                  text: choice.label,
                  images: [],
                  mentionIds: [],
                });
              }}
            />
          )}
          {guideChoice && !holdTourReply && (
            <GuideChoiceChart
              question={guideChoice.question}
              why={guideChoice.why}
              disabled={busy}
              options={choiceOptionsForUserAgent(
                guideChoice.options,
                typeof navigator === "undefined" ? "" : navigator.userAgent
              )}
              onChoose={(option) => {
                setGuideChoice(null);
                if (option.id === "cloud") {
                  startCloudGuide(option.label);
                  return;
                }
                if (option.id === "inference" || option.id === "cloud_inference") {
                  startInferenceOffer(option.label, option.id);
                  return;
                }
                if (option.id === "seller") {
                  setMessages((prev) => [
                    ...prev,
                    { id: `u-${Date.now()}`, role: "user", text: option.label },
                  ]);
                  // Local hubs have no Seller Stripe. Phone stays same-tab on public Cloud.
                  // Desktop SaaS can use in-app AuthGate plan picker.
                  if (isPhoneViewport()) {
                    openCloudSignupFallback("seller");
                  } else {
                    window.location.assign("/?auth=1&signup=1&plan=seller");
                  }
                  return;
                }
                void send({
                  text: option.label,
                  images: [],
                  mentionIds: [],
                  pathId: option.id,
                });
              }}
            />
          )}
        </div>
        )}
          </div>
        )}

{effectiveTab === "notifications" && (
            <div className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto px-3 py-2">
              <NotificationsList compact />
            </div>
          )}

          {channelAgentWriteLocked &&
            (effectiveTab === "calendar" ||
              effectiveTab === "projects" ||
              effectiveTab === "knowledge" ||
              effectiveTab === "bank" ||
              effectiveTab === "vault") && (
              <div className="shrink-0 border-b px-3 py-2">
                <p className="text-xs text-muted-foreground">
                  Looking only: channel Admins can edit this channel agent&apos;s
                  surfaces.
                </p>
              </div>
            )}

          {effectiveTab === "calendar" && (
            <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden px-2 py-2">
              <CalendarBoard
                scope={
                  userTooling
                    ? { kind: "user" }
                    : { kind: "agent", agentId: activeAgentId }
                }
              />
            </div>
          )}

        {effectiveTab === "projects" && (
          <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
            <AutomationsPanel
              agentId={userTooling ? undefined : activeAgentId}
              userOwned={userTooling}
              showTasks
              showEvents
            />
          </div>
        )}

        {effectiveTab === "knowledge" && (
          <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
            <KnowledgePanel />
          </div>
        )}

        {effectiveTab === "bank" && (
          <div className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto px-3 py-2">
            <Bank embedded agentId={userTooling ? null : activeAgentId} />
          </div>
        )}

        {effectiveTab === "vault" && (
          <div className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto px-3 py-2">
            {userTooling ? (
              <Vault mode="user" embedded />
            ) : (
              <Vault mode="agent" agentId={activeAgentId} embedded />
            )}
          </div>
        )}

        {effectiveTab === "benchmarks" && (
          <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
            <BenchmarksPanel />
          </div>
        )}

        {effectiveTab === "support" && (
          <div className="h-full min-h-0 flex-1 overflow-y-auto px-3 py-2">
            <SupportContent embedded />
          </div>
        )}

        {effectiveTab === "chat" && publicChatLocked && (
          <div className="flex flex-col gap-1 border-t border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            <p>
              {publicEntitlement?.reason ??
                "Public channels are read-only until you unlock chat."}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() =>
                  window.dispatchEvent(new CustomEvent("godmode:open-auth"))
                }
              >
                Sign in / Sign up
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent("godmode:open-platform-vault", {
                      detail: { vault: "inference", sub: "godmode" },
                    })
                  )
                }
              >
                Buy Inference
              </Button>
            </div>
          </div>
        )}

        {effectiveTab === "chat" && errorMsg && (
          <div className="flex items-center gap-2 border-t border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs text-destructive">
            <span className="min-w-0 flex-1">{errorMsg}</span>
            {errorCode === "CURSOR_SESSION_STALE" && (
              <Button
                type="button"
                size="xs"
                variant="outline"
                className="shrink-0 border-destructive/40 text-destructive hover:bg-destructive/10"
                onClick={() => {
                  void (async () => {
                    try {
                      await refreshCursorSession(activeAgentId);
                      toast.success("Cursor session refreshed. Retry your message.");
                      setErrorMsg(null);
                      setErrorCode(null);
                    } catch (err) {
                      toast.error(
                        err instanceof Error
                          ? err.message
                          : "Could not refresh Cursor session"
                      );
                    }
                  })();
                }}
              >
                Refresh session
              </Button>
            )}
          </div>
        )}

        {effectiveTab === "chat" && (
          <div className="shrink-0 px-3 pb-2 pt-1">
            <IntelligenceComposer
              variant="panel"
              value={input}
              onChange={setInput}
              onSubmit={send}
              busy={busy}
              onStop={stop}
              disabled={publicChatLocked}
              dmMode={!isVisitor && isDmMode}
              visitor={isVisitor}
              onNewChat={newChat}
              onOpenRules={
                isVisitor
                  ? undefined
                  : () => openPanel({ tab: "knowledge", knowledgeSubTab: "rules" })
              }
              onMemoryAdd={
                isVisitor
                  ? undefined
                  : async (text) => {
                      await createAiMemory({
                        text,
                        agentId: activeAgentId,
                        scope: "global",
                      });
                      toast("Memory saved");
                    }
              }
              placeholder={
                !isVisitor && isDmMode
                  ? `Message ${dmTitle}…  (Enter to send, Shift+Enter for newline)`
                  : `Ask ${agentName} anything…  (Enter to send, Shift+Enter for newline)`
              }
            />
          </div>
        )}
      </PanelErrorBoundary>

      <footer className="flex h-7 shrink-0 items-center justify-between gap-2 border-t px-2 text-[10px] text-muted-foreground">
        {isDmMode ? (
          <>
            <span>
              {activePublicConversation
                ? `Public ${activePublicConversation.displayTitle}`
                : activeConversation?.kind === "group"
                  ? "Group conversation"
                  : "Direct message"}
            </span>
            {dmMemberSummary && (
              <span className="min-w-0 truncate pl-3">{dmMemberSummary}</span>
            )}
            <span className="ml-auto inline-flex shrink-0 items-center">
              {!isVisitor ? (
                <ChatHistoryMenu
                  chats={chats}
                  conversations={dmConversations}
                  onOpenChat={(id) => {
                    setChatTarget({ kind: "agent", agentId: activeAgentId });
                    void loadChat(id);
                  }}
                  onDeleteChat={(id) => void handleDeleteChat(id)}
                  onOpenConversation={(id) =>
                    setChatTarget({ kind: "conversation", conversationId: id })
                  }
                />
              ) : null}
            </span>
          </>
        ) : (
          <>
            {isVisitor ? (
              <span
                className="inline-flex max-w-[55%] items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
                title={VISITOR_MODEL_LABEL}
              >
                <span
                  className={cn("size-1.5 shrink-0 rounded-full", modelDotClass)}
                />
                <span className="truncate">{modelLabel}</span>
              </span>
            ) : (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    className="inline-flex max-w-[55%] items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                    title="Model"
                  >
                    <span
                      className={cn("size-1.5 shrink-0 rounded-full", modelDotClass)}
                    />
                    <span className="truncate">{modelLabel}</span>
                    <ChevronDownIcon className="size-3 shrink-0" />
                  </button>
                }
              />
              <DropdownMenuContent
                align="start"
                className="max-h-80 w-72 overflow-y-auto"
              >
                <DropdownMenuLabel>Local models</DropdownMenuLabel>
                {catalogBySource.local.length === 0 && (
                  <DropdownMenuItem disabled>
                    No local GGUF models found
                  </DropdownMenuItem>
                )}
                {catalogBySource.local.map((m) => (
                  <DropdownMenuItem
                    key={m.id}
                    onClick={() => void handleCatalogSelect(m)}
                  >
                    <span className="truncate">{m.label}</span>
                    {m.multimodal && (
                      <ImageIcon className="ml-auto size-3 text-muted-foreground" />
                    )}
                    {m.active && (
                      <span className="ml-1 text-xs text-emerald-500">●</span>
                    )}
                  </DropdownMenuItem>
                ))}
                {authenticated && catalogBySource.cursor.length > 0 && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>Cursor</DropdownMenuLabel>
                    {catalogBySource.cursor.map((m) => (
                      <DropdownMenuItem
                        key={m.id}
                        onClick={() => void handleCatalogSelect(m)}
                      >
                        <FileCodeIcon className="size-3 shrink-0 text-sky-500" />
                        <span className="truncate">{m.label}</span>
                        {m.active && (
                          <span className="ml-1 text-xs text-sky-500">●</span>
                        )}
                      </DropdownMenuItem>
                    ))}
                  </>
                )}
                {catalogGodModeInference.length > 0 && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>GodMode Inference</DropdownMenuLabel>
                    {catalogGodModeInference.map((m) => (
                      <DropdownMenuItem
                        key={m.id}
                        onClick={() => void handleCatalogSelect(m)}
                      >
                        <span className="truncate">{m.label}</span>
                        {m.active && (
                          <span className="ml-1 text-xs text-sky-500">●</span>
                        )}
                      </DropdownMenuItem>
                    ))}
                  </>
                )}
                {authenticated && catalogVaultProviders.length > 0 && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>
                      Cloud API (Platform Vault keys)
                    </DropdownMenuLabel>
                    {catalogVaultProviders.map((m) => (
                      <DropdownMenuItem
                        key={m.id}
                        onClick={() => void handleCatalogSelect(m)}
                      >
                        <span className="truncate">{m.label}</span>
                        {m.active && (
                          <span className="ml-1 text-xs text-sky-500">●</span>
                        )}
                      </DropdownMenuItem>
                    ))}
                  </>
                )}
                {catalogBySource.remote.length > 0 && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>Shared with me</DropdownMenuLabel>
                    {catalogBySource.remote.map((m) => (
                      <DropdownMenuItem
                        key={m.id}
                        onClick={() => void handleCatalogSelect(m)}
                      >
                        <span className="truncate">{m.label}</span>
                        {m.active && (
                          <span className="ml-1 text-xs text-sky-500">●</span>
                        )}
                      </DropdownMenuItem>
                    ))}
                  </>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-[11px]"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent("godmode:open-platform-vault", {
                        detail: { vault: "inference", sub: "api-keys" },
                      })
                    )
                  }
                >
                  Manage API keys (Platform Vault)
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            )}
            <span className="inline-flex shrink-0 items-center gap-1.5">
              {status?.tokensPerSecond != null && running && (
                <span className="tabular-nums">
                  {status.tokensPerSecond.toFixed(1)} t/s
                </span>
              )}
              {!isVisitor ? (
                <ChatHistoryMenu
                  chats={chats}
                  conversations={dmConversations}
                  onOpenChat={(id) => {
                    setChatTarget({ kind: "agent", agentId: activeAgentId });
                    void loadChat(id);
                  }}
                  onDeleteChat={(id) => void handleDeleteChat(id)}
                  onOpenConversation={(id) =>
                    setChatTarget({ kind: "conversation", conversationId: id })
                  }
                />
              ) : null}
              <span className="relative size-3">
                <svg viewBox="0 0 36 36" className="size-3 -rotate-90">
                  <circle
                    cx="18"
                    cy="18"
                    r="15"
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity="0.2"
                    strokeWidth="6"
                  />
                  <circle
                    cx="18"
                    cy="18"
                    r="15"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="6"
                    strokeDasharray={`${(contextPct / 100) * 94.2} 94.2`}
                  />
                </svg>
              </span>
              {contextPct}% context
              {queuePending > 0 && (
                <span className="ml-2 text-amber-500">queue {queuePending}</span>
              )}
            </span>
          </>
        )}
      </footer>
      </div>
      </div>

      <ArtifactViewerDialog />
    </aside>
  );
}
