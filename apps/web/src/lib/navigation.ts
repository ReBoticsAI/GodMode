import type { GroupTabDef } from "./group-tab-definitions";

export type RightSidebarKind = string;

/** Recursive structure page node (single node type). */
export interface StructureNode {
  id: string;
  parentId: string | null;
  label: string;
  icon: string;
  segment: string;
  path: string;
  kind: string;
  objectType: string | null;
  rightSidebar: RightSidebarKind | null;
  agentId: string | null;
  ownerKind: "person" | "agent" | "system";
  ownerId: string | null;
  builtIn: boolean;
  sortOrder: number;
  tabs: GroupTabDef[] | null;
  children: StructureNode[];
}

/** @deprecated Legacy 3-level shape — derived from StructureNode tree via adapter. */
export interface PageNode {
  id: string;
  label: string;
  /** Icon name (kebab-case) — looked up via icon-lookup.tsx */
  icon: string;
  /** Segment after division basePath; empty string = division index route */
  segment: string;
  /** Renderer kind (`dashboard`, `routines`, ..., `placeholder`) */
  kind: string;
  objectType: string | null;
  builtIn: boolean;
  sortOrder: number;
}

export interface DivisionNode {
  id: string;
  departmentId: string;
  label: string;
  icon: string;
  basePath: string;
  rightSidebar: RightSidebarKind | null;
  builtIn: boolean;
  sortOrder: number;
  pages: PageNode[];
}

export interface DepartmentNode {
  id: string;
  label: string;
  icon: string;
  basePath: string;
  builtIn: boolean;
  sortOrder: number;
  divisions: DivisionNode[];
}

export const APP_NAME = "GodMode";
/** Display name for the platform's main AI assistant (distinct from APP_NAME). */
export const AI_NAME = "Intelligence";

export const HOME_PATH = "/home";

export const MARKETPLACE_PATH = "/marketplace";
export const SHARED_PATH = "/settings/shared";
export const STRUCTURE_SETTINGS_PATH = "/settings/structure";
export const SETTINGS_PATH = "/settings/platform";
/** Legacy Vault URL. Redirects into the unified Vault at `/vault`. */
export const PLATFORM_VAULT_PATH = "/settings/vault";
/** @deprecated Graph node kept for codex compatibility. Use VAULT_NODE_ID. */
export const PLATFORM_VAULT_NODE_ID = "hub:vault-platform";
/** @deprecated Prefer VAULT_PATH. */
export const USER_VAULT_PATH = "/vault";
export const ADMIN_PATH = "/settings/admin";
/** Graph architecture node for Admin (You child). */
export const ADMIN_NODE_ID = "hub:admin";
/** Graph architecture node for Hub Wiki (shared knowledge base). */
export const WIKI_NODE_ID = "hub:wiki";
/** Graph architecture node for the unified Vault (You child). */
export const PERSONAL_VAULT_NODE_ID = "hub:vault-you";
export const VAULT_NODE_ID = PERSONAL_VAULT_NODE_ID;
export const SETTINGS_NODE_ID = "hub:settings";
export const AGENTS_NODE_ID = "hub:agents";
export const USERS_NODE_ID = "hub:users";
export const SHARED_NODE_ID = "hub:shared";
export const MARKETPLACE_NODE_ID = "hub:marketplace";
export const STRUCTURE_NODE_ID = "hub:structure-you";
export const CODING_NODE_ID = "hub:coding";
export const RELEASES_NODE_ID = "hub:releases";
export const SUPPORT_NODE_ID = "hub:support";
export const TASKS_NODE_ID = "hub:tasks-you";
export const USERS_PATH = "/settings/users";
/** The contacts relationship graph (you ↔ everyone you collaborate with). */
export const CONTACTS_PATH = "/contacts";
export const AGENTS_PATH = "/agents";
export const BANK_PATH = "/bank";
/** Unified Vault (cloud, inference, integrations, wallets, marketplace, secrets). */
export const VAULT_PATH = "/vault";

