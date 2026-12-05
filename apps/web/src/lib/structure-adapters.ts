import type { DepartmentNode, DivisionNode, PageNode, StructureNode } from "./navigation";

/** Flatten a recursive page tree for path lookups. */
export function flattenStructureNodes(nodes: StructureNode[]): StructureNode[] {
  const out: StructureNode[] = [];
  const walk = (list: StructureNode[]) => {
    for (const n of list) {
      out.push(n);
      walk(n.children);
    }
  };
  walk(nodes);
  return out;
}

function pageIdFromNode(node: StructureNode, parent: StructureNode): string {
  const prefix = `${parent.id}-`;
  if (node.id.startsWith(prefix)) return node.id.slice(prefix.length);
  return node.segment || node.id;
}

/**
 * Bridge adapter: recursive pages -> legacy department/division/pages shape so
 * routing and sidebar keep working during the transition.
 *
 * Leaf children of a department (Welcome, Plants, …) become divisions with only
 * a synthetic index page. Use {@link isLeafDivision} in the sidebar so those
 * render as a single page row instead of Division → same-named page.
 */
export function nodesToLegacyDepartments(nodes: StructureNode[]): DepartmentNode[] {
  return nodes.map((top) => ({
    id: top.id,
    label: top.label,
    icon: top.icon,
    basePath: top.path,
    builtIn: top.builtIn,
    sortOrder: top.sortOrder,
    divisions: top.children.map((div) => divisionFromNode(div, top)),
  }));
}

/**
 * True when this legacy division is really a leaf page under a department:
 * only the synthetic index route, no real child pages.
 */
export function isLeafDivision(division: DivisionNode): boolean {
  if (division.pages.length !== 1) return false;
  const only = division.pages[0];
  return only.segment === "" || only.id === "index";
}

/**
 * Flatten division descendants into page routes. Nested StructureNode children
 * (plugin groups under a plugin root) become multi-segment paths so
 * `/you/trading/plugin/child` resolves under the trading division.
 */
function pagesFromDescendants(
  node: StructureNode,
  divisionRoot: StructureNode,
  segmentPrefix: string[],
  sortBase: number
): PageNode[] {
  const out: PageNode[] = [];
  node.children.forEach((child, idx) => {
    const segs = [...segmentPrefix, child.segment].filter(Boolean);
    out.push({
      id: pageIdFromNode(child, divisionRoot),
      label: child.label,
      icon: child.icon,
      segment: segs.join("/"),
      kind: child.kind,
      objectType: child.objectType,
      builtIn: child.builtIn,
      sortOrder: child.sortOrder ?? sortBase + idx + 1,
    });
    out.push(
      ...pagesFromDescendants(child, divisionRoot, segs, sortBase + (idx + 1) * 100)
    );
  });
  return out;
}

function divisionFromNode(node: StructureNode, dept: StructureNode): DivisionNode {
  const indexPage: PageNode = {
    id: "index",
    label: node.label,
    icon: node.icon,
    segment: "",
    kind: node.kind,
    objectType: node.objectType,
    builtIn: node.builtIn,
    sortOrder: 0,
  };
  const subPages = pagesFromDescendants(node, node, [], 0);

  return {
    id: node.segment,
    departmentId: dept.id,
    label: node.label,
    icon: node.icon,
    basePath: node.path,
    rightSidebar: node.rightSidebar,
    builtIn: node.builtIn,
    sortOrder: node.sortOrder,
    pages: [indexPage, ...subPages],
  };
}

export function nodeFromPath(
  pathname: string,
  nodes: StructureNode[]
): StructureNode | undefined {
  const flat = flattenStructureNodes(nodes);
  const path =
    !pathname || pathname === "/"
      ? "/"
      : pathname.endsWith("/") && pathname.length > 1
        ? pathname.slice(0, -1)
        : pathname;
  const sorted = [...flat].sort((a, b) => b.path.length - a.path.length);
  for (const n of sorted) {
    const base = n.path.replace(/\/$/, "") || "/";
    if (path === base || (base !== "/" && path.startsWith(`${base}/`))) return n;
  }
  return flat[0];
}

export function resolveRightSidebar(
  node: StructureNode | undefined,
  allNodes: StructureNode[]
): string | null {
  if (!node) return null;
  const byId = new Map(allNodes.map((n) => [n.id, n]));
  let current: StructureNode | undefined = node;
  while (current) {
    if (current.rightSidebar) return current.rightSidebar;
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return null;
}

export function firstNavigableChild(node: StructureNode): string {
  if (node.children.length === 0) return node.path;
  return firstNavigableChild(node.children[0]);
}
