/** Active tenant id persisted in the browser. */
export const TENANT_STORAGE_KEY = "godmode_active_tenant";
export const LEGACY_TENANT_STORAGE_KEY = "money_active_tenant";

export function readTenantId(): string | null {
  if (typeof localStorage === "undefined") return null;
  return (
    localStorage.getItem(TENANT_STORAGE_KEY) ??
    localStorage.getItem(LEGACY_TENANT_STORAGE_KEY)
  );
}

export function writeTenantId(tenantId: string): void {
  localStorage.setItem(TENANT_STORAGE_KEY, tenantId);
  localStorage.removeItem(LEGACY_TENANT_STORAGE_KEY);
}

/** Read a localStorage key, falling back to a legacy name. Writes use the new key only. */
export function readStorageKey(newKey: string, legacyKey?: string): string | null {
  if (typeof localStorage === "undefined") return null;
  const value = localStorage.getItem(newKey);
  if (value != null) return value;
  if (legacyKey) return localStorage.getItem(legacyKey);
  return null;
}

export function writeStorageKey(newKey: string, value: string, legacyKey?: string): void {
  localStorage.setItem(newKey, value);
  if (legacyKey) localStorage.removeItem(legacyKey);
}

/** GodMode Intelligence UI layout keys (migrated from moneyai.*). */
export const COMPOSER_WIDTH_KEY = "godmode.composerWidth";
export const PANEL_HEIGHT_KEY = "godmode.panelHeight";
export const PANEL_X_KEY = "godmode.panelX";
export const PANEL_Y_KEY = "godmode.panelY";
/** Bump with Social default geometry so stale tiny layouts are dropped once. */
export const PANEL_LAYOUT_GEN_KEY = "godmode.panelLayoutGen";
export const PANEL_TAB_KEY = "godmode.panelTab";
export const AGENTS_SECTION_KEY = "godmode.agentsSection";
export const ACTIVE_AGENT_KEY = "godmode.activeAgentId";
export const LEGACY_AGENTS_MODE_KEY = "godmode.agents.mode";

/** Focus-pair floating window scale (1.0 = default). */
export const FOCUS_WINDOW_SCALE_KEY = "godmode.focusWindowScale";
/** When true, chat + Information use centered focus tiling; when false, cascade offset. */
export const FOCUS_TILING_ENABLED_KEY = "godmode.focusTilingEnabled";

export const LEGACY_COMPOSER_WIDTH_KEY = "moneyai.composerWidth";
export const LEGACY_PANEL_HEIGHT_KEY = "moneyai.panelHeight";
export const LEGACY_PANEL_X_KEY = "moneyai.panelX";
export const LEGACY_PANEL_Y_KEY = "moneyai.panelY";
export const LEGACY_PANEL_TAB_KEY = "moneyai.panelTab";
export const LEGACY_AGENTS_SECTION_KEY = "moneyai.agentsSection";
export const LEGACY_ACTIVE_AGENT_KEY = "moneyai.activeAgentId";
export const LEGACY_AGENTS_MODE_KEY_OLD = "moneyai.agents.mode";

export const CALENDAR_VIEW_KEY = "godmode_calendar_view";
export const LEGACY_CALENDAR_VIEW_KEY = "money_calendar_view";

/** Task / project card detail Sheet width (px). */
export const TASK_SHEET_WIDTH_KEY = "godmode.tasks.sheetWidth";

export const BUILDER_POSITIONS_KEY = "godmode.builder.positions";
export const LEGACY_BUILDER_POSITIONS_KEY = "moneyai.builder.positions";

/** When true, confirm-gated agent tools auto-approve for the session (kill-switches still prompt). */
export const AUTO_ACCEPT_TOOLS_KEY = "godmode.autoAcceptTools";
export const CHAT_MODE_KEY = "godmode.chatMode";
export const TOOL_AUTONOMY_KEY = "godmode.toolAutonomy";
/** Passenger: Agent drives the GodMode shell while the User watches. */
export const PASSENGER_MODE_KEY = "godmode.passengerMode";

/**
 * When true, Intelligence may open floating windows (Vault, Wiki, …) while chatting.
 * Default on so orientation chat can show the surfaces it names.
 */
export const VISUAL_CHAT_KEY = "godmode.visualChat";

export function readVisualChatEnabled(): boolean {
  if (typeof localStorage === "undefined") return true;
  const raw = localStorage.getItem(VISUAL_CHAT_KEY);
  if (raw == null) return true;
  return raw !== "0" && raw !== "false";
}

export function writeVisualChatEnabled(enabled: boolean): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(VISUAL_CHAT_KEY, enabled ? "1" : "0");
}

/** HttpOnly cookie fallback for dev / embedded browsers that drop Set-Cookie on fetch. */
export const SESSION_TOKEN_KEY = "godmode_session_token";
export const LEGACY_SESSION_TOKEN_KEY = "money_session_token";

export function readSessionToken(): string | null {
  return readStorageKey(SESSION_TOKEN_KEY, LEGACY_SESSION_TOKEN_KEY);
}

export function writeSessionToken(token: string): void {
  writeStorageKey(SESSION_TOKEN_KEY, token, LEGACY_SESSION_TOKEN_KEY);
}

export function clearSessionToken(): void {
  if (typeof localStorage === "undefined") return;
  localStorage.removeItem(SESSION_TOKEN_KEY);
  localStorage.removeItem(LEGACY_SESSION_TOKEN_KEY);
}

export function clearActiveTenant(): void {
  if (typeof localStorage === "undefined") return;
  localStorage.removeItem(TENANT_STORAGE_KEY);
  localStorage.removeItem(LEGACY_TENANT_STORAGE_KEY);
}

/** @deprecated Prefer tenant-scoped helpers below; kept for migration reads. */
export const ONBOARDING_COMPLETED_KEY = "godmode.onboarding.completed";

function onboardingCompletedKey(tenantId?: string | null): string {
  const id = tenantId?.trim() || readTenantId();
  return id
    ? `godmode.onboarding.completed.${id}`
    : ONBOARDING_COMPLETED_KEY;
}

export function readOnboardingCompleted(tenantId?: string | null): boolean {
  const scoped = onboardingCompletedKey(tenantId);
  if (readStorageKey(scoped) === "1") return true;
  // Legacy browser-global flag (pre per-workspace onboarding).
  if (scoped !== ONBOARDING_COMPLETED_KEY && readStorageKey(ONBOARDING_COMPLETED_KEY) === "1") {
    return true;
  }
  return false;
}

export function writeOnboardingCompleted(tenantId?: string | null): void {
  writeStorageKey(onboardingCompletedKey(tenantId), "1");
}

export function clearOnboardingCompleted(tenantId?: string | null): void {
  if (typeof localStorage === "undefined") return;
  localStorage.removeItem(onboardingCompletedKey(tenantId));
  localStorage.removeItem(ONBOARDING_COMPLETED_KEY);
}

export function readMigratedKey(newKey: string, legacyKey: string): string | null {
  return readStorageKey(newKey, legacyKey);
}

export function writeMigratedKey(
  newKey: string,
  legacyKey: string,
  value: string
): void {
  writeStorageKey(newKey, value, legacyKey);
}
