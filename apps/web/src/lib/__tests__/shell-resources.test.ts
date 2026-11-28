import { describe, expect, it } from "vitest";
import type { StructureNode } from "@/lib/navigation";
import {
  buildShellResourceGroups,
  findDashboardNode,
  isPublicSiteOwner,
  resolveShellDeepLink,
  shellResourceTarget,
} from "@/lib/shell-resources";

function node(
  partial: Partial<StructureNode> &
    Pick<StructureNode, "id" | "label" | "kind">
): StructureNode {
  return {
    parentId: null,
    icon: "folder",
    segment: partial.id,
    path: `/${partial.id}`,
    objectType: null,
    rightSidebar: null,
    agentId: null,
    ownerKind: "person",
    ownerId: "self",
    builtIn: false,
    sortOrder: 0,
    tabs: null,
    children: [],
    ...partial,
  };
}

const OWNED_TREE: StructureNode[] = [
  node({
    id: "site-home",
    label: "Home",
    kind: "public-resource",
    ownerKind: "system",
    ownerId: "public-site",
    sortOrder: 0,
  }),
  node({
    id: "admin",
    label: "Admin",
    kind: "system",
    icon: "shield",
    ownerKind: "system",
    ownerId: "admin",
    sortOrder: 0,
    children: [
      node({
        id: "admin-users",
        label: "Users",
        kind: "users",
        parentId: "admin",
        ownerKind: "system",
        ownerId: "admin",
      }),
    ],
  }),
  node({
    id: "you",
    label: "You",
    kind: "person",
    icon: "user",
    ownerKind: "person",
    ownerId: "self",
    sortOrder: 10,
    children: [
      node({
        id: "you-dashboard",
        label: "Dashboard",
        kind: "dashboard",
        parentId: "you",
        ownerKind: "person",
        ownerId: "self",
        sortOrder: 0,
      }),
      node({
        id: "you-profile",
        label: "Profile",
        kind: "profile",
        parentId: "you",
        ownerKind: "person",
        ownerId: "self",
        sortOrder: 1,
        children: [
          "you-tasks",
          "you-calendar",
          "you-personal-vault",
          "you-coding",
          "you-browser",
        ].map((id, index) =>
          node({
            id,
            label: id.replace("you-", "").replace("-", " "),
            kind: id.replace("you-", ""),
            parentId: "you-profile",
            ownerKind: "person",
            ownerId: "self",
            sortOrder: index,
          })
        ),
      }),
      node({
        id: "you-contacts",
        label: "Contacts",
        kind: "contacts",
        parentId: "you",
        ownerKind: "person",
        ownerId: "self",
        sortOrder: 4,
      }),
    ],
  }),
  node({
    id: "agents",
    label: "Agents",
    kind: "agents",
    icon: "bot",
    ownerKind: "agent",
    ownerId: "intelligence",
    sortOrder: 50,
  }),
  node({
    id: "platform",
    label: "Platform",
    kind: "agent",
    icon: "boxes",
    agentId: "intelligence",
    ownerKind: "agent",
    ownerId: "intelligence",
    sortOrder: 20,
    children: [
      node({
        id: "platform-intelligence",
        label: "Intelligence",
        kind: "chat",
        parentId: "platform",
        agentId: "intelligence",
        ownerKind: "agent",
        ownerId: "intelligence",
      }),
      node({
        id: "platform-structure",
        label: "Structure",
        kind: "structure",
        parentId: "platform",
        agentId: "intelligence",
        ownerKind: "agent",
        ownerId: "intelligence",
      }),
    ],
  }),
  node({
    id: "marketplace",
    label: "Marketplace",
    kind: "marketplace",
    icon: "store",
    ownerKind: "system",
    ownerId: "marketplace",
    sortOrder: 30,
  }),
  node({
    id: "people",
    label: "People",
    kind: "people",
    icon: "users",
    ownerKind: "system",
    ownerId: "people",
    sortOrder: 40,
  }),
  node({
    id: "cloud",
    label: "Cloud",
    kind: "system",
    icon: "cloud",
    ownerKind: "system",
    ownerId: "cloud",
    sortOrder: 60,
  }),
  node({
    id: "install",
    label: "This install",
    kind: "system",
    icon: "server",
    ownerKind: "system",
    ownerId: "install",
    sortOrder: 70,
  }),
];

