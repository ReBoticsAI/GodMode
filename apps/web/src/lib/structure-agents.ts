import type { DepartmentNode, StructureNode } from "./navigation";
import { divisionFromPath } from "./navigation";
import {
  flattenStructureNodes,
  nodeFromPath,
  resolveRightSidebar,
} from "./structure-adapters";

function normalizePath(pathname: string): string {
  if (!pathname || pathname === "/") return "/";
  return pathname.endsWith("/") && pathname.length > 1
    ? pathname.slice(0, -1)
    : pathname;
}

/**
 * Returns the explicitly attached agent id for a route, if any.
 * Does not walk ancestors — only nodes with agentId set directly qualify.
 */
export function agentIdForPagePath(
  pathname: string,
  nodes: StructureNode[]
): string | null {
  const path = normalizePath(pathname);
  for (const node of flattenStructureNodes(nodes)) {
    if (normalizePath(node.path) === path && node.agentId) {
      return node.agentId;
    }
  }
  return null;
}

/**
 * Page agents that should auto-bind the Intelligence chat target on navigation.
 * Prefer an agent attached to the exact path, otherwise the nearest ancestor
 * with an agentId (so nested plugin pages still bind the parent agent).
 * Any plugin division with a right sidebar qualifies.
 */
export function autoChatAgentIdForPagePath(
  pathname: string,
  nodes: StructureNode[],
  departments: DepartmentNode[]
): string | null {
  const path = normalizePath(pathname);
  const flat = flattenStructureNodes(nodes);
  const exact = flat.find(
    (node) => normalizePath(node.path) === path && node.agentId?.trim()
  );
  const ancestor = flat
    .filter((node) => {
      const base = normalizePath(node.path);
      if (!node.agentId?.trim() || base === "/" || base === path) return false;
      return path === base || path.startsWith(`${base}/`);
    })
    .sort((a, b) => b.path.length - a.path.length)[0];
  const agentId = exact?.agentId?.trim() || ancestor?.agentId?.trim() || null;
  if (!agentId) return null;
  const structureSidebar = resolveRightSidebar(
    nodeFromPath(pathname, nodes),
    flat
  );
  const division = divisionFromPath(pathname, departments);
  if (!structureSidebar && !division?.rightSidebar) return null;
  return agentId;
}

/** Deterministic tenant-scoped user persona agent id. */
export function userAgentIdForUser(userId: string): string {
  return `user-${userId}`;
}

export function isUserAgentId(agentId: string): boolean {
  return agentId.startsWith("user-");
}
