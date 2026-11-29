import {
  floatingSurfaceForTab,
  type GraphFloatingSurface,
  type ShellSurfaceDetail,
} from "@/lib/graph-floating-surfaces";
import type { StructureNode } from "@/lib/navigation";
import { isPublicResourceId } from "@/lib/public-resources";

export type ShellResourceTarget =
  | { kind: "dashboard" }
  | { kind: "self-agent" }
  | { kind: "surface"; surface: GraphFloatingSurface }
  | { kind: "agent"; agentId: string };

export type ShellDeepLink =
  | { kind: "dashboard" }
  | {
      kind: "surface";
      surface: GraphFloatingSurface;
      detail?: ShellSurfaceDetail;
    }
  | { kind: "agent"; agentId: string }
  | { kind: "public-resource"; resourceId: string };

export type ShellResourceGroupKey =
  | "admin"
  | "person"
  | "agents"
  | "platform"
  | "marketplace"
  | "people"
  | "cloud"
  | "install"
  | "agent";

const SHELL_GROUP_ORDER: Record<ShellResourceGroupKey, number> = {
  admin: 0,
  person: 10,
  platform: 20,
  marketplace: 30,
  people: 40,
  agents: 50,
  cloud: 60,
  install: 70,
  agent: 80,
};

export interface ShellResourceGroup {
  key: ShellResourceGroupKey;
  /** Stable kernel owner identity for the section. */
  ownerKind: StructureNode["ownerKind"];
  ownerId: string | null;
  title: string;
  icon: string;
  nodes: StructureNode[];
  sortOrder: number;
}

/**
 * Built-in public marketing resources are the explicit system-owned exception.
 * They never appear in the signed-in owner tree.
 */
export function isPublicSiteOwner(node: StructureNode): boolean {
  return node.ownerKind === "system" && node.ownerId === "public-site";
}

/**
 * Resolve a shell deep link into one drawer action. Public resource links keep
 * priority so legacy marketing URLs still work for Visitors. Top-level `tab`
 * values map to surfaces; sub-tab values such as `seller` deliberately do not
 * collide with surface ids.
 */
export function resolveShellDeepLink(
  params: URLSearchParams
): ShellDeepLink | null {
  const resourceId = params.get("resource");
  if (resourceId && isPublicResourceId(resourceId)) {
    return { kind: "public-resource", resourceId };
  }
  if (params.get("page") === "dashboard") return { kind: "dashboard" };
  const agentId = params.get("agent")?.trim();
  if (agentId) return { kind: "agent", agentId };
  const tab = params.get("tab")?.trim();
  const surface = tab ? floatingSurfaceForTab(tab) : undefined;
  if (!surface) return null;
  const detail: ShellSurfaceDetail = {};
  const vault = params.get("vault");
  const sub = params.get("sub");
  if (vault) detail.vault = vault;
  if (sub) detail.sub = sub;
  if (
    vault &&
    (surface.tab === "platform-vault" ||
      surface.tab === "api-keys" ||
      surface.tab === "personal-vault")
  ) {
    detail.tab = null;
  }
  return Object.keys(detail).length > 0
    ? { kind: "surface", surface, detail }
    : { kind: "surface", surface };
}

/** Display label for a shell row. The stored persona label stays a sentinel. */
export function shellResourceLabel(
  node: StructureNode,
  homeLabel: string
): string {
  if (node.kind === "persona" && homeLabel) return `Digital ${homeLabel}`;
  return node.label;
}

export function shellResourceTarget(
  node: StructureNode
): ShellResourceTarget | null {
  if (node.kind === "dashboard") return { kind: "dashboard" };
  if (node.kind === "persona") return { kind: "self-agent" };
  if (node.kind === "chat" || node.kind === "agent") {
    const agentId =
      node.agentId?.trim() ||
      (node.ownerKind === "agent" ? node.ownerId?.trim() : null);
    if (agentId) return { kind: "agent", agentId };
  }
  const surface = floatingSurfaceForTab(node.kind);
  return surface ? { kind: "surface", surface } : null;
}

function titleForRoot(
  root: StructureNode,
  opts: BuildShellResourceGroupsOptions
): { title: string } {
  if (root.ownerKind === "person") {
    return { title: opts.homeLabel || root.label };
  }
  if (root.ownerKind === "system" && root.ownerId === "admin") {
    return { title: "Admin" };
  }
  if (root.id === "agents") {
    return { title: "Agents" };
  }
  if (root.id === "marketplace") {
    return { title: "Marketplace" };
  }
  if (root.ownerKind === "agent") {
    const ownerTitle =
      root.ownerId === "intelligence"
        ? "Intelligence"
        : root.ownerId ?? "Agent";
    return { title: root.id === "platform" ? "Platform" : ownerTitle };
  }
  if (root.id === "people") {
    return { title: "People" };
  }
  if (root.ownerKind === "system" && root.ownerId === "cloud") {
    return { title: "Cloud Chat" };
  }
  if (root.ownerKind === "system" && root.ownerId === "install") {
    return { title: "Local Chat" };
  }
  return { title: root.label };
}

