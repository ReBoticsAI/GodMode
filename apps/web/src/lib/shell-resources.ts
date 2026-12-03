import {
  agentDrawerSectionForTab,
  type AgentDrawerSection,
} from "@/lib/agent-drawer-sections";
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
  | "agent";

const SHELL_GROUP_ORDER: Record<ShellResourceGroupKey, number> = {
  admin: 0,
  person: 10,
  platform: 20,
  marketplace: 30,
  people: 40,
  agents: 50,
  cloud: 60,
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

/** Row kinds that only group children and never render a page themselves. */
const SHELL_CONTAINER_KINDS = new Set(["folder", "department", "division"]);

/**
 * True when a Directory row maps to a structure page renderer rather than a
 * shell surface or agent. Plugin-owned rows (Welcome, record lists, tab groups)
 * use this path so they open inside the shell drawer.
 */
export function isShellStructurePage(node: StructureNode): boolean {
  if (node.kind === "canvas") return false;
  if (SHELL_CONTAINER_KINDS.has(node.kind)) return false;
  return shellResourceTarget(node) === null;
}

/**
 * Personal-home rows whose surface has a matching section in the persona's
 * Agent drawer. They navigate the Agent tab instead of creating a second
 * dynamic page tab beside it.
 */
export function personalAgentDrawerSection(
  node: StructureNode
): AgentDrawerSection | null {
  if (!node.id.startsWith("you-")) return null;
  const target = shellResourceTarget(node);
  if (target?.kind !== "surface") return null;
  return agentDrawerSectionForTab(target.surface.tab);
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
    return { title: "Plugins" };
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
    return { title: "Chat" };
  }
  if (root.ownerKind === "system" && root.ownerId === "install") {
    return { title: "Chat" };
  }
  return { title: root.label };
}

export interface BuildShellResourceGroupsOptions {
  homeLabel: string;
  isAdmin: boolean;
  /** Plugin-contributed rows render under Plugins, not their old owner. */
  hiddenNodeIds?: ReadonlySet<string>;
}

function visibleShellNodeTree(
  nodes: StructureNode[],
  hiddenNodeIds?: ReadonlySet<string>
): StructureNode[] {
  if (!hiddenNodeIds) return nodes;
  const walk = (list: StructureNode[]): StructureNode[] =>
    list.flatMap((node) => {
      const children = walk(node.children);
      if (hiddenNodeIds.has(node.id)) return children;
      return [{ ...node, children }];
    });
  return walk(nodes);
}

/**
 * Legacy plugin trees used Department and Division wrapper rows. The Directory
 * plugin row is now the wrapper, so collapse those containers and promote the
 * real page rows beneath them. Rows with a direct target stay as sections.
 */
export function buildPluginContributionSections(
  flatNodes: StructureNode[],
  allowedIds?: ReadonlySet<string>
): StructureNode[] {
  if (!allowedIds) return [];
  const allowed = new Set(
    flatNodes.filter((node) => allowedIds.has(node.id)).map((node) => node.id)
  );
  const childrenByParent = new Map<string | null, StructureNode[]>();
  for (const node of flatNodes) {
    if (!allowed.has(node.id)) continue;
    const parentId = node.parentId && allowed.has(node.parentId) ? node.parentId : null;
    const siblings = childrenByParent.get(parentId) ?? [];
    siblings.push(node);
    childrenByParent.set(parentId, siblings);
  }

  const sortNodes = (list: StructureNode[]) =>
    list.sort(
      (a, b) =>
        Number(b.builtIn) - Number(a.builtIn) ||
        a.sortOrder - b.sortOrder ||
        a.label.localeCompare(b.label)
    );

  const build = (parentId: string | null): StructureNode[] =>
    sortNodes(childrenByParent.get(parentId) ?? []).flatMap((node) => {
      const children = build(node.id);
      if (!shellResourceTarget(node) && children.length > 0) return children;
      return [{ ...node, children }];
    });

  return build(null);
}

