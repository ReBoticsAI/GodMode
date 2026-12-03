/**
 * Product surfaces that open in the chat shell drawer instead of taking over
 * the route. Deep links dispatch godmode:open-* events;
 * ChatShellSurfaceHost routes them into the unified drawer.
 */

import {
  ADMIN_NODE_ID,
  ADMIN_PATH,
  AGENTS_PATH,
  BANK_PATH,
  BENCHMARKS_PATH,
  CALENDAR_PATH,
  BROWSER_PATH,
  CODING_PATH,
  CONTACTS_PATH,
  EVENTS_PATH,
  HOOKS_PATH,
  KNOWLEDGE_PATH,
  MARKETPLACE_PATH,
  NOTEBOOKS_NODE_ID,
  NOTEBOOKS_PATH,
  NOTIFICATIONS_PATH,
  RECORDS_PATH,
  RELEASES_PATH,
  SCHEDULES_PATH,
  SETTINGS_PATH,
  SHARED_PATH,
  TASKS_PATH,
  USERS_PATH,
  VAULT_NODE_ID,
  VAULT_PATH,
  WIKI_NODE_ID,
  WIKI_PATH,
  WORKFLOWS_PATH,
} from "@/lib/navigation";

export type ShellSurfaceDetail = {
  vault?: string | null;
  sub?: string | null;
  tab?: string | null;
  /** Live Browser / Computer session when opening a Canvas stage. */
  sessionId?: string | null;
};

/** Old ids still arrive through deep links, Graph CTAs, and guide actions. */
const LEGACY_SURFACE_TAB_ALIASES: Record<string, string> = {
  coding: "write",
};
const LEGACY_SURFACE_EVENT_ALIASES: Record<string, string> = {
  "godmode:open-coding": "godmode:open-write",
};

export type GraphFloatingSurface = {
  /** Shell surface id. Formerly the Graph Information panel tab id. */
  tab: string;
  /** Architecture catalog node to select (optional for Contacts). */
  nodeId: string | null;
  /** CustomEvent name. */
  event: `godmode:open-${string}`;
  /** Index route that redirects into the shell drawer. */
  path: string;
  /** Toast when unsigned-in. */
  authLabel: string;
  /** Default surface detail applied when opened from a Directory node. */
  detail?: ShellSurfaceDetail;
};

/** Event used by the header bell and notification toasts to open the drawer. */
export const NOTIFICATIONS_SURFACE_EVENT = "godmode:open-notifications" as const;

/** Dashboard is a drawer occupant, but still needs deep-link params cleared. */
export const DASHBOARD_SURFACE_EVENT = "godmode:open-dashboard" as const;