export interface BuildShellResourceGroupsOptions {
  homeLabel: string;
  isAdmin: boolean;
  /** Plugin-contributed rows render under Marketplace, not their old owner. */
  hiddenNodeIds?: ReadonlySet<string>;
}

/** Keep only contributed branches, preserving their saved parent structure. */
export function filterShellNodeTree(
  nodes: StructureNode[],
  allowedIds: ReadonlySet<string>
): StructureNode[] {
  const walk = (list: StructureNode[]): StructureNode[] =>
    list.flatMap((node) => {
      if (!allowedIds.has(node.id)) return [];
      const children = walk(node.children);
      return [{ ...node, children }];
    });
  return walk(nodes);
}

/** Build a rooted forest from already-flattened nodes for a plugin subtree. */
export function buildContributionForest(
  flatNodes: StructureNode[],
  allowedIds: ReadonlySet<string>
): StructureNode[] {
  const allowed = flatNodes.filter((node) => allowedIds.has(node.id));
  const allowedIdSet = new Set(allowed.map((node) => node.id));
  return allowed
    .filter((node) => !node.parentId || !allowedIdSet.has(node.parentId))
    .map((node) => ({
      ...node,
      children: filterShellNodeTree(node.children, allowedIds),
    }));
}

export function collectShellNodeAgentIds(nodes: StructureNode[]): Set<string> {
  const ids = new Set<string>();
  const walk = (list: StructureNode[]) => {
    for (const node of list) {
      const agentId = node.agentId?.trim();
      if (agentId) ids.add(agentId);
      walk(node.children);
    }
  };
  walk(nodes);
  return ids;
}

/**
 * Convert the kernel-owned structure tree into owner sections for the Directory.
 * Cloud and install groups stay present even when they have no stored children;
 * channels are added dynamically by the sidebar.
 */
export function buildShellResourceGroups(
  nodes: StructureNode[],
  opts: BuildShellResourceGroupsOptions
): ShellResourceGroup[] {
  const groups: ShellResourceGroup[] = [];
  const byKey = new Map<ShellResourceGroupKey, ShellResourceGroup>();

  for (const root of nodes) {
    if (isPublicSiteOwner(root)) continue;
    if (root.ownerKind === "system" && root.ownerId === "admin" && !opts.isAdmin) {
      continue;
    }
    const { title } = titleForRoot(root, opts);
    const group: ShellResourceGroup = {
      key:
        root.ownerKind === "system" && root.ownerId === "admin"
          ? "admin"
          : root.id === "agents"
            ? "agents"
            : root.id === "marketplace"
              ? "marketplace"
              : root.id === "people"
                ? "people"
                : root.ownerKind === "person"
                  ? "person"
                  : root.ownerKind === "agent"
                    ? root.id === "platform"
                      ? "platform"
                      : "agent"
                    : root.ownerId === "cloud"
                      ? "cloud"
                      : "install",
      ownerKind: root.ownerKind,
      ownerId: root.ownerId,
      title,
      icon: root.icon || "folder",
      nodes: root.children.filter(
        (child) =>
          !isPublicSiteOwner(child) && !opts.hiddenNodeIds?.has(child.id)
      ),
      sortOrder: root.sortOrder,
    };

    // Legacy personal plugin roots can still be top-level owners. Show one
    // User section and keep the canonical You root's icon and ordering.
    const existing = byKey.get(group.key);
    if (group.key === "person" && existing) {
      if (root.id === "you") {
        existing.icon = group.icon;
        existing.sortOrder = group.sortOrder;
      }
      existing.nodes.push(...group.nodes);
      continue;
    }
    groups.push(group);
    byKey.set(group.key, group);
  }

  for (const group of groups) {
    group.nodes.sort(
      (a, b) =>
        Number(b.builtIn) - Number(a.builtIn) ||
        a.sortOrder - b.sortOrder ||
        a.label.localeCompare(b.label)
    );
  }

  return groups.sort(
    (a, b) =>
      SHELL_GROUP_ORDER[a.key] - SHELL_GROUP_ORDER[b.key] ||
      a.sortOrder - b.sortOrder ||
      a.title.localeCompare(b.title)
  );
}

/** Dashboard node used as the signed-in landing page. */
export function findDashboardNode(nodes: StructureNode[]): StructureNode | null {
  const walk = (list: StructureNode[]): StructureNode | null => {
    for (const node of list) {
      if (node.kind === "dashboard") return node;
      const nested = walk(node.children);
      if (nested) return nested;
    }
    return null;
  };
  return walk(nodes);
}
