import type { AppDatabase } from "../db.js";
import { getAgent } from "./agents/agents-db.js";
import {
  hasOtherPluginContribution,
  listPluginContributions,
  removePluginContribution,
} from "./plugin-contributions.js";
import {
  parseTabsJson,
  tabsJsonForKind,
  type GroupTabDef,
} from "./group-tab-definitions.js";

export interface StructureNode {
  id: string;
  parentId: string | null;
  label: string;
  icon: string;
  segment: string;
  path: string;
  kind: string;
  objectType: string | null;
  rightSidebar: string | null;
  agentId: string | null;
  /** Durable shell ownership: person, agent, or system. */
  ownerKind: "person" | "agent" | "system";
  /** Stable owner id; "self" resolves to the current signed-in person. */
  ownerId: string | null;
  builtIn: boolean;
  sortOrder: number;
  /** In-page tabs for group kinds (from tabs_json). */
  tabs: GroupTabDef[] | null;
  children: StructureNode[];
}

export interface StructureTree {
  nodes: StructureNode[];
}

/** @deprecated Legacy shape — use StructureTree.nodes */
export interface DepartmentRow {
  id: string;
  label: string;
  icon: string;
  basePath: string;
  builtIn: boolean;
  sortOrder: number;
  divisions: DivisionRow[];
}

/** @deprecated Legacy shape */
export interface DivisionRow {
  id: string;
  departmentId: string;
  label: string;
  icon: string;
  basePath: string;
  rightSidebar: string | null;
  builtIn: boolean;
  sortOrder: number;
  pages: PageRow[];
}

/** @deprecated Legacy shape */
export interface PageRow {
  id: string;
  divisionId: string;
  departmentId: string;
  label: string;
  icon: string;
  segment: string;
  pageKind: string;
  builtIn: boolean;
  sortOrder: number;
}

const SLUG_RE = /^[a-z][a-z0-9-]*$/;

/** Durable home for pages a person creates for their own persona. */
export const PERSON_RESOURCES_NODE_ID = "you-digital-resources";

/** Kernel agent id convention for a user's Digital You persona. */
export function personaAgentIdForUser(userId: string): string {
  return `user-${userId}`;
}

export function isValidSlug(value: unknown): value is string {
  return typeof value === "string" && SLUG_RE.test(value);
}

interface DbNode {
  id: string;
  parent_id: string | null;
  label: string;
  icon: string;
  segment: string;
  kind: string;
  object_type: string | null;
  right_sidebar: string | null;
  agent_id: string | null;
  owner_kind: string | null;
  owner_id: string | null;
  built_in: number;
  sort_order: number;
  tabs_json: string | null;
}

export class StructureError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const validIcon = (s: unknown): s is string =>
  typeof s === "string" && /^[a-z0-9-]+$/.test(s) && s.length <= 64;

function parseRightSidebar(raw: string | null): string | null {
  if (!raw || raw === "none") return null;
  return raw;
}

function normalizeRightSidebarInput(
  value: string | null | undefined
): string | null {
  if (value == null || value === "none" || value === "") return null;
  return String(value);
}

function normalizeOwnerKind(value: unknown): StructureNode["ownerKind"] {
  const kind = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (kind === "agent" || kind === "system") return kind;
  return "person";
}

function normalizeOwnerId(value: unknown): string | null {
  if (value == null) return null;
  const ownerId = String(value).trim();
  return ownerId || null;
}

function resolveNodeOwner(row: DbNode): {
  ownerKind: StructureNode["ownerKind"];
  ownerId: string | null;
} {
  const storedKind = normalizeOwnerKind(row.owner_kind);
  const storedId = normalizeOwnerId(row.owner_id);
  if (row.owner_kind != null && row.owner_kind !== "") {
    return { ownerKind: storedKind, ownerId: storedId };
  }
  if (row.agent_id?.trim()) {
    return { ownerKind: "agent", ownerId: row.agent_id.trim() };
  }
  return { ownerKind: "person", ownerId: "self" };
}

function computePath(
  node: DbNode,
  byId: Map<string, DbNode>
): string {
  const segments: string[] = [];
  let current: DbNode | undefined = node;
  while (current) {
    if (current.segment) segments.unshift(current.segment);
    current = current.parent_id
      ? byId.get(current.parent_id)
      : undefined;
  }
  return segments.length ? `/${segments.join("/")}` : "/";
}

function buildTree(rows: DbNode[]): StructureNode[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const childrenByParent = new Map<string | null, DbNode[]>();
  for (const row of rows) {
    const key = row.parent_id;
    const list = childrenByParent.get(key) ?? [];
    list.push(row);
    childrenByParent.set(key, list);
  }
  for (const list of childrenByParent.values()) {
    list.sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label));
  }

  const toNode = (row: DbNode): StructureNode => ({
    id: row.id,
    parentId: row.parent_id,
    label: row.label,
    icon: row.icon,
    segment: row.segment,
    path: computePath(row, byId),
    kind: row.kind,
    objectType: row.object_type,
    rightSidebar: parseRightSidebar(row.right_sidebar),
    agentId: row.agent_id,
    ...resolveNodeOwner(row),
    builtIn: row.built_in === 1,
    sortOrder: row.sort_order,
    tabs: parseTabsJson(row.tabs_json),
    children: (childrenByParent.get(row.id) ?? []).map(toNode),
  });

  return (childrenByParent.get(null) ?? []).map(toNode);
}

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

export function readStructure(db: AppDatabase): StructureTree {
  const rows = db
    .prepare(
      `SELECT id, parent_id, label, icon, segment, kind, object_type, right_sidebar, agent_id, owner_kind, owner_id, built_in, sort_order, tabs_json
       FROM structure_nodes ORDER BY sort_order, label`
    )
    .all() as DbNode[];
  return { nodes: buildTree(rows) };
}

export function resolveAgentForNode(
  db: AppDatabase,
  nodeId: string | null | undefined
): string {
  if (!nodeId) return "intelligence";
  const row = db
    .prepare(`SELECT agent_id FROM structure_nodes WHERE id=?`)
    .get(nodeId) as { agent_id: string | null } | undefined;
  return row?.agent_id?.trim() || "intelligence";
}