function findNode(list: StructureNode[], id: string): StructureNode | null {
  for (const item of list) {
    if (item.id === id) return item;
    const nested = findNode(item.children, id);
    if (nested) return nested;
  }
  return null;
}

describe("owner-derived shell resources", () => {
  it("excludes public site resources from the owned tree", () => {
    expect(OWNED_TREE.filter(isPublicSiteOwner).map((n) => n.id)).toEqual([
      "site-home",
    ]);
  });

  it("groups resources by owner and hides Admin for non-admins", () => {
    const groups = buildShellResourceGroups(OWNED_TREE, {
      homeLabel: "Dane",
      isAdmin: false,
    });
    expect(groups.map((g) => g.title)).toEqual([
      "Dane",
      "Platform",
      "Marketplace",
      "People",
      "Agents",
      "Cloud",
      "This install",
    ]);
    expect(groups.map((g) => g.key)).toEqual([
      "person",
      "platform",
      "marketplace",
      "people",
      "agents",
      "cloud",
      "install",
    ]);
    expect(groups[0].nodes.map((n) => n.label)).toEqual([
      "Dashboard",
      "Profile",
      "Contacts",
    ]);
    expect(groups[1].nodes.map((n) => n.label)).toEqual([
      "Intelligence",
      "Structure",
    ]);
    expect(groups[2].title).toBe("Marketplace");
    expect(groups[2].ownerId).toBe("marketplace");
  });

  it("puts Admin above You for admins", () => {
    const groups = buildShellResourceGroups(OWNED_TREE, {
      homeLabel: "Dane",
      isAdmin: true,
    });
    expect(groups.map((g) => g.title)).toEqual([
      "Admin",
      "Dane",
      "Platform",
      "Marketplace",
      "People",
      "Agents",
      "Cloud",
      "This install",
    ]);
  });

  it("resolves dashboard, profile, chat, and surface targets", () => {
    expect(findDashboardNode(OWNED_TREE)?.id).toBe("you-dashboard");
    expect(
      shellResourceTarget(findDashboardNode(OWNED_TREE)!)
    ).toEqual({ kind: "dashboard" });
    expect(
      shellResourceTarget(findNode(OWNED_TREE, "you-profile")!)
    ).toEqual({ kind: "profile" });
    expect(shellResourceTarget(findNode(OWNED_TREE, "you-tasks")!)).toEqual({
      kind: "profile",
      tab: "projects",
    });
    expect(shellResourceTarget(findNode(OWNED_TREE, "you-calendar")!)).toEqual({
      kind: "profile",
      tab: "calendar",
    });
    expect(
      shellResourceTarget(findNode(OWNED_TREE, "you-personal-vault")!)
    ).toEqual({ kind: "profile", tab: "vault" });

    expect(shellResourceTarget(findNode(OWNED_TREE, "platform-intelligence")!)).toEqual({
      kind: "agent",
      agentId: "intelligence",
    });
    expect(shellResourceTarget(findNode(OWNED_TREE, "marketplace")!)).toEqual({
      kind: "surface",
      surface: expect.objectContaining({ tab: "marketplace" }),
    });
  });
});

describe("shell deep links", () => {
  it("keeps public resources as visitor-safe deep links", () => {
    expect(
      resolveShellDeepLink(new URLSearchParams("resource=site%3Afeatures"))
    ).toEqual({ kind: "public-resource", resourceId: "site:features" });
  });

  it("resolves dashboard, agent, and top-level surface links", () => {
    expect(resolveShellDeepLink(new URLSearchParams("page=dashboard"))).toEqual({
      kind: "dashboard",
    });
    expect(resolveShellDeepLink(new URLSearchParams("agent=intelligence"))).toEqual({
      kind: "agent",
      agentId: "intelligence",
    });
    expect(resolveShellDeepLink(new URLSearchParams("tab=marketplace"))).toEqual({
      kind: "surface",
      surface: expect.objectContaining({ tab: "marketplace" }),
    });
  });

  it("does not treat internal tabs as top-level surfaces", () => {
    expect(resolveShellDeepLink(new URLSearchParams("tab=seller"))).toBeNull();
  });
});