export const VAULT_TABS = [
  "cloud",
  "inference",
  "integrations",
  "wallets",
  "marketplace",
  "secrets",
  "storage",
] as const;
export type VaultTab = (typeof VAULT_TABS)[number];

/** Unified Vault tabs. Storage stays under Settings → Storage. */
export const USER_VAULT_TABS = [
  "cloud",
  "inference",
  "integrations",
  "wallets",
  "marketplace",
  "secrets",
] as const satisfies readonly VaultTab[];

/** Agent-scoped Vault tabs. Inference and cloud stay on the user Vault. */
export const AGENT_VAULT_TABS = ["secrets", "wallets"] as const satisfies readonly VaultTab[];

export const SETTINGS_TABS = ["general", "storage"] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

export const PLATFORM_VAULT_SECTIONS = [
  "cloud",
  "inference",
  "secrets",
] as const;
export type PlatformVaultSection = (typeof PLATFORM_VAULT_SECTIONS)[number];

export const VAULT_INFERENCE_SUBTABS = [
  "godmode",
  "supported",
  "subscriptions",
  "api-keys",
  "search",
] as const;
export type VaultInferenceSub = (typeof VAULT_INFERENCE_SUBTABS)[number];

/** Map legacy Vault ?tab= values to the current tab IA. */
export function normalizeVaultTab(raw: string | null | undefined): VaultTab {
  if (raw === "search") return "inference";
  if (raw === "billing") return "cloud";
  // Bank dual-home used separate Accounts; Vault uses one Wallets & Accounts tab.
  if (raw === "accounts") return "wallets";
  // Legacy surface ids still arrive from old deep links and guide actions.
  if (raw === "platform-vault") return "cloud";
  if (raw === "api-keys") return "inference";
  if (raw === "personal-vault") return "integrations";
  if ((VAULT_TABS as readonly string[]).includes(raw ?? "")) {
    return raw as VaultTab;
  }
  return "integrations";
}

export function normalizeSettingsTab(
  raw: string | null | undefined
): SettingsTab {
  if ((SETTINGS_TABS as readonly string[]).includes(raw ?? "")) {
    return raw as SettingsTab;
  }
  return "general";
}

/** True when Settings URL still uses the retired Vault tab (redirect to Vault). */
export function isLegacySettingsVaultDeepLink(
  tab: string | null | undefined,
  vaultSection?: string | null
): boolean {
  return tab === "vault" || Boolean(vaultSection?.trim());
}

export function normalizePlatformVaultSection(
  raw: string | null | undefined
): PlatformVaultSection {
  if (raw === "secrets" || raw === "cloud") return raw;
  return "inference";
}

export function normalizeVaultInferenceSub(
  raw: string | null | undefined,
  tabRaw?: string | null
): VaultInferenceSub {
  // Legacy top-level Search and API keys tabs.
  if (tabRaw === "search") return "search";
  if (tabRaw === "api-keys") return "api-keys";
  if (tabRaw === "subscriptions") return "subscriptions";
  // Preferred BYOK renamed to Supported.
  if (raw === "optimized") return "supported";
  if ((VAULT_INFERENCE_SUBTABS as readonly string[]).includes(raw ?? "")) {
    return raw as VaultInferenceSub;
  }
  return "godmode";
}

/** Deep link into the unified Vault. Legacy callers pass inference sub-tabs. */
export function platformVaultHref(
  target: VaultInferenceSub | PlatformVaultSection | "inference" = "godmode"
): string {
  if (target === "cloud") {
    return `${VAULT_PATH}?tab=cloud`;
  }
  if (target === "secrets") {
    return `${VAULT_PATH}?tab=secrets`;
  }
  if (target === "inference") {
    return `${VAULT_PATH}?tab=inference&sub=godmode`;
  }
  return `${VAULT_PATH}?tab=inference&sub=${target}`;
}

/** Resolve retired Settings Vault URLs into the unified Vault. */
export function legacySettingsVaultHref(
  params: URLSearchParams
): string | null {
  const tab = params.get("tab");
  const vaultSection = params.get("vault");
  if (!isLegacySettingsVaultDeepLink(tab, vaultSection)) return null;
  const section = normalizePlatformVaultSection(vaultSection);
  if (section !== "inference") return platformVaultHref(section);
  const subRaw = params.get("sub")?.trim();
  const sub = normalizeVaultInferenceSub(subRaw || "subscriptions", tab);
  return platformVaultHref(sub);
}