export function resolveRightSidebarForNode(
  db: AppDatabase,
  nodeId: string
): string | null {
  let current = db
    .prepare(`SELECT id, parent_id, right_sidebar FROM structure_nodes WHERE id=?`)
    .get(nodeId) as
    | { id: string; parent_id: string | null; right_sidebar: string | null }
    | undefined;
  while (current) {
    const rs = parseRightSidebar(current.right_sidebar);
    if (rs) return rs;
    current = current.parent_id
      ? (db
          .prepare(
            `SELECT id, parent_id, right_sidebar FROM structure_nodes WHERE id=?`
          )
          .get(current.parent_id) as typeof current)
      : undefined;
  }
  return null;
}

export function createNode(
  db: AppDatabase,
  input: {
    id: string;
    parentId?: string | null;
    label: string;
    icon: string;
    segment?: string;
    kind?: string;
    objectType?: string | null;
    rightSidebar?: string | null;
    ownerKind?: StructureNode["ownerKind"];
    ownerId?: string | null;
  }
): StructureNode {
  if (!isValidSlug(input.id)) {
    throw new StructureError(400, "id must be lowercase letters, digits, or hyphens");
  }
  if (typeof input.label !== "string" || input.label.trim().length === 0) {
    throw new StructureError(400, "label required");
  }
  if (!validIcon(input.icon)) throw new StructureError(400, "invalid icon");

  const parentId = input.parentId ?? null;
  if (parentId) {
    const parent = db
      .prepare(`SELECT id FROM structure_nodes WHERE id=?`)
      .get(parentId);
    if (!parent) throw new StructureError(404, "parent page not found");
  }

  const nodeId = parentId ? `${parentId}-${input.id}` : input.id;
  if (db.prepare(`SELECT id FROM structure_nodes WHERE id=?`).get(nodeId)) {
    throw new StructureError(409, "page already exists");
  }

  const segment =
    input.segment ??
    (parentId ? input.id : input.id);
  if (typeof segment !== "string" || !/^[a-z0-9-]*$/.test(segment)) {
    throw new StructureError(400, "invalid segment");
  }

  const kind = input.kind?.trim() || "placeholder";
  const rightSidebar = normalizeRightSidebarInput(input.rightSidebar);
  const ownerKind = normalizeOwnerKind(input.ownerKind ?? "person");
  const ownerId = normalizeOwnerId(input.ownerId) ?? "self";

  const sortOrder =
    ((db
      .prepare(
        `SELECT COALESCE(MAX(sort_order), -1) AS m FROM structure_nodes WHERE parent_id IS ?`
      )
      .get(parentId) as { m: number }).m ?? -1) + 1;

  db.prepare(
    `INSERT INTO structure_nodes
       (id, parent_id, label, icon, segment, kind, object_type, right_sidebar, agent_id, owner_kind, owner_id, built_in, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 0, ?)`
  ).run(
    nodeId,
    parentId,
    input.label.trim(),
    input.icon,
    segment,
    kind,
    input.objectType?.trim() || null,
    rightSidebar,
    ownerKind,
    ownerId,
    sortOrder
  );

  const tree = readStructure(db);
  const flat = flattenStructureNodes(tree.nodes);
  const created = flat.find((n) => n.id === nodeId);
  if (!created) throw new StructureError(500, "failed to read created page");
  return created;
}

export function updateNode(
  db: AppDatabase,
  id: string,
  patch: {
    label?: string;
    icon?: string;
    segment?: string;
    kind?: string;
    objectType?: string | null;
    rightSidebar?: string | null;
    parentId?: string | null;
    ownerKind?: StructureNode["ownerKind"];
    ownerId?: string | null;
  }
): void {
  const row = db
    .prepare(`SELECT built_in FROM structure_nodes WHERE id=?`)
    .get(id) as { built_in: number } | undefined;
  if (!row) throw new StructureError(404, "page not found");
  const isBuiltIn = row.built_in === 1;

  const sets: string[] = [];
  const vals: unknown[] = [];

  if (patch.parentId !== undefined) {
    const newParentId = patch.parentId === null ? null : String(patch.parentId);
    if (newParentId === id) {
      throw new StructureError(400, "a page cannot be its own parent");
    }
    if (newParentId) {
      const parent = db
        .prepare(`SELECT id FROM structure_nodes WHERE id=?`)
        .get(newParentId);
      if (!parent) throw new StructureError(404, "parent page not found");
      // Walk up from the new parent; hitting this node would create a cycle.
      let cursor: string | null = newParentId;
      while (cursor) {
        if (cursor === id) {
          throw new StructureError(400, "a page cannot be moved under its own descendant");
        }
        const up = db
          .prepare(`SELECT parent_id FROM structure_nodes WHERE id=?`)
          .get(cursor) as { parent_id: string | null } | undefined;
        cursor = up?.parent_id ?? null;
      }
    }
    const sortOrder =
      ((db
        .prepare(
          `SELECT COALESCE(MAX(sort_order), -1) AS m FROM structure_nodes WHERE parent_id IS ?`
        )
        .get(newParentId) as { m: number }).m ?? -1) + 1;
    sets.push("parent_id=?");
    vals.push(newParentId);
    sets.push("sort_order=?");
    vals.push(sortOrder);
  }
  if (patch.label !== undefined) {
    if (typeof patch.label !== "string" || patch.label.trim().length === 0) {
      throw new StructureError(400, "label required");
    }
    sets.push("label=?");
    vals.push(patch.label.trim());
  }
  if (patch.icon !== undefined) {
    if (!validIcon(patch.icon)) throw new StructureError(400, "invalid icon");
    sets.push("icon=?");
    vals.push(patch.icon);
  }
  if (patch.segment !== undefined) {
    if (isBuiltIn) {
      throw new StructureError(409, "segment is locked for built-in pages");
    }
    if (typeof patch.segment !== "string" || !/^[a-z0-9-]*$/.test(patch.segment)) {
      throw new StructureError(400, "invalid segment");
    }
    sets.push("segment=?");
    vals.push(patch.segment);
  }
  if (patch.kind !== undefined) {
    sets.push("kind=?");
    vals.push(patch.kind.trim() || "placeholder");
  }
  if (patch.objectType !== undefined) {
    sets.push("object_type=?");
    vals.push(patch.objectType?.trim() || null);
  }
  if (patch.rightSidebar !== undefined) {
    sets.push("right_sidebar=?");
    vals.push(normalizeRightSidebarInput(patch.rightSidebar));
  }
  if (patch.ownerKind !== undefined) {
    sets.push("owner_kind=?");
    vals.push(normalizeOwnerKind(patch.ownerKind));
  }
  if (patch.ownerId !== undefined) {
    sets.push("owner_id=?");
    vals.push(normalizeOwnerId(patch.ownerId));
  }
  if (sets.length === 0) return;
  sets.push("updated_at=datetime('now')");
  vals.push(id);
  db.prepare(`UPDATE structure_nodes SET ${sets.join(", ")} WHERE id=?`).run(...vals);
}