export function collectShellNodeAgentIds(
  nodes: StructureNode[],
  allowedIds?: ReadonlySet<string>
): Set<string> {
  const ids = new Set<string>();
  const walk = (list: StructureNode[]) => {
    for (const node of list) {
      if (allowedIds && !allowedIds.has(node.id)) continue;
      const agentId = node.agentId?.trim();
      if (agentId) ids.add(agentId);
      walk(node.children);
    }
  };
  walk(nodes);
  return ids;
}

export interface AgentOwnedShellNodes {
  byAgent: Map<string, StructureNode[]>;
  unowned: StructureNode[];
}

/** Group structure pages by their durable agent owner for the Agents plane. */
export function groupShellNodesByAgentOwner(
  nodes: StructureNode[],
  agentIds: ReadonlySet<string>
): AgentOwnedShellNodes {
  const byAgent = new Map<string, StructureNode[]>();
  const unowned: StructureNode[] = [];
  for (const node of nodes) {
    const ownerId =
      node.agentId?.trim() ||
      (node.ownerKind === "agent" ? node.ownerId?.trim() || null : null);
    if (ownerId && agentIds.has(ownerId)) {
      const siblings = byAgent.get(ownerId) ?? [];
      siblings.push(node);
      byAgent.set(ownerId, siblings);
    } else {
      unowned.push(node);
    }
  }
  return { byAgent, unowned };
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
                    : "cloud",
      ownerKind: root.ownerKind,
      ownerId: root.ownerId,
      title,
      icon: root.icon || "folder",
      nodes: visibleShellNodeTree(root.children, opts.hiddenNodeIds).filter(
        (child) => !isPublicSiteOwner(child)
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
    // Local Chat is folded into Chat in the Directory.
    if (group.key === "cloud" && existing) {
      existing.nodes.push(...group.nodes);
      continue;
    }
    groups.push(group);
    byKey.set(group.key, group);
  }

  for (const group of groups) {
    if (group.key === "platform") {
      const settingsIdx = group.nodes.findIndex(
        (node) => node.id === "platform-settings" || node.kind === "settings"
      );
      if (settingsIdx >= 0) {
        const settings = group.nodes[settingsIdx];
        const nestedKinds = new Set(["records", "shared"]);
        const nested: StructureNode[] = [];
        const topLevel: StructureNode[] = [];
        for (const node of group.nodes) {
          if (nestedKinds.has(node.kind) && node.id !== settings.id) {
            nested.push(node);
          } else {
            topLevel.push(node);
          }
        }
        if (nested.length > 0) {
          const nextSettings: StructureNode = {
            ...settings,
            children: [...settings.children, ...nested].sort(
              (a, b) =>
                Number(b.builtIn) - Number(a.builtIn) ||
                a.sortOrder - b.sortOrder ||
                a.label.localeCompare(b.label)
            ),
          };
          group.nodes = topLevel.map((node) =>
            node.id === settings.id ? nextSettings : node
          );
        } else {
          group.nodes = topLevel;
        }
      }
    }

    if (group.key === "person") {
      const rank = (node: StructureNode): number => {
        if (node.kind === "dashboard") return 0;
        if (node.kind === "calendar") return 10;
        if (node.kind === "tasks") return 20;
        if (node.kind === "contacts") return 30;
        if (node.kind === "personal-vault" || node.kind === "vault") return 40;
        if (node.kind === "notebooks" || node.kind === "notebook") return 45;
        if (node.kind === "canvas") return 50;
        if (node.kind === "persona") return 1000;
        return 500 + node.sortOrder;
      };
      group.nodes.sort(
        (a, b) =>
          rank(a) - rank(b) ||
          Number(b.builtIn) - Number(a.builtIn) ||
          a.sortOrder - b.sortOrder ||
          a.label.localeCompare(b.label)
      );
      continue;
    }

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