/** Kernel-backed shell surfaces opened from Directory rows and deep links. */
export const GRAPH_FLOATING_SURFACES: readonly GraphFloatingSurface[] = [
  {
    tab: "platform-vault",
    nodeId: VAULT_NODE_ID,
    event: "godmode:open-platform-vault",
    path: VAULT_PATH,
    authLabel: "Vault",
    detail: { tab: "cloud" },
  },
  {
    tab: "api-keys",
    nodeId: VAULT_NODE_ID,
    event: "godmode:open-api-keys",
    path: VAULT_PATH,
    authLabel: "Vault API keys",
    detail: { tab: "inference", sub: "api-keys" },
  },
  {
    tab: "admin",
    nodeId: ADMIN_NODE_ID,
    event: "godmode:open-admin",
    path: ADMIN_PATH,
    authLabel: "Admin",
  },
  {
    tab: "inference-supply",
    nodeId: ADMIN_NODE_ID,
    event: "godmode:open-inference-supply",
    path: ADMIN_PATH,
    authLabel: "Inference supply",
    detail: { tab: "inference" },
  },
  {
    tab: "wiki",
    nodeId: WIKI_NODE_ID,
    event: "godmode:open-wiki",
    path: WIKI_PATH,
    authLabel: "Wiki",
  },
  {
    tab: "personal-vault",
    nodeId: VAULT_NODE_ID,
    event: "godmode:open-personal-vault",
    path: VAULT_PATH,
    authLabel: "Vault",
  },
  {
    tab: "notebooks",
    nodeId: NOTEBOOKS_NODE_ID,
    event: "godmode:open-notebooks",
    path: NOTEBOOKS_PATH,
    authLabel: "Notebooks",
  },
  {
    tab: "settings",
    nodeId: "hub:settings",
    event: "godmode:open-settings",
    path: SETTINGS_PATH,
    authLabel: "Settings",
  },
  {
    tab: "shared",
    nodeId: "hub:shared",
    event: "godmode:open-shared",
    path: SHARED_PATH,
    authLabel: "Shared",
  },
  {
    tab: "marketplace",
    nodeId: "hub:marketplace",
    event: "godmode:open-marketplace",
    path: MARKETPLACE_PATH,
    authLabel: "Marketplace",
  },
  {
    tab: "workflows",
    nodeId: "hub:workflows-digital",
    event: "godmode:open-workflows",
    path: WORKFLOWS_PATH,
    authLabel: "Workflows",
    detail: { tab: "workflows" },
  },
  {
    tab: "hooks",
    nodeId: "hub:hooks-digital",
    event: "godmode:open-hooks",
    path: HOOKS_PATH,
    authLabel: "Hooks",
    detail: { tab: "hooks" },
  },
  {
    tab: "schedules",
    nodeId: "hub:schedules-digital",
    event: "godmode:open-schedules",
    path: SCHEDULES_PATH,
    authLabel: "Schedules",
    detail: { tab: "schedules" },
  },
  {
    tab: "events",
    nodeId: "hub:events-digital",
    event: "godmode:open-events",
    path: EVENTS_PATH,
    authLabel: "Events",
    detail: { tab: "events" },
  },
  {
    tab: "benchmarks",
    nodeId: "hub:benchmarks-digital",
    event: "godmode:open-benchmarks",
    path: BENCHMARKS_PATH,
    authLabel: "Benchmarks",
  },
  {
    tab: "knowledge",
    nodeId: "hub:knowledge-digital",
    event: "godmode:open-knowledge",
    path: KNOWLEDGE_PATH,
    authLabel: "Knowledge",
  },
  {
    tab: "write",
    nodeId: "hub:coding",
    event: "godmode:open-write",
    path: CODING_PATH,
    authLabel: "Write",
  },
  {
    tab: "browser",
    nodeId: "hub:browser",
    event: "godmode:open-browser",
    path: BROWSER_PATH,
    authLabel: "Browser",
  },
  {
    tab: "releases",
    nodeId: "hub:releases",
    event: "godmode:open-releases",
    path: RELEASES_PATH,
    authLabel: "Releases",
  },
  {
    tab: "agents",
    nodeId: "hub:agents",
    event: "godmode:open-agents",
    path: AGENTS_PATH,
    authLabel: "Agents",
  },
  {
    tab: "users",
    nodeId: "hub:users",
    event: "godmode:open-users",
    path: USERS_PATH,
    authLabel: "Profile",
  },
  {
    tab: "tasks",
    nodeId: "hub:tasks-you",
    event: "godmode:open-tasks",
    path: TASKS_PATH,
    authLabel: "Tasks",
  },
  {
    tab: "contacts",
    nodeId: null,
    event: "godmode:open-contacts",
    path: CONTACTS_PATH,
    authLabel: "Contacts",
  },
  {
    tab: "records",
    nodeId: null,
    event: "godmode:open-records",
    path: RECORDS_PATH,
    authLabel: "Records",
  },
  {
    tab: "calendar",
    nodeId: "hub:calendar-you",
    event: "godmode:open-calendar",
    path: CALENDAR_PATH,
    authLabel: "Calendar",
  },
  {
    tab: "bank",
    nodeId: "hub:bank-you",
    event: "godmode:open-bank",
    path: BANK_PATH,
    authLabel: "Bank",
  },
  {
    tab: "notifications",
    nodeId: null,
    event: NOTIFICATIONS_SURFACE_EVENT,
    path: NOTIFICATIONS_PATH,
    authLabel: "Notifications",
  },
] as const;

/** Exact index paths that should not paint full AppRoutes (Graph stays visible). */
export const GRAPH_FLOATING_INDEX_PATHS: ReadonlySet<string> = new Set(
  GRAPH_FLOATING_SURFACES.map((s) => s.path)
);

export function isGraphFloatingIndexPath(pathname: string): boolean {
  return GRAPH_FLOATING_INDEX_PATHS.has(pathname);
}

export function floatingSurfaceForPath(
  pathname: string
): GraphFloatingSurface | undefined {
  return GRAPH_FLOATING_SURFACES.find((s) => s.path === pathname);
}

export function floatingSurfaceForTab(
  tab: string
): GraphFloatingSurface | undefined {
  const canonical = LEGACY_SURFACE_TAB_ALIASES[tab] ?? tab;
  return GRAPH_FLOATING_SURFACES.find((s) => s.tab === canonical);
}

export function floatingSurfaceForEvent(
  event: string
): GraphFloatingSurface | undefined {
  const canonical = LEGACY_SURFACE_EVENT_ALIASES[event] ?? event;
  return GRAPH_FLOATING_SURFACES.find((s) => s.event === canonical);
}

/** Resolve a floating surface from tab, index path, or godmode:open-* event. */
export function resolveFloatingSurface(input: {
  tab?: string;
  path?: string;
  event?: string;
}): GraphFloatingSurface | undefined {
  if (input.tab) return floatingSurfaceForTab(input.tab);
  if (input.event) return floatingSurfaceForEvent(input.event);
  if (input.path) {
    const pathOnly = input.path.split("?")[0] ?? input.path;
    const exact = floatingSurfaceForPath(pathOnly);
    if (exact) return exact;
    return GRAPH_FLOATING_SURFACES.find(
      (s) => input.path === s.path || input.path!.startsWith(`${s.path}?`)
    );
  }
  return undefined;
}

/**
 * Match a projection node id to a floating surface, including owner-sided
 * hubs (`hub:calendar-intelligence` → calendar surface catalogued as `-you`).
 */
export function floatingSurfaceForNodeId(
  nodeId: string
): GraphFloatingSurface | undefined {
  const exact = GRAPH_FLOATING_SURFACES.find((s) => s.nodeId === nodeId);
  if (exact) return exact;
  const match = nodeId.match(
    /^hub:([a-z0-9]+)-(you|intelligence|research|ops)$/
  );
  if (!match) return undefined;
  return GRAPH_FLOATING_SURFACES.find(
    (s) => s.nodeId === `hub:${match[1]}-you`
  );
}