export function deleteNode(db: AppDatabase, id: string): void {
  const row = db
    .prepare(`SELECT built_in FROM structure_nodes WHERE id=?`)
    .get(id) as { built_in: number } | undefined;
  if (!row) throw new StructureError(404, "page not found");
  if (row.built_in === 1) {
    throw new StructureError(409, "built-in pages cannot be deleted");
  }
  db.prepare(`DELETE FROM structure_nodes WHERE id=?`).run(id);
}

export function reorderNodes(
  db: AppDatabase,
  parentId: string | null,
  orderedIds: string[]
): void {
  if (!Array.isArray(orderedIds)) {
    throw new StructureError(400, "orderedIds must be an array");
  }
  const apply = db.transaction(() => {
    const stmt = db.prepare(
      `UPDATE structure_nodes SET sort_order=? WHERE id=? AND parent_id IS ?`
    );
    orderedIds.forEach((nodeId, i) => stmt.run(i, nodeId, parentId));
  });
  apply();
}

export function setNodeAgent(
  db: AppDatabase,
  nodeId: string,
  agentId: string | null
): void {
  const row = db
    .prepare(`SELECT id FROM structure_nodes WHERE id=?`)
    .get(nodeId);
  if (!row) throw new StructureError(404, "page not found");

  const normalized = typeof agentId === "string" ? agentId.trim() : "";
  if (normalized && !getAgent(db, normalized)) {
    throw new StructureError(404, "agent not found");
  }

  db.prepare(
    `UPDATE structure_nodes SET agent_id=?, updated_at=datetime('now') WHERE id=?`
  ).run(normalized || null, nodeId);
}