/** @deprecated Prefer platformVaultHref. Same destination. */
export const platformVaultSettingsHref = platformVaultHref;

/** Deep link into Settings → Storage (usage + workspace data). */
export function settingsStorageHref(): string {
  return `${SETTINGS_PATH}?tab=storage`;
}

/** Deep link into Vault → Wallets & Accounts. */
export function userVaultWalletsHref(): string {
  return `${VAULT_PATH}?tab=wallets`;
}

/** Deep link into an Agent Vault tab. */
export function agentVaultHref(
  agentId: string,
  tab: (typeof AGENT_VAULT_TABS)[number] = "secrets"
): string {
  const id = agentId.trim();
  return `${VAULT_PATH}?agent=${encodeURIComponent(id)}&tab=${tab}`;
}

/** @deprecated Use BANK_PATH — kept for redirects */
export const HOLDINGS_PATH = "/holdings";
export const CALENDAR_PATH = "/calendar";
export const TASKS_PATH = "/tasks";
export const NOTIFICATIONS_PATH = "/notifications";
export const WIKI_PATH = "/wiki";
export const NOTEBOOKS_PATH = "/notebooks";
export const NOTEBOOKS_NODE_ID = "hub:notebooks-you";
export const CODING_PATH = "/coding";
export const BROWSER_PATH = "/browser";
export const RELEASES_PATH = "/releases";
export const RECORDS_PATH = "/records";
export const WORKFLOWS_PATH = "/workflows";
export const HOOKS_PATH = "/hooks";
export const SCHEDULES_PATH = "/schedules";
export const EVENTS_PATH = "/events";
export const BENCHMARKS_PATH = "/benchmarks";
export const KNOWLEDGE_PATH = "/knowledge";

/**
 * Routes that render standalone (no department/division chrome such as the
 * plugin right sidebar). Settings and Holdings
 * live in the sidebar footer outside the department tree.
 */
export function isChromelessPath(pathname: string): boolean {
  return (
    pathname.startsWith("/settings") ||
    pathname.startsWith(HOME_PATH) ||
    pathname.startsWith(AGENTS_PATH) ||
    pathname.startsWith(BANK_PATH) ||
    pathname.startsWith(VAULT_PATH) ||
    pathname.startsWith(HOLDINGS_PATH) ||
    pathname.startsWith(CALENDAR_PATH) ||
    pathname.startsWith(TASKS_PATH) ||
    pathname.startsWith(NOTIFICATIONS_PATH) ||
    pathname.startsWith(WIKI_PATH) ||
    pathname.startsWith(NOTEBOOKS_PATH) ||
    pathname.startsWith(CODING_PATH) ||
    pathname.startsWith(BROWSER_PATH) ||
    pathname.startsWith(RELEASES_PATH) ||
    pathname.startsWith(RECORDS_PATH) ||
    pathname.startsWith(WORKFLOWS_PATH) ||
    pathname.startsWith(HOOKS_PATH) ||
    pathname.startsWith(SCHEDULES_PATH) ||
    pathname.startsWith(EVENTS_PATH) ||
    pathname.startsWith(BENCHMARKS_PATH) ||
    pathname.startsWith(KNOWLEDGE_PATH) ||
    pathname.startsWith(CONTACTS_PATH) ||
    pathname.startsWith(MARKETPLACE_PATH)
  );
}

