/**
 * Systems‑1 toolSet packs: curated registry name lists for Auto turns.
 * Mid-turn `request_tools` can add more packs up to a cap.
 */

import type { ToolPolicy, ToolSet } from "./types.js";

export const TOOL_SETS: ToolSet[] = [
  "none",
  "light",
  "browser",
  "filesystem",
  "git",
  "coding",
  "vault",
  "notebook",
  "full",
];

export const REQUEST_TOOLS_NAME = "request_tools";

/** Max pack/name expansions via request_tools or known-miss per turn. */
export const MAX_TOOL_EXPAND_PER_TURN = 2;

const ASK_USER = ["ask_user_choice", "ask_user_secure"] as const;

const BROWSER = [
  "browser_session_create",
  "browser_session_list",
  "browser_session_close",
  "browser_navigate",
  "browser_click",
  "browser_type",
  "browser_select",
  "browser_screenshot",
  "browser_snapshot",
  "browser_session_pause",
  "browser_session_takeover",
  "browser_session_resume",
  // Capability awareness belongs in the common tools pack. Without these the
  // model cannot report a missing tool or start the build-that path.
  "report_capability_gap",
  "build_capability",
  "search_harness_library",
] as const;

const FILESYSTEM = [
  "read_file",
  "list_dir",
  "glob",
  "grep",
  "write_file",
  "edit_file",
  "delete_file",
] as const;

const GIT = [
  "git_status",
  "git_diff",
  "git_branch",
  "git_checkout",
  "git_add",
  "git_commit",
  "git_push",
  "git_clone",
  "github_pr_create",
  "github_fork_repo",
  "github_repo_create",
] as const;

const CODING = [
  ...FILESYSTEM,
  ...GIT,
  "run_terminal",
  "terminal_session_create",
  "terminal_session_list",
  "terminal_session_read",
  "terminal_session_write",
  "terminal_session_close",
  "codebase_search",
  "apply_patch",
  "read_diagnostics",
  "todo_write",
] as const;

const VAULT = [
  ...ASK_USER,
  "open_guide_surface",
  "remember",
] as const;

const NOTEBOOK = [
  ...ASK_USER,
  "list_notebook_sources",
  "read_granted_source",
  "search_notebook",
  "cite_sources",
  "write_notebook_note",
] as const;

const LIGHT = [...ASK_USER, ...BROWSER] as const;

/** Pack id → tool names (does not include request_tools). */
export const TOOL_PACK_NAMES: Record<Exclude<ToolSet, "none" | "full">, readonly string[]> =
  {
    light: LIGHT,
    browser: [...ASK_USER, ...BROWSER],
    filesystem: [...ASK_USER, ...FILESYSTEM],
    git: [...ASK_USER, ...GIT],
    coding: [...ASK_USER, ...CODING],
    vault: VAULT,
    notebook: NOTEBOOK,
  };

export function isToolSet(v: unknown): v is ToolSet {
  return typeof v === "string" && (TOOL_SETS as string[]).includes(v);
}

/** Coarse toolPolicy for compact prompt + legacy filters. */
export function toolPolicyFromToolSet(toolSet: ToolSet): ToolPolicy {
  if (toolSet === "none") return "none";
  if (toolSet === "full" || toolSet === "coding") return "full";
  return "light";
}

export function defaultToolSetForBand(
  band: string,
  hasTools?: boolean
): ToolSet {
  if (hasTools) return "browser";
  if (band === "hard") return "coding";
  if (band === "tools") return "browser";
  if (band === "trivial") return "none";
  return "none";
}

/**
 * Resolve advertised names for a toolSet.
 * `full` → null (no intersect; keep agent catalog).
 * `none` → [] (plus caller may still add nothing).
 */
export function namesForToolSet(toolSet: ToolSet): string[] | null {
  if (toolSet === "full") return null;
  if (toolSet === "none") return [];
  return [...TOOL_PACK_NAMES[toolSet]];
}

/** Names to advertise at turn start (pack ∪ request_tools when not none). */
export function initialAdvertisedToolNames(toolSet: ToolSet): string[] | null {
  if (toolSet === "full") return null;
  if (toolSet === "none") return [];
  const base = namesForToolSet(toolSet) ?? [];
  return [...new Set([...base, REQUEST_TOOLS_NAME])];
}

/** Expand packs into tool names. */
export function namesForPacks(packs: string[]): string[] {
  const out = new Set<string>();
  for (const p of packs) {
    if (!isToolSet(p) || p === "none" || p === "full") continue;
    for (const n of TOOL_PACK_NAMES[p]) out.add(n);
  }
  return [...out];
}

export function filterSchemasByToolSet<
  T extends { function: { name: string } },
>(schemas: T[], toolSet: ToolSet): T[] {
  const names = initialAdvertisedToolNames(toolSet);
  if (names == null) {
    // full: ensure request_tools is present for mid-turn expand
    const has = schemas.some((s) => s.function.name === REQUEST_TOOLS_NAME);
    if (has) return schemas;
    return schemas;
  }
  if (names.length === 0) return [];
  const allow = new Set(names);
  return schemas.filter((s) => allow.has(s.function.name));
}

/**
 * Merge expansion into current advertised set, capped by ceiling (agent-visible).
 * Returns newly added names.
 */
export function expandToolNames(opts: {
  current: string[];
  ceiling: string[] | null;
  packs?: string[];
  names?: string[];
}): { next: string[]; added: string[] } {
  const current = new Set(opts.current);
  const ceiling =
    opts.ceiling == null ? null : new Set(opts.ceiling);
  const candidates = new Set<string>([
    ...namesForPacks(opts.packs ?? []),
    ...(opts.names ?? []),
  ]);
  const added: string[] = [];
  for (const n of candidates) {
    if (current.has(n)) continue;
    if (ceiling && !ceiling.has(n) && n !== REQUEST_TOOLS_NAME) continue;
    current.add(n);
    added.push(n);
  }
  if (!current.has(REQUEST_TOOLS_NAME) && opts.current.includes(REQUEST_TOOLS_NAME)) {
    current.add(REQUEST_TOOLS_NAME);
  }
  return { next: [...current], added };
}
