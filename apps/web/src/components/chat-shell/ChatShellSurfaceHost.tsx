import { lazy, Suspense, useCallback, useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Spinner } from "@/components/ui/spinner";
import { NotificationsList } from "@/components/NotificationsList";
import { BenchmarksPanel } from "@/components/intelligence/BenchmarksPanel";
import { CalendarBoard } from "@/components/intelligence/calendar/CalendarBoard";
import { KnowledgePanel } from "@/pages/intelligence-flow/KnowledgePanel";
import { canvasStageForSurfaceTab } from "@/lib/canvas-stage-surfaces";
import {
  DASHBOARD_SURFACE_EVENT,
  GRAPH_FLOATING_SURFACES,
  resolveFloatingSurface,
  type GraphFloatingSurface,
  type ShellSurfaceDetail,
} from "@/lib/graph-floating-surfaces";
import { listenForPublicResourceOpen } from "@/lib/guide-ui-action";
import { useIntelligence } from "@/lib/intelligence-context";
import { HOME_PATH } from "@/lib/navigation";
import { resolveShellDeepLink } from "@/lib/shell-resources";
import { useTenant } from "@/lib/tenant-context";
import { canOpenProductSurface } from "@/lib/visitor-capabilities";
import { AdminContent } from "@/pages/Admin";
import { AgentsContent } from "@/pages/Agents";
import { AutomationsPanel } from "@/pages/Automations";
import { ContactsContent } from "@/pages/ContactsFlow";
import { MarketplaceContent } from "@/pages/Marketplace";
import { ReleasesContent } from "@/pages/ReleaseSubmissionsPage";
import { SettingsContent } from "@/pages/Settings";
import { SharedContent } from "@/pages/Shared";
import { TasksContent } from "@/pages/UserTasks";
import { UsersContent } from "@/pages/Users";
import Vault from "@/pages/Vault";
import { WikiContent } from "@/pages/Wiki";
import { NotebooksContent } from "@/pages/Notebooks";
import Bank from "@/pages/Bank";
import { useChatShellChrome } from "./chat-shell-chrome-context";
import { useOptionalCollaborationCanvas } from "./collaboration-canvas-context";

const CodingWorkspacePage = lazy(
  () => import("@/pages/coding/CodingWorkspacePage")
);
const BrowserStagePage = lazy(
  () => import("@/pages/browser/BrowserStagePage")
);
const RecordListPage = lazy(
  () => import("@/pages/records/RecordListPage").then((m) => ({ default: m.RecordListPage }))
);

const PAGE_DRAWER_KINDS = new Set(["app", "dashboard", "public-resource"]);

function SurfaceFallback({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
      <Spinner />
      <span>Loading {label}…</span>
    </div>
  );
}

function SurfaceBody({
  tab,
  personaAgentId,
}: {
  tab: string;
  personaAgentId: string | null;
}) {
  switch (tab) {
    case "platform-vault":
    case "api-keys":
    case "personal-vault":
      return <Vault mode="user" embedded />;
    case "admin":
    case "inference-supply":
      return <AdminContent embedded />;
    case "wiki":
      return <WikiContent embedded />;
    case "notebooks":
      return <NotebooksContent embedded />;
    case "settings":
      return <SettingsContent embedded />;
    case "shared":
      return <SharedContent embedded />;
    case "marketplace":
      return <MarketplaceContent embedded />;
    case "workflows":
    case "hooks":
    case "schedules":
    case "events":
      return (
        <AutomationsPanel
          agentId={personaAgentId ?? undefined}
          showEvents
          initialTab={
            tab as "workflows" | "hooks" | "schedules" | "events"
          }
        />
      );
    case "benchmarks":
      return <BenchmarksPanel agentId={personaAgentId ?? undefined} />;
    case "knowledge":
      return <KnowledgePanel agentId={personaAgentId ?? undefined} />;
    case "write":
      return (
        <Suspense fallback={<SurfaceFallback label="Write" />}>
          <CodingWorkspacePage embedded />
        </Suspense>
      );
    case "browser":
      return (
        <Suspense fallback={<SurfaceFallback label="Browser" />}>
          <BrowserStagePage embedded />
        </Suspense>
      );
    case "releases":
      return <ReleasesContent embedded />;
    case "agents":
      return <AgentsContent />;
    case "users":
      return <UsersContent />;
    case "tasks":
      return <TasksContent embedded />;
    case "contacts":
      return <ContactsContent />;
    case "records":
      return (
        <Suspense fallback={<SurfaceFallback label="Records" />}>
          <RecordListPage objectType="StructureNode" />
        </Suspense>
      );
    case "calendar":
      return <CalendarBoard scope={{ kind: "user" }} />;
    case "bank":
      return <Bank embedded />;
    case "notifications":
      return <NotificationsList />;
    default:
      return (
        <p className="p-4 text-sm text-muted-foreground">
          This surface is not available in chat yet.
        </p>
      );
  }
}