/** Idempotent plugin tenant:install seed. Exact ids (no parent-id prefix rewrite). */
export function insertIgnoreStructureNode(
  db: AppDatabase,
  row: {
    id: string;
    parentId: string | null;
    label: string;
    icon: string;
    segment: string;
    kind: string;
    objectType?: string | null;
    rightSidebar?: string | null;
    agentId?: string | null;
    ownerKind?: StructureNode["ownerKind"];
    ownerId?: string | null;
    builtIn?: number;
    sortOrder?: number;
    tabsJson?: string | null;
  }
): { ignored: boolean } {
  const id = String(row.id ?? "").trim();
  if (!id) throw new StructureError(400, "id required");
  const label = String(row.label ?? "").trim();
  if (!label) throw new StructureError(400, "label required");
  const icon = String(row.icon ?? "").trim() || "folder";
  const info = db
    .prepare(
      `INSERT OR IGNORE INTO structure_nodes
         (id, parent_id, label, icon, segment, kind, object_type, right_sidebar, agent_id, owner_kind, owner_id, built_in, sort_order, tabs_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      row.parentId,
      label,
      icon,
      String(row.segment ?? ""),
      String(row.kind ?? "placeholder").trim() || "placeholder",
      row.objectType ?? null,
      row.rightSidebar ?? null,
      row.agentId ?? null,
      normalizeOwnerKind(row.ownerKind ?? "person"),
      normalizeOwnerId(row.ownerId) ?? "self",
      row.builtIn ?? 0,
      row.sortOrder ?? 0,
      row.tabsJson ?? null
    );
  return { ignored: info.changes === 0 };
}

export function upsertNode(
  db: AppDatabase,
  row: {
    id: string;
    parentId: string | null;
    label: string;
    icon: string;
    segment: string;
    kind: string;
    rightSidebar: string | null;
    agentId?: string | null;
    sortOrder: number;
    ownerKind?: StructureNode["ownerKind"];
    ownerId?: string | null;
  }
): void {
  const tabsJson = tabsJsonForKind(row.kind);
  const ownerKind = normalizeOwnerKind(row.ownerKind ?? "person");
  const ownerId = normalizeOwnerId(row.ownerId) ?? "self";
  db.prepare(
    `INSERT OR IGNORE INTO structure_nodes
       (id, parent_id, label, icon, segment, kind, right_sidebar, agent_id, owner_kind, owner_id, built_in, sort_order, tabs_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  ).run(
    row.id,
    row.parentId,
    row.label,
    row.icon,
    row.segment,
    row.kind,
    row.rightSidebar,
    row.agentId ?? null,
    ownerKind,
    ownerId,
    row.sortOrder,
    tabsJson
  );
  db.prepare(
    `UPDATE structure_nodes SET parent_id=?, label=?, icon=?, segment=?, kind=?, right_sidebar=?, agent_id=COALESCE(?, agent_id), owner_kind=?, owner_id=?, built_in=1, sort_order=?, tabs_json=COALESCE(?, tabs_json), updated_at=datetime('now') WHERE id=?`
  ).run(
    row.parentId,
    row.label,
    row.icon,
    row.segment,
    row.kind,
    row.rightSidebar,
    row.agentId ?? null,
    ownerKind,
    ownerId,
    row.sortOrder,
    tabsJson,
    row.id
  );
}

/**
 * Built-in shell resources. Ownership is durable in structure_nodes so the
 * web shell can group every page under a person, an agent, or a system owner.
 * "self" is the kernel sentinel resolved to the current signed-in person.
 */
export const SHELL_RESOURCE_ROOT_ORDER = {
  admin: 0,
  you: 10,
  platform: 20,
  marketplace: 30,
  people: 40,
  agents: 50,
  cloud: 60,
  install: 70,
} as const;

/** Reapply the canonical Directory section order to built-in root nodes. */
export function reorderShellResources(db: AppDatabase): void {
  const update = db.prepare(
    `UPDATE structure_nodes SET sort_order=?
      WHERE id=? AND parent_id IS NULL AND built_in=1`
  );
  for (const [id, sortOrder] of Object.entries(SHELL_RESOURCE_ROOT_ORDER)) {
    update.run(sortOrder, id);
  }
}

export function seedShellResources(db: AppDatabase): void {
  const roots: Array<Parameters<typeof insertIgnoreStructureNode>[1]> = [
    {
      id: "admin",
      parentId: null,
      label: "Admin",
      icon: "shield",
      segment: "admin",
      kind: "system",
      ownerKind: "system",
      ownerId: "admin",
      builtIn: 1,
      sortOrder: SHELL_RESOURCE_ROOT_ORDER.admin,
    },
    {
      id: "you",
      parentId: null,
      label: "You",
      icon: "brain",
      segment: "you",
      kind: "person",
      ownerKind: "person",
      ownerId: "self",
      builtIn: 1,
      sortOrder: SHELL_RESOURCE_ROOT_ORDER.you,
    },
    {
      id: "agents",
      parentId: null,
      label: "Agents",
      icon: "bot",
      segment: "agents",
      kind: "agents",
      ownerKind: "agent",
      ownerId: "intelligence",
      builtIn: 1,
      sortOrder: SHELL_RESOURCE_ROOT_ORDER.agents,
    },
    {
      id: "platform",
      parentId: null,
      label: "Platform",
      icon: "boxes",
      segment: "platform",
      kind: "agent",
      agentId: "intelligence",
      ownerKind: "agent",
      ownerId: "intelligence",
      builtIn: 1,
      sortOrder: SHELL_RESOURCE_ROOT_ORDER.platform,
    },
    {
      id: "marketplace",
      parentId: null,
      label: "Marketplace",
      icon: "store",
      segment: "marketplace",
      kind: "marketplace",
      agentId: "intelligence",
      ownerKind: "system",
      ownerId: "marketplace",
      builtIn: 1,
      sortOrder: SHELL_RESOURCE_ROOT_ORDER.marketplace,
    },
    {
      id: "people",
      parentId: null,
      label: "People",
      icon: "users",
      segment: "people",
      kind: "people",
      ownerKind: "system",
      ownerId: "people",
      builtIn: 1,
      sortOrder: SHELL_RESOURCE_ROOT_ORDER.people,
    },
    {
      id: "cloud",
      parentId: null,
      label: "Cloud Chat",
      icon: "cloud",
      segment: "cloud",
      kind: "system",
      ownerKind: "system",
      ownerId: "cloud",
      builtIn: 1,
      sortOrder: SHELL_RESOURCE_ROOT_ORDER.cloud,
    },
    {
      id: "install",
      parentId: null,
      label: "Local Chat",
      icon: "server",
      segment: "install",
      kind: "system",
      ownerKind: "system",
      ownerId: "install",
      builtIn: 1,
      sortOrder: SHELL_RESOURCE_ROOT_ORDER.install,
    },
  ];
  const children: Array<Parameters<typeof insertIgnoreStructureNode>[1]> = [
    {
      id: "admin-users",
      parentId: "admin",
      label: "Users",
      icon: "users",
      segment: "users",
      kind: "users",
      ownerKind: "system",
      ownerId: "admin",
      builtIn: 1,
      sortOrder: 0,
    },
    {
      id: "admin-releases",
      parentId: "admin",
      label: "Releases",
      icon: "package",
      segment: "releases",
      kind: "releases",
      ownerKind: "system",
      ownerId: "admin",
      builtIn: 1,
      sortOrder: 1,
    },
    {
      id: "admin-inference",
      parentId: "admin",
      label: "Inference supply",
      icon: "zap",
      segment: "inference-supply",
      kind: "inference-supply",
      ownerKind: "system",
      ownerId: "admin",
      builtIn: 1,
      sortOrder: 2,
    },
    {
      id: "you-dashboard",
      parentId: "you",
      label: "Dashboard",
      icon: "layout-dashboard",
      segment: "dashboard",
      kind: "dashboard",
      ownerKind: "person",
      ownerId: "self",
      builtIn: 1,
      sortOrder: 0,
    },
    {
      id: "you-digital",
      parentId: "you",
      label: "Digital You",
      icon: "bot",
      segment: "digital",
      kind: "persona",
      ownerKind: "person",
      ownerId: "self",
      builtIn: 1,
      sortOrder: 1,
    },
    {
      id: "you-digital-workflows",
      parentId: "you-digital",
      label: "Workflows",
      icon: "workflow",
      segment: "workflows",
      kind: "workflows",
      ownerKind: "person",
      ownerId: "self",
      builtIn: 1,
      sortOrder: 0,
    },
    {
      id: "you-digital-hooks",
      parentId: "you-digital",
      label: "Hooks",
      icon: "zap",
      segment: "hooks",
      kind: "hooks",
      ownerKind: "person",
      ownerId: "self",
      builtIn: 1,
      sortOrder: 1,
    },
    {
      id: "you-digital-schedules",
      parentId: "you-digital",
      label: "Schedules",
      icon: "alarm-clock",
      segment: "schedules",
      kind: "schedules",
      ownerKind: "person",
      ownerId: "self",
      builtIn: 1,
      sortOrder: 2,
    },
    {
      id: "you-digital-events",
      parentId: "you-digital",
      label: "Events",
      icon: "activity",
      segment: "events",
      kind: "events",
      ownerKind: "person",
      ownerId: "self",
      builtIn: 1,
      sortOrder: 3,
    },
    {
      id: "you-digital-benchmarks",
      parentId: "you-digital",
      label: "Benchmarks",
      icon: "bar-chart-3",
      segment: "benchmarks",
      kind: "benchmarks",
      ownerKind: "person",
      ownerId: "self",
      builtIn: 1,
      sortOrder: 4,
    },
    {
      id: "you-digital-knowledge",
      parentId: "you-digital",
      label: "Knowledge",
      icon: "book-open",
      segment: "knowledge",
      kind: "knowledge",
      ownerKind: "person",
      ownerId: "self",
      builtIn: 1,
      sortOrder: 5,
    },
    {
      id: PERSON_RESOURCES_NODE_ID,
      parentId: "you-digital",
      label: "Resources",
      icon: "folder",
      segment: "resources",
      kind: "resources",
      ownerKind: "person",
      ownerId: "self",
      builtIn: 1,
      sortOrder: 6,
    },
    {
      id: "you-tasks",
      parentId: "you",
      label: "Tasks",
      icon: "kanban",
      segment: "tasks",
      kind: "tasks",
      ownerKind: "person",
      ownerId: "self",
      builtIn: 1,
      sortOrder: 2,
    },
    {
      id: "you-calendar",
      parentId: "you",
      label: "Calendar",
      icon: "calendar",
      segment: "calendar",
      kind: "calendar",
      ownerKind: "person",
      ownerId: "self",
      builtIn: 1,
      sortOrder: 3,
    },
    {
      id: "you-personal-vault",
      parentId: "you",
      label: "Vault",
      icon: "vault",
      segment: "vault",
      kind: "personal-vault",
      ownerKind: "person",
      ownerId: "self",
      builtIn: 1,
      sortOrder: 4,
    },
    {
      id: "you-notebooks",
      parentId: "platform",
      label: "Notebooks",
      icon: "notebook-pen",
      segment: "notebooks",
      kind: "notebooks",
      agentId: "intelligence",
      ownerKind: "agent",
      ownerId: "intelligence",
      builtIn: 1,
      sortOrder: 1,
    },
    {
      id: "you-canvas",
      parentId: "you",
      label: "Canvas",
      icon: "layers",
      segment: "canvas",
      kind: "canvas",
      ownerKind: "person",
      ownerId: "self",
      builtIn: 1,
      sortOrder: 5,
    },
    {
      id: "you-contacts",
      parentId: "you",
      label: "Contacts",
      icon: "users",
      segment: "contacts",
      kind: "contacts",
      ownerKind: "person",
      ownerId: "self",
      builtIn: 1,
      sortOrder: 6,
    },
    {
      id: "platform-intelligence",
      parentId: "platform",
      label: "Intelligence",
      icon: "bot",
      segment: "intelligence",
      kind: "chat",
      agentId: "intelligence",
      ownerKind: "agent",
      ownerId: "intelligence",
      builtIn: 1,
      sortOrder: 0,
    },
    {
      id: "platform-wiki",
      parentId: "platform",
      label: "Wiki",
      icon: "book-open",
      segment: "wiki",
      kind: "wiki",
      agentId: "intelligence",
      ownerKind: "agent",
      ownerId: "intelligence",
      builtIn: 1,
      sortOrder: 2,
    },
    {
      id: "platform-records",
      parentId: "platform",
      label: "Records",
      icon: "table",
      segment: "records",
      kind: "records",
      agentId: "intelligence",
      ownerKind: "agent",
      ownerId: "intelligence",
      builtIn: 1,
      sortOrder: 3,
    },
    {
      id: "platform-shared",
      parentId: "platform",
      label: "Shared",
      icon: "share",
      segment: "shared",
      kind: "shared",
      agentId: "intelligence",
      ownerKind: "agent",
      ownerId: "intelligence",
      builtIn: 1,
      sortOrder: 4,
    },
    {
      id: "platform-settings",
      parentId: "platform",
      label: "Settings",
      icon: "settings",
      segment: "settings",
      kind: "settings",
      agentId: "intelligence",
      ownerKind: "agent",
      ownerId: "intelligence",
      builtIn: 1,
      sortOrder: 5,
    },
  ];

  for (const row of [...roots, ...children]) {
    insertIgnoreStructureNode(db, row);
  }
}

/**
 * Reshape an already-seeded shell tree into the owner categories the current
 * Directory expects. Built-in rows are rewritten in place; user-created rows
 * keep their own ids and simply follow the new parent.
 */
export function migrateShellResourceCategories(db: AppDatabase): void {
  // The seeded tree already has its final owners. Later migrations adjust the
  // shape; this one only makes sure an older tenant has the built-in category
  // roots before their rows are reshaped.
  seedShellResources(db);
  reorderShellResources(db);
}

/** Promote Marketplace to its own owner section for already-seeded trees. */
export function migrateMarketplaceCategory(db: AppDatabase): void {
  seedShellResources(db);
  db.prepare(
    `UPDATE structure_nodes SET parent_id='marketplace' WHERE parent_id='platform-marketplace'`
  ).run();
  db.prepare(
    `DELETE FROM structure_nodes WHERE id='platform-marketplace' AND built_in=1`
  ).run();
  reorderShellResources(db);
}

/**
 * Chat-first Directory reshape: rename the channel roots, promote shared user
 * surfaces, add the persona-only subtree, and retire Profile / Support /
 * Structure rows. User-created rows keep their ids and follow a live parent.
 */
/** Reapply the final product-surface reshape for tenants that recorded v44 early. */
export function migrateShellResourceSurfacesFinal(db: AppDatabase): void {
  migrateShellResourceSurfaces(db);

  // Personal plugin roots used to be top-level person owners, which produced a
  // duplicate "User" section per plugin. Fold them into the canonical You root.
  db.prepare(
    `UPDATE structure_nodes
        SET parent_id='you', sort_order=100 + sort_order
      WHERE parent_id IS NULL AND owner_kind='person' AND id <> 'you'`
  ).run();
  reorderShellResources(db);
}

/**
 * Notifications moved from the Directory tree to the header bell. Keep any
 * user-created children under You instead of orphaning them.
 */
export function migrateShellNotificationsInHeader(db: AppDatabase): void {
  db.prepare(
    `UPDATE structure_nodes SET parent_id='you' WHERE parent_id='you-notifications'`
  ).run();
  db.prepare(
    `DELETE FROM structure_nodes WHERE id='you-notifications' AND built_in=1`
  ).run();
  db.prepare(
    `UPDATE structure_nodes SET sort_order=8 WHERE id='you-contacts' AND built_in=1`
  ).run();
  reorderShellResources(db);
}

/**
 * Consolidate the two user-facing vault rows into one Vault under You. Secret
 * scopes and storage locations are unchanged. The old Platform Vault row is
 * retired and any user-created children follow the single Vault row.
 */
export function migrateVaultSurfaceConsolidation(db: AppDatabase): void {
  db.prepare(
    `UPDATE structure_nodes SET label='Vault' WHERE id='you-personal-vault' AND built_in=1`
  ).run();
  db.prepare(
    `UPDATE structure_nodes SET parent_id='you-personal-vault' WHERE parent_id='platform-vault'`
  ).run();
  db.prepare(
    `DELETE FROM structure_nodes WHERE id='platform-vault' AND built_in=1`
  ).run();
  db.prepare(
    `UPDATE structure_nodes
        SET sort_order=CASE id
          WHEN 'platform-wiki' THEN 1
          WHEN 'platform-records' THEN 2
          WHEN 'platform-shared' THEN 3
          WHEN 'platform-settings' THEN 4
          ELSE sort_order
        END
      WHERE built_in=1 AND id IN (
        'platform-wiki','platform-records','platform-shared','platform-settings'
      )`
  ).run();
  reorderShellResources(db);
}

/**
 * Directory tree reshape: the personal plane is titled by first name, Canvas
 * is introduced with a Write child, standalone Coding / Browser / Bank and
 * Platform API keys rows are retired, and Wiki becomes a top-level Platform row
 * beside Settings. v51 folds the Write child into the Canvas surface kind.
 * Inference credentials remain in Vault, so no secret data moves here.
 */
export function migrateChatFirstShellTreeV48(db: AppDatabase): void {
  seedShellResources(db);

  upsertNode(db, {
    id: "you-canvas",
    parentId: "you",
    label: "Canvas",
    icon: "layers",
    segment: "canvas",
    kind: "canvas",
    rightSidebar: null,
    sortOrder: 5,
    ownerKind: "person",
    ownerId: "self",
  });
  upsertNode(db, {
    id: "you-write",
    parentId: "you-canvas",
    label: "Write",
    icon: "code",
    segment: "write",
    kind: "write",
    rightSidebar: null,
    sortOrder: 0,
    ownerKind: "person",
    ownerId: "self",
  });

  // Keep user-created children attached to a live parent before deleting rows.
  db.prepare(
    `UPDATE structure_nodes SET parent_id='you-canvas' WHERE parent_id='you-coding'`
  ).run();
  db.prepare(
    `UPDATE structure_nodes SET parent_id='you' WHERE parent_id IN ('you-browser','you-bank')`
  ).run();
  db.prepare(
    `UPDATE structure_nodes SET parent_id='you-personal-vault' WHERE parent_id='platform-api-keys'`
  ).run();

  db.prepare(
    `UPDATE structure_nodes
        SET parent_id='platform', sort_order=1
      WHERE id='platform-wiki' AND built_in=1`
  ).run();

  db.prepare(
    `DELETE FROM structure_nodes
      WHERE built_in=1 AND id IN (
        'you-coding','you-browser','you-bank','platform-api-keys'
      )`
  ).run();

  db.prepare(
    `UPDATE structure_nodes
        SET sort_order=CASE id
          WHEN 'you-dashboard' THEN 0
          WHEN 'you-digital' THEN 1
          WHEN 'you-tasks' THEN 2
          WHEN 'you-calendar' THEN 3
          WHEN 'you-personal-vault' THEN 4
          WHEN 'you-canvas' THEN 5
          WHEN 'you-contacts' THEN 6
          WHEN 'you-write' THEN 0
          WHEN 'platform-intelligence' THEN 0
          WHEN 'platform-wiki' THEN 1
          WHEN 'platform-records' THEN 2
          WHEN 'platform-shared' THEN 3
          WHEN 'platform-settings' THEN 4
          ELSE sort_order
        END
      WHERE built_in=1 AND id IN (
        'you-dashboard','you-digital','you-tasks','you-calendar',
        'you-personal-vault','you-canvas','you-contacts','you-write',
        'platform-intelligence','platform-wiki','platform-records',
        'platform-shared','platform-settings'
      )`
  ).run();

  reorderShellResources(db);
}

/**
 * Owner-based Directory cleanup. Person-created pages live under Digital You >
 * Resources, agent-linked pages follow their agent into the Agents plane, and
 * the old department/division wrappers are removed. Plugin-owned trees are not
 * touched here because their provenance comes from plugin_contributions.
 */
export function migrateOwnerBasedShellTreeV50(db: AppDatabase): void {
  seedShellResources(db);
  upsertNode(db, {
    id: PERSON_RESOURCES_NODE_ID,
    parentId: "you-digital",
    label: "Resources",
    icon: "folder",
    segment: "resources",
    kind: "resources",
    rightSidebar: null,
    sortOrder: 6,
    ownerKind: "person",
    ownerId: "self",
  });
  db.prepare(
    `UPDATE structure_nodes SET parent_id='you-digital' WHERE id=?`
  ).run(PERSON_RESOURCES_NODE_ID);

  // The Agents section no longer needs a separate overview row. Each agent
  // row opens its own drawer area, and agent-owned pages sit under that row.
  db.prepare(
    `DELETE FROM structure_nodes WHERE id='agents-overview' AND built_in=1`
  ).run();

  const agentOwnedPages = [
    "investments-interactive-brokers",
    "investments-questrade",
    "trading-trump-tracker",
  ];
  for (const id of agentOwnedPages) {
    db.prepare(
      `UPDATE structure_nodes
          SET parent_id='agents', owner_kind='agent',
              agent_id=CASE WHEN agent_id IS NULL OR TRIM(agent_id)='' THEN agent_id ELSE TRIM(agent_id) END,
              owner_id=CASE WHEN agent_id IS NULL OR TRIM(agent_id)='' THEN owner_id ELSE TRIM(agent_id) END
        WHERE id=?`
    ).run(id);
  }
  db.prepare(
    `UPDATE structure_nodes
        SET sort_order=CASE id
          WHEN 'investments-interactive-brokers' THEN 0
          WHEN 'investments-questrade' THEN 1
          WHEN 'trading-trump-tracker' THEN 2
          ELSE sort_order
        END
      WHERE id IN ('investments-interactive-brokers','investments-questrade','trading-trump-tracker')`
  ).run();

  const deprecatedRoots = ["ecommerce", "content", "investments"];
  const pruneSubtree = db.prepare(
    `WITH RECURSIVE doomed(id) AS (
       SELECT id FROM structure_nodes WHERE id=? OR parent_id=?
       UNION ALL
       SELECT child.id FROM structure_nodes child
         JOIN doomed parent ON child.parent_id=parent.id
     )
     DELETE FROM structure_nodes WHERE id IN (SELECT id FROM doomed)`
  );
  for (const root of deprecatedRoots) {
    pruneSubtree.run(root, root);
  }

  reorderShellResources(db);
}

/**
 * Write moves from a separate Directory child into the Canvas kind strip.
 * Preserve any user pages that were nested under the retired built-in row.
 */
export function migrateCanvasWriteKindV51(db: AppDatabase): void {
  seedShellResources(db);
  db.prepare(
    `UPDATE structure_nodes SET parent_id='you-canvas' WHERE parent_id='you-write'`
  ).run();
  db.prepare(
    `DELETE FROM structure_nodes WHERE id='you-write' AND built_in=1`
  ).run();
  reorderShellResources(db);
}

/**
 * Directory Notebooks in Platform, above Wiki. Idempotent upsert for
 * already-seeded trees (v55) and later reorders.
 */
export function migrateNotebooksDirectoryV55(db: AppDatabase): void {
  seedShellResources(db);
  upsertNode(db, {
    id: "you-notebooks",
    parentId: "platform",
    label: "Notebooks",
    icon: "notebook-pen",
    segment: "notebooks",
    kind: "notebooks",
    rightSidebar: null,
    sortOrder: 1,
    agentId: "intelligence",
    ownerKind: "agent",
    ownerId: "intelligence",
  });
  db.prepare(
    `UPDATE structure_nodes
        SET sort_order=CASE id
          WHEN 'you-personal-vault' THEN 4
          WHEN 'you-canvas' THEN 5
          WHEN 'you-contacts' THEN 6
          ELSE sort_order
        END
      WHERE built_in=1 AND id IN (
        'you-personal-vault','you-canvas','you-contacts'
      )`
  ).run();
  db.prepare(
    `UPDATE structure_nodes
        SET sort_order=CASE id
          WHEN 'platform-intelligence' THEN 0
          WHEN 'you-notebooks' THEN 1
          WHEN 'platform-wiki' THEN 2
          WHEN 'platform-records' THEN 3
          WHEN 'platform-shared' THEN 4
          WHEN 'platform-settings' THEN 5
          ELSE sort_order
        END
      WHERE built_in=1 AND id IN (
        'platform-intelligence','you-notebooks','platform-wiki','platform-records','platform-shared','platform-settings'
      )`
  ).run();
  reorderShellResources(db);
}

export function migrateShellResourceSurfaces(db: AppDatabase): void {
  seedShellResources(db);

  db.prepare(
    `UPDATE structure_nodes SET label='Cloud Chat' WHERE id='cloud' AND built_in=1`
  ).run();
  db.prepare(
    `UPDATE structure_nodes SET label='Local Chat' WHERE id='install' AND built_in=1`
  ).run();
  db.prepare(
    `UPDATE structure_nodes SET icon='brain' WHERE id='you' AND built_in=1`
  ).run();
  db.prepare(
    `UPDATE structure_nodes SET label='Digital You', icon='bot'
      WHERE id='you-digital' AND built_in=1`
  ).run();

  db.prepare(
    `UPDATE structure_nodes SET parent_id='you' WHERE parent_id='you-profile'`
  ).run();
  db.prepare(
    `DELETE FROM structure_nodes WHERE id='you-profile' AND built_in=1`
  ).run();

  db.prepare(
    `UPDATE structure_nodes
        SET parent_id='platform'
      WHERE parent_id IN ('platform-structure','platform-support')`
  ).run();
  db.prepare(
    `DELETE FROM structure_nodes
      WHERE id IN ('platform-structure','platform-support') AND built_in=1`
  ).run();

  db.prepare(
    `UPDATE structure_nodes
        SET parent_id='platform', sort_order=1
      WHERE id='platform-wiki' AND built_in=1`
  ).run();

  db.prepare(
    `UPDATE structure_nodes
        SET sort_order=CASE id
          WHEN 'you-dashboard' THEN 0
          WHEN 'you-digital' THEN 1
          WHEN 'you-tasks' THEN 2
          WHEN 'you-calendar' THEN 3
          WHEN 'you-personal-vault' THEN 4
          WHEN 'you-canvas' THEN 5
          WHEN 'you-contacts' THEN 6
          WHEN 'you-write' THEN 0
          WHEN 'you-digital-workflows' THEN 0
          WHEN 'you-digital-hooks' THEN 1
          WHEN 'you-digital-schedules' THEN 2
          WHEN 'you-digital-events' THEN 3
          WHEN 'you-digital-benchmarks' THEN 4
          WHEN 'you-digital-knowledge' THEN 5
          WHEN 'you-digital-resources' THEN 6
          WHEN 'admin-users' THEN 0
          WHEN 'admin-releases' THEN 1
          WHEN 'admin-inference' THEN 2
          WHEN 'platform-intelligence' THEN 0
          WHEN 'platform-wiki' THEN 1
          WHEN 'platform-records' THEN 2
          WHEN 'platform-shared' THEN 3
          WHEN 'platform-settings' THEN 4
          ELSE sort_order
        END
      WHERE built_in=1 AND id IN (
        'you-dashboard','you-digital','you-tasks','you-calendar',
        'you-personal-vault','you-canvas','you-contacts','you-write',
        'you-digital-workflows',
        'you-digital-hooks','you-digital-schedules','you-digital-events',
        'you-digital-benchmarks','you-digital-knowledge',
        'you-digital-resources',
        'admin-users','admin-releases','admin-inference',
        'platform-intelligence','platform-wiki',
        'platform-records','platform-shared','platform-settings'
      )`
  ).run();
  reorderShellResources(db);
}

/** Idempotent built-in seed for operator tenants (personal OS: empty structure tree). */
export function ensureBuiltInStructure(db: AppDatabase): void {
  seedShellResources(db);
  const pruneSubtree = db.prepare(
    `DELETE FROM structure_nodes WHERE id=? OR parent_id=? OR parent_id LIKE ?`
  );

  const deprecatedRoots = ["brick-and-mortar", "real-estate", "freelance"];
  for (const id of deprecatedRoots) {
    pruneSubtree.run(id, id, `${id}-%`);
    db.prepare(`DELETE FROM structure_nodes WHERE id=?`).run(id);
  }

  // Domain-specific structure trees are provisioned by optional plugins
  // via tenant:install — core ships personal OS with an empty structure tree.
}

/**
 * Remove Structure departments seeded by a plugin (prefer plugin_id when set).
 * Uses manifest department ids (default `[pluginId]`) and the same subtree
 * prune pattern as built-in cleanup so nested pages go with the root (#658).
 */
export function prunePluginStructureNodes(
  db: AppDatabase,
  opts: { pluginId: string; departmentIds?: string[] | null }
): { prunedRoots: string[] } {
  const contributedRoots = listPluginContributions(db)
    .filter(
      (c) => c.pluginId === opts.pluginId && c.objectType === "StructureNode"
    )
    .map((c) => c.objectId);
  const manifestRoots =
    opts.departmentIds?.length ? opts.departmentIds : [opts.pluginId];
  const roots = [...new Set([...manifestRoots, ...contributedRoots])]
    .map((id) => id.trim())
    .filter(Boolean);
  const pruneSubtree = db.prepare(
    `DELETE FROM structure_nodes WHERE id=? OR parent_id=? OR parent_id LIKE ?`
  );
  const prunedRoots: string[] = [];
  for (const deptId of roots) {
    removePluginContribution(db, {
      pluginId: opts.pluginId,
      objectType: "StructureNode",
      objectId: deptId,
    });
    if (
      hasOtherPluginContribution(db, {
        pluginId: opts.pluginId,
        objectType: "StructureNode",
        objectId: deptId,
      })
    ) {
      continue;
    }
    const row = db
      .prepare(`SELECT built_in FROM structure_nodes WHERE id=?`)
      .get(deptId) as { built_in: number } | undefined;
    if (!row) continue;
    if (row.built_in === 1) continue;
    pruneSubtree.run(deptId, deptId, `${deptId}-%`);
    prunedRoots.push(deptId);
  }
  return { prunedRoots };
}

/* Legacy aliases for transitional imports */
export function createDepartment(
  db: AppDatabase,
  input: { id: string; label: string; icon: string }
): DepartmentRow {
  const node = createNode(db, { ...input, parentId: null });
  return legacyDeptFromNode(node);
}

export function createDivision(
  db: AppDatabase,
  departmentId: string,
  input: {
    id: string;
    label: string;
    icon: string;
    rightSidebar?: string | null;
  }
): DivisionRow {
  const node = createNode(db, {
    id: input.id,
    parentId: departmentId,
    label: input.label,
    icon: input.icon,
    rightSidebar: input.rightSidebar,
  });
  return legacyDivFromNode(node, departmentId);
}

export function createPage(
  db: AppDatabase,
  departmentId: string,
  divisionId: string,
  input: { id: string; label: string; icon: string; segment: string }
): PageRow {
  const parentId = `${departmentId}-${divisionId}`;
  const node = createNode(db, {
    id: input.id,
    parentId,
    label: input.label,
    icon: input.icon,
    segment: input.segment,
  });
  return legacyPageFromNode(node, departmentId, divisionId);
}

export function updateDepartment(
  db: AppDatabase,
  id: string,
  patch: { label?: string; icon?: string }
): void {
  updateNode(db, id, patch);
}

export function updateDivision(
  db: AppDatabase,
  departmentId: string,
  id: string,
  patch: {
    label?: string;
    icon?: string;
    rightSidebar?: string | null;
  }
): void {
  updateNode(db, `${departmentId}-${id}`, patch);
}

export function updatePage(
  db: AppDatabase,
  departmentId: string,
  divisionId: string,
  id: string,
  patch: { label?: string; icon?: string; segment?: string }
): void {
  updateNode(db, `${departmentId}-${divisionId}-${id}`, patch);
}

export function deleteDepartment(db: AppDatabase, id: string): void {
  deleteNode(db, id);
}

export function deleteDivision(
  db: AppDatabase,
  departmentId: string,
  id: string
): void {
  deleteNode(db, `${departmentId}-${id}`);
}

export function deletePage(
  db: AppDatabase,
  departmentId: string,
  divisionId: string,
  id: string
): void {
  deleteNode(db, `${departmentId}-${divisionId}-${id}`);
}

export type ReorderKind = "department" | "division" | "page";

export function reorder(
  db: AppDatabase,
  kind: ReorderKind,
  parent: { departmentId?: string; divisionId?: string },
  orderedIds: string[]
): void {
  if (kind === "department") {
    reorderNodes(db, null, orderedIds);
    return;
  }
  if (kind === "division") {
    if (!parent.departmentId) throw new StructureError(400, "departmentId required");
    reorderNodes(db, parent.departmentId, orderedIds.map((id) => `${parent.departmentId}-${id}`));
    return;
  }
  if (!parent.departmentId || !parent.divisionId) {
    throw new StructureError(400, "departmentId and divisionId required");
  }
  const prefix = `${parent.departmentId}-${parent.divisionId}-`;
  reorderNodes(
    db,
    `${parent.departmentId}-${parent.divisionId}`,
    orderedIds.map((id) => `${prefix}${id}`)
  );
}

function legacyDeptFromNode(node: StructureNode): DepartmentRow {
  return {
    id: node.id,
    label: node.label,
    icon: node.icon,
    basePath: node.path,
    builtIn: node.builtIn,
    sortOrder: node.sortOrder,
    divisions: node.children.map((c) => legacyDivFromNode(c, node.id)),
  };
}

function legacyDivFromNode(node: StructureNode, departmentId: string): DivisionRow {
  return {
    id: node.segment,
    departmentId,
    label: node.label,
    icon: node.icon,
    basePath: node.path,
    rightSidebar: node.rightSidebar,
    builtIn: node.builtIn,
    sortOrder: node.sortOrder,
    pages: node.children.map((p) => legacyPageFromNode(p, departmentId, node.segment)),
  };
}

function legacyPageFromNode(
  node: StructureNode,
  departmentId: string,
  divisionId: string
): PageRow {
  const pageId = node.id.startsWith(`${departmentId}-${divisionId}-`)
    ? node.id.slice(`${departmentId}-${divisionId}-`.length)
    : node.segment;
  return {
    id: pageId,
    divisionId,
    departmentId,
    label: node.label,
    icon: node.icon,
    segment: node.segment,
    pageKind: node.kind,
    builtIn: node.builtIn,
    sortOrder: node.sortOrder,
  };
}

/** Convert recursive nodes to legacy departments tree for gradual frontend migration. */
export function structureNodesToLegacy(tree: StructureTree): { departments: DepartmentRow[] } {
  return {
    departments: tree.nodes.map((n) => ({
      id: n.id,
      label: n.label,
      icon: n.icon,
      basePath: n.path,
      builtIn: n.builtIn,
      sortOrder: n.sortOrder,
      divisions: n.children.map((c) => legacyDivFromNode(c, n.id)),
    })),
  };
}