/** Breadcrumb segments for routes outside the department tree (wiki, home, …). */
export function chromelessHeaderSegments(pathname: string): string[] | null {
  if (!isChromelessPath(pathname)) return null;
  const norm =
    pathname.length > 1 && pathname.endsWith("/")
      ? pathname.slice(0, -1)
      : pathname;

  if (norm.startsWith(HOME_PATH)) return ["Home"];
  if (norm.startsWith(WIKI_PATH)) return ["Wiki"];
  if (norm.startsWith(NOTEBOOKS_PATH)) return ["Notebooks"];
  if (norm.startsWith(CODING_PATH)) return ["Coding"];
  if (norm.startsWith(BROWSER_PATH)) return ["Browser"];
  if (norm.startsWith(RELEASES_PATH)) return ["Releases"];
  if (norm.startsWith(RECORDS_PATH)) return ["Records"];
  if (norm.startsWith(WORKFLOWS_PATH)) return ["Workflows"];
  if (norm.startsWith(HOOKS_PATH)) return ["Hooks"];
  if (norm.startsWith(SCHEDULES_PATH)) return ["Schedules"];
  if (norm.startsWith(EVENTS_PATH)) return ["Events"];
  if (norm.startsWith(BENCHMARKS_PATH)) return ["Benchmarks"];
  if (norm.startsWith(KNOWLEDGE_PATH)) return ["Knowledge"];
  if (norm.startsWith(CALENDAR_PATH)) return ["Calendar"];
  if (norm.startsWith(TASKS_PATH)) return ["Tasks"];
  if (norm.startsWith(BANK_PATH) || norm.startsWith(HOLDINGS_PATH)) return ["Bank"];
  if (norm.startsWith(VAULT_PATH)) return ["Vault"];
  if (norm.startsWith(AGENTS_PATH)) return ["Agents"];
  if (norm.startsWith(NOTIFICATIONS_PATH)) return ["Notifications"];
  if (norm.startsWith(MARKETPLACE_PATH)) return ["Marketplace"];
  if (norm.startsWith(CONTACTS_PATH)) return ["Contacts"];
  if (norm.startsWith(ADMIN_PATH)) return ["Admin"];
  if (norm.startsWith(PLATFORM_VAULT_PATH)) return ["Vault"];
  if (norm.startsWith(STRUCTURE_SETTINGS_PATH)) return ["Settings", "Workspace template"];
  if (norm.startsWith(USERS_PATH)) return ["Profile"];
  if (norm.startsWith(SHARED_PATH)) return ["Settings", "Shared"];
  if (norm.startsWith("/settings")) return ["Settings"];
  return ["Platform"];
}

/** Full route for a page under a division. */
export function pageHref(division: DivisionNode, page: PageNode): string {
  const base = division.basePath.replace(/\/$/, "");
  if (!page.segment) return base || "/";
  return `${base}/${page.segment}`;
}

/** Default landing route for a division (its index page, else first page). */
export function defaultPathForDivision(division: DivisionNode): string {
  const page =
    division.pages.find((p) => p.segment === "") ?? division.pages[0];
  if (!page) return division.basePath;
  return pageHref(division, page);
}

/** Default landing route when switching to a department. */
export function defaultPathForDepartment(
  department: DepartmentNode
): string {
  const division = department.divisions[0];
  if (!division) return department.basePath;
  return defaultPathForDivision(division);
}

function normalizePath(pathname: string): string {
  if (!pathname || pathname === "/") return "/";
  return pathname.endsWith("/") && pathname.length > 1
    ? pathname.slice(0, -1)
    : pathname;
}

export function departmentFromPath(
  pathname: string,
  departments: DepartmentNode[]
): DepartmentNode | undefined {
  if (departments.length === 0) return undefined;
  const path = normalizePath(pathname);
  const sorted = [...departments].sort(
    (a, b) => b.basePath.length - a.basePath.length
  );
  for (const d of sorted) {
    const base = normalizePath(d.basePath);
    if (path === base || path.startsWith(`${base}/`)) return d;
  }
  return departments[0];
}

export function divisionFromPath(
  pathname: string,
  departments: DepartmentNode[]
): DivisionNode | undefined {
  const dept = departmentFromPath(pathname, departments);
  if (!dept) return undefined;
  const path = normalizePath(pathname);
  const sorted = [...dept.divisions].sort(
    (a, b) => b.basePath.length - a.basePath.length
  );
  for (const d of sorted) {
    const base = normalizePath(d.basePath);
    if (path === base || path.startsWith(`${base}/`)) return d;
  }
  return dept.divisions[0];
}