/** App body for the unified shell drawer. */
export function ChatShellAppBody({
  surface,
}: {
  surface: GraphFloatingSurface;
}) {
  const { user } = useTenant();
  const personaAgentId = user?.id ? `user-${user.id}` : null;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-5 py-4">
      <SurfaceBody tab={surface.tab} personaAgentId={personaAgentId} />
    </div>
  );
}

/**
 * Listens for Apps / deep links / godmode:open-* and routes them into the
 * unified shell drawer (not a stacked sheet over canvas/context).
 */
export function ChatShellSurfaceHost() {
  const { authenticated, user } = useTenant();
  const { chatTarget, dmConversations, setChatTarget } = useIntelligence();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    drawer,
    openAppDrawer,
    openAgentDrawer,
    openConversationMembersDrawer,
    openDashboardDrawer,
    openPublicResourceDrawer,
  } = useChatShellChrome();
  const canvasApi = useOptionalCollaborationCanvas();
  const prevKind = useRef(drawer?.kind ?? null);
  const suppressDeepLinkSearch = useRef<string | null>(null);
  const lastMembersConversationId = useRef<string | null>(null);

  const clearAppParams = useCallback(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("vault");
        next.delete("sub");
        next.delete("tab");
        next.delete("resource");
        next.delete("page");
        next.delete("agent");
        return next;
      },
      { replace: true }
    );
  }, [setSearchParams]);

  const openSurface = useCallback(
    (next: GraphFloatingSurface, detail?: ShellSurfaceDetail) => {
      if (!authenticated || !canOpenProductSurface(user)) {
        toast.message(`Sign in to open ${next.authLabel}`);
        navigate("/?auth=1");
        return;
      }

      const canvasStage =
        canvasApi != null ? canvasStageForSurfaceTab(next.tab) : null;
      const params = new URLSearchParams(searchParams);
      const mergedDetail: ShellSurfaceDetail = {
        ...next.detail,
        ...detail,
      };
      // Surface params must describe the surface being opened. Leaving a
      // previous surface's tab or vault in the URL makes the deep-link effect
      // reopen the old drawer when switching between Directory rows.
      params.delete("vault");
      params.delete("sub");
      params.delete("tab");

      // Notifications are a transient drawer overlay. Keeping a tab param
      // would reopen them after the drawer restores the previous surface.
      // Canvas stages also omit tab= so deep links do not reopen the Apps page.
      if (next.tab !== "notifications" && !canvasStage) {
        params.set("tab", next.tab);

        const vault =
          mergedDetail.vault?.trim() || (mergedDetail.sub ? "inference" : null);
        if (vault) {
          params.set("vault", vault);
          if (vault === "inference") {
            params.set("sub", mergedDetail.sub?.trim() || "subscriptions");
          }
        }
        const detailTab = mergedDetail.tab?.trim();
        if (detailTab) params.set("tab", detailTab);
      }

      const nextSearch = params.toString();
      suppressDeepLinkSearch.current = nextSearch;
      const path = window.location.pathname;
      const onHome = path === HOME_PATH || path === "/";
      if (!onHome) {
        navigate(
          {
            pathname: HOME_PATH,
            search: nextSearch ? `?${nextSearch}` : "",
          },
          { replace: path === next.path }
        );
      } else if (nextSearch !== searchParams.toString()) {
        setSearchParams(params, { replace: true });
      }

      if (canvasStage && canvasApi) {
        canvasApi.openCanvas({
          kind: canvasStage.kind,
          title: canvasStage.title,
          sessionId: mergedDetail.sessionId ?? null,
        });
        return;
      }

      openAppDrawer(next, { transient: next.tab === "notifications" });
    },
    [
      authenticated,
      canvasApi,
      navigate,
      openAppDrawer,
      searchParams,
      setSearchParams,
      user,
    ]
  );

  const openDashboardSurface = useCallback(() => {
    if (!authenticated || !canOpenProductSurface(user)) {
      toast.message("Sign in to open Dashboard");
      navigate("/?auth=1");
      return;
    }
    const params = new URLSearchParams(searchParams);
    for (const key of [
      "vault",
      "sub",
      "tab",
      "resource",
      "page",
      "agent",
    ]) {
      params.delete(key);
    }
    const nextSearch = params.toString();
    const path = window.location.pathname;
    const onHome = path === HOME_PATH || path === "/";
    suppressDeepLinkSearch.current = onHome ? nextSearch : "";
    if (!onHome) {
      navigate({ pathname: HOME_PATH, search: "" }, { replace: true });
    } else if (nextSearch !== searchParams.toString()) {
      setSearchParams(params, { replace: true });
    }
    openDashboardDrawer();
  }, [
    authenticated,
    navigate,
    openDashboardDrawer,
    searchParams,
    setSearchParams,
    user,
  ]);

  useEffect(() => {
    const handlers: Array<{ event: string; fn: EventListener }> = [];
    const events = [
      ...GRAPH_FLOATING_SURFACES.map((s) => s.event),
      "godmode:open-coding",
    ];
    for (const event of events) {
      const entry = resolveFloatingSurface({ event });
      if (!entry) continue;
      const fn: EventListener = (ev) => {
        const detail = (ev as CustomEvent<ShellSurfaceDetail>).detail;
        openSurface(entry, detail);
      };
      window.addEventListener(event, fn);
      handlers.push({ event, fn });
    }
    const stopPublicResource = listenForPublicResourceOpen(
      openPublicResourceDrawer
    );
    window.addEventListener(DASHBOARD_SURFACE_EVENT, openDashboardSurface);
    return () => {
      stopPublicResource();
      for (const h of handlers) {
        window.removeEventListener(h.event, h.fn);
      }
      window.removeEventListener(DASHBOARD_SURFACE_EVENT, openDashboardSurface);
    };
  }, [openDashboardSurface, openPublicResourceDrawer, openSurface]);

  useEffect(() => {
    if (drawer?.kind === "app") return;
    const vault = searchParams.get("vault");
    if (!vault) return;
    const platform = GRAPH_FLOATING_SURFACES.find(
      (s) => s.tab === "platform-vault"
    );
    if (!platform) return;
    openSurface(platform, {
      vault,
      sub: searchParams.get("sub"),
      tab: null,
    });
  }, [drawer?.kind, openSurface, searchParams]);

  useEffect(() => {
    const expectedSearch = suppressDeepLinkSearch.current;
    if (expectedSearch !== null) {
      if (searchParams.toString() === expectedSearch) {
        suppressDeepLinkSearch.current = null;
      }
      return;
    }
    if (searchParams.has("vault")) return;
    const deepLink = resolveShellDeepLink(searchParams);
    if (!deepLink) return;

    if (deepLink.kind === "public-resource") {
      if (
        drawer?.kind === "public-resource" &&
        drawer.resourceId === deepLink.resourceId
      ) {
        return;
      }
      openPublicResourceDrawer(deepLink.resourceId);
      return;
    }

    if (!authenticated || !canOpenProductSurface(user)) return;

    if (deepLink.kind === "dashboard") {
      if (drawer?.kind !== "dashboard") openDashboardDrawer();
      return;
    }
    if (deepLink.kind === "agent") {
      if (
        chatTarget.kind === "agent" &&
        chatTarget.agentId === deepLink.agentId
      ) {
        return;
      }
      setChatTarget({ kind: "agent", agentId: deepLink.agentId });
      openAgentDrawer(deepLink.agentId);
      return;
    }
    if (
      drawer?.kind === "app" &&
      drawer.app.surface.tab === deepLink.surface.tab
    ) {
      return;
    }
    openSurface(deepLink.surface, deepLink.detail);
  }, [
    authenticated,
    chatTarget,
    drawer,
    openAgentDrawer,
    openDashboardDrawer,
    openPublicResourceDrawer,
    openSurface,
    searchParams,
    setChatTarget,
    user,
  ]);

  // Selecting a channel or DM shows its members in the dynamic drawer tab.
  // Track the target so tab switches inside the drawer do not reopen it.
  useEffect(() => {
    if (!authenticated || !canOpenProductSurface(user)) {
      lastMembersConversationId.current = null;
      return;
    }
    if (chatTarget.kind !== "conversation") {
      lastMembersConversationId.current = null;
      return;
    }
    const conversationId = chatTarget.conversationId;
    if (lastMembersConversationId.current === conversationId) return;
    lastMembersConversationId.current = conversationId;
    const conversation = dmConversations.find(
      (item) => item.id === conversationId
    );
    openConversationMembersDrawer(conversationId, {
      label: conversation?.displayTitle?.trim() || "Members",
    });
  }, [
    authenticated,
    chatTarget,
    dmConversations,
    openConversationMembersDrawer,
    user,
  ]);

  // Leaving an app or resource drawer clears deep-link params; leaving canvas
  // marks it closed.
  useEffect(() => {
    const prev = prevKind.current;
    const next = drawer?.kind ?? null;
    prevKind.current = next;
    if (prev && PAGE_DRAWER_KINDS.has(prev) && !(next && PAGE_DRAWER_KINDS.has(next))) {
      clearAppParams();
    }
    if (prev === "canvas" && next !== "canvas" && canvasApi?.canvas.open) {
      canvasApi.closeCanvas();
    }
  }, [drawer?.kind, clearAppParams, canvasApi]);

  return null;
}

/** Open a chat-shell surface from a path, tab, or godmode:open-* event name. */
export function openChatShellSurface(input: {
  tab?: string;
  path?: string;
  event?: string;
  detail?: ShellSurfaceDetail;
}): boolean {
  const surface = resolveFloatingSurface(input);
  if (!surface) return false;
  window.dispatchEvent(
    new CustomEvent(surface.event, { detail: input.detail ?? {} })
  );
  return true;
}

/** Open Dashboard through the same deep-link reset used by product surfaces. */
export function openDashboardShellSurface(): boolean {
  window.dispatchEvent(new CustomEvent(DASHBOARD_SURFACE_EVENT));
  return true;
}
