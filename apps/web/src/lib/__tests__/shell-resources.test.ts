import { describe, expect, it } from "vitest";
import {
  legacySettingsVaultHref,
  normalizeVaultInferenceSub,
  normalizeVaultTab,
  platformVaultHref,
  VAULT_PATH,
  type StructureNode,
} from "@/lib/navigation";
import { flattenStructureNodes } from "@/lib/structure-adapters";
import {
  agentIdForStructureNode,
  buildPluginContributionSections,
  buildShellResourceGroups,
  collectShellNodeAgentIds,
  findDashboardNode,
  groupShellNodesByAgentOwner,
  isPathUnderPluginNodes,
  isPluginPageDrawerUnderOwners,
  isPublicSiteOwner,
  personalAgentDrawerSection,
  primaryPluginStructureNode,
  resolveShellDeepLink,
  shellResourceLabel,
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
    icon: "brain",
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
        id: "you-digital",
        label: "Digital You",
        kind: "persona",
        icon: "bot",
        parentId: "you",
        ownerKind: "person",
        ownerId: "self",
        sortOrder: 1,
        children: [
          "workflows",
          "hooks",
          "schedules",
          "events",
          "benchmarks",
          "knowledge",
        ].map((kind, index) =>
          node({
            id: `you-digital-${kind}`,
            label: kind[0]!.toUpperCase() + kind.slice(1),
            kind,
            parentId: "you-digital",
            ownerKind: "person",
            ownerId: "self",
            sortOrder: index,
          })
        ),
      }),
      ...[
        ["you-tasks", "Tasks", "tasks", 2],
        ["you-calendar", "Calendar", "calendar", 3],
        ["you-personal-vault", "Vault", "personal-vault", 4],
      ].map(([id, label, kind, sortOrder]) =>
        node({
          id: id as string,
          label: label as string,
          kind: kind as string,
          parentId: "you",
          icon: id === "you-personal-vault" ? "vault" : "folder",
          ownerKind: "person",
          ownerId: "self",
          sortOrder: sortOrder as number,
        })
      ),
      node({
        id: "you-canvas",
        label: "Canvas",
        kind: "canvas",
        icon: "layers",
        parentId: "you",
        ownerKind: "person",
        ownerId: "self",
        sortOrder: 5,
      }),
      node({
        id: "you-contacts",
        label: "Contacts",
        kind: "contacts",
        parentId: "you",
        ownerKind: "person",
        ownerId: "self",
        sortOrder: 6,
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
        sortOrder: 0,
      }),
      node({
        id: "platform-wiki",
        label: "Wiki",
        kind: "wiki",
        parentId: "platform",
        agentId: "intelligence",
        ownerKind: "agent",
        ownerId: "intelligence",
        sortOrder: 1,
      }),
      ...[
        ["platform-records", "Records", "records", 2],
        ["platform-shared", "Shared", "shared", 3],
        ["platform-settings", "Settings", "settings", 4],
      ].map(([id, label, kind, sortOrder]) =>
        node({
          id: id as string,
          label: label as string,
          kind: kind as string,
          parentId: "platform",
          agentId: "intelligence",
          ownerKind: "agent",
          ownerId: "intelligence",
          sortOrder: sortOrder as number,
        })
      ),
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
    label: "Cloud Chat",
    kind: "system",
    icon: "cloud",
    ownerKind: "system",
    ownerId: "cloud",
    sortOrder: 60,
  }),
  node({
    id: "install",
    label: "Local Chat",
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
      homeLabel: "Alex",
      isAdmin: false,
    });
    expect(groups.map((g) => g.title)).toEqual([
      "Alex",
      "Platform",
      "Marketplace",
      "People",
      "Agents",
      "Cloud Chat",
      "Local Chat",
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
      "Digital You",
      "Tasks",
      "Calendar",
      "Vault",
      "Canvas",
      "Contacts",
    ]);
    expect(groups[1].nodes.map((n) => n.label)).toEqual([
      "Intelligence",
      "Wiki",
      "Records",
      "Shared",
      "Settings",
    ]);
    expect(groups[1].nodes[0]?.children).toEqual([]);
    expect(groups[2].title).toBe("Marketplace");
    expect(groups[2].ownerId).toBe("marketplace");
  });

  it("coalesces legacy personal plugin roots into one User section", () => {
    const roots: StructureNode[] = [
      node({
        id: "trading",
        label: "Trading",
        kind: "placeholder",
        icon: "trending-up",
        ownerKind: "person",
        ownerId: "self",
        builtIn: false,
        sortOrder: 0,
        children: [
          node({
            id: "sierra-chart",
            label: "Sierra Chart",
            kind: "agent",
            builtIn: false,
            sortOrder: 0,
          }),
        ],
      }),
      node({
        id: "you",
        label: "You",
        kind: "person",
        icon: "brain",
        ownerKind: "person",
        ownerId: "self",
        builtIn: true,
        sortOrder: 10,
        children: [
          node({
            id: "you-dashboard",
            label: "Dashboard",
            kind: "dashboard",
            builtIn: true,
            sortOrder: 0,
          }),
        ],
      }),
    ];

    const groups = buildShellResourceGroups(roots, {
      homeLabel: "Alex",
      isAdmin: false,
    });
    const personGroups = groups.filter((group) => group.key === "person");
    expect(personGroups).toHaveLength(1);
    expect(personGroups[0].title).toBe("Alex");
    expect(personGroups[0].icon).toBe("brain");
    expect(personGroups[0].nodes.map((n) => n.id)).toEqual([
      "you-dashboard",
      "sierra-chart",
    ]);
  });

  it("hides plugin-contributed sections from the personal plane", () => {
    const roots: StructureNode[] = [
      node({
        id: "you",
        label: "You",
        kind: "person",
        icon: "brain",
        ownerKind: "person",
        ownerId: "self",
        sortOrder: 10,
        children: [
          node({
            id: "you-dashboard",
            label: "Dashboard",
            kind: "dashboard",
            parentId: "you",
            builtIn: true,
            sortOrder: 0,
          }),
          node({
            id: "trading",
            label: "Trading",
            kind: "placeholder",
            parentId: "you",
            sortOrder: 1,
            children: [
              node({
                id: "trading-sierra",
                label: "Sierra Chart",
                kind: "placeholder",
                parentId: "trading",
                agentId: "sierra-chart",
              }),
              node({
                id: "trading-polymarket",
                label: "Polymarket",
                kind: "placeholder",
                parentId: "trading",
                agentId: "polymarket",
              }),
              node({
                id: "trading-trump-tracker",
                label: "Trump Tracker",
                kind: "placeholder",
                parentId: "trading",
                agentId: "trump-tracker",
              }),
            ],
          }),
        ],
      }),
    ];

    const groups = buildShellResourceGroups(roots, {
      homeLabel: "Alex",
      isAdmin: false,
      hiddenNodeIds: new Set(["trading", "trading-sierra", "trading-polymarket"]),
    });
    expect(groups[0].nodes.map((n) => n.id)).toEqual([
      "you-dashboard",
      "trading-trump-tracker",
    ]);
  });

  it("flattens legacy plugin wrappers under the plugin row", () => {
    const trading = findNode(
      [
        node({
          id: "you",
          label: "You",
          kind: "person",
          children: [
            node({
              id: "trading",
              label: "Trading",
              kind: "placeholder",
              parentId: "you",
              children: [
                node({
                  id: "trading-sierra",
                  label: "Sierra Chart",
                  kind: "sierra-dashboard-group",
                  parentId: "trading",
                  agentId: "sierra-chart",
                  children: [
                    node({
                      id: "trading-sierra-trading-plan",
                      label: "Trading Plan",
                      kind: "sierra-trading-plan-group",
                      parentId: "trading-sierra",
                      sortOrder: 1,
                    }),
                    node({
                      id: "trading-sierra-playbooks",
                      label: "Playbooks",
                      kind: "sierra-playbooks-group",
                      parentId: "trading-sierra",
                      sortOrder: 2,
                    }),
                    node({
                      id: "trading-sierra-config",
                      label: "Config",
                      kind: "sierra-config-group",
                      parentId: "trading-sierra",
                      sortOrder: 3,
                    }),
                  ],
                }),
                node({
                  id: "trading-polymarket",
                  label: "Polymarket",
                  kind: "pm-dashboard-group",
                  parentId: "trading",
                  agentId: "polymarket",
                }),
                node({
                  id: "trading-trump-tracker",
                  label: "Trump Tracker",
                  kind: "placeholder",
                  parentId: "trading",
                  agentId: "trump-tracker",
                }),
              ],
            }),
          ],
        }),
      ],
      "trading"
    )!;
    const flat = flattenStructureNodes([trading]);
    const sierraIds = new Set([
      "trading",
      "trading-sierra",
      "trading-sierra-trading-plan",
      "trading-sierra-playbooks",
      "trading-sierra-config",
    ]);
    const sections = buildPluginContributionSections(flat, sierraIds);

    expect(sections.map((n) => n.label)).toEqual([
      "Trading Plan",
      "Playbooks",
      "Config",
    ]);
    expect(sections.some((n) => n.label === "Trading")).toBe(false);
    expect(sections.some((n) => n.label === "Sierra Chart")).toBe(false);
    expect(
      collectShellNodeAgentIds(flat, sierraIds)
    ).toEqual(new Set(["sierra-chart"]));
  });

  it("keeps Polymarket pages unique when only owner ids are allowed", () => {
    const flat = flattenStructureNodes([
      node({
        id: "trading",
        label: "Trading",
        kind: "placeholder",
        children: [
          node({
            id: "trading-polymarket",
            label: "Polymarket",
            kind: "pm-dashboard-group",
            parentId: "trading",
            path: "/trading/polymarket",
            agentId: "polymarket",
            children: [
              node({
                id: "trading-polymarket-trading-plan",
                label: "Trading Plan",
                kind: "pm-trading-plan-group",
                parentId: "trading-polymarket",
                path: "/trading/polymarket/trading-plan",
                sortOrder: 1,
              }),
              node({
                id: "trading-polymarket-playbooks",
                label: "Playbooks",
                kind: "pm-playbooks-group",
                parentId: "trading-polymarket",
                path: "/trading/polymarket/playbooks",
                sortOrder: 2,
              }),
              node({
                id: "trading-polymarket-config",
                label: "Config",
                kind: "pm-config-group",
                parentId: "trading-polymarket",
                path: "/trading/polymarket/config",
                sortOrder: 3,
              }),
            ],
          }),
          node({
            id: "trading-sierra",
            label: "Sierra Chart",
            kind: "sierra-dashboard-group",
            parentId: "trading",
            path: "/trading/sierra",
            agentId: "sierra-chart",
            children: [
              node({
                id: "trading-sierra-trading-plan",
                label: "Trading Plan",
                kind: "sierra-trading-plan-group",
                parentId: "trading-sierra",
                path: "/trading/sierra/trading-plan",
                sortOrder: 1,
              }),
            ],
          }),
        ],
      }),
    ]);
    const ownerOnly = new Set([
      "trading-polymarket",
      "trading-polymarket-trading-plan",
      "trading-polymarket-playbooks",
      "trading-polymarket-config",
    ]);
    const contaminated = new Set([
      ...ownerOnly,
      "trading",
      "trading-sierra-trading-plan",
    ]);
    expect(
      buildPluginContributionSections(flat, contaminated).map((n) => n.label)
    ).toEqual(["Trading Plan", "Playbooks", "Config", "Trading Plan"]);
    expect(
      buildPluginContributionSections(flat, ownerOnly).map((n) => n.label)
    ).toEqual(["Trading Plan", "Playbooks", "Config"]);
    const primary = primaryPluginStructureNode(flat, ownerOnly);
    expect(primary?.id).toBe("trading-polymarket");
    expect(isPathUnderPluginNodes("/trading/polymarket/playbooks", flat, ownerOnly)).toBe(
      true
    );
    expect(isPathUnderPluginNodes("/trading/sierra", flat, ownerOnly)).toBe(false);
  });

  it("resolves agentId from ancestors and matches plugin-page drawer owners", () => {
    const flat = [
      node({
        id: "trading-polymarket",
        label: "Polymarket",
        kind: "pm-dashboard-group",
        parentId: "trading",
        agentId: "polymarket",
        ownerKind: "plugin",
        ownerId: "polymarket",
      }),
      node({
        id: "trading-polymarket-trading-plan",
        label: "Trading Plan",
        kind: "pm-trading-plan-group",
        parentId: "trading-polymarket",
        ownerKind: "plugin",
        ownerId: "polymarket",
      }),
    ];
    const plan = flat.find((n) => n.id === "trading-polymarket-trading-plan")!;
    expect(agentIdForStructureNode(plan, flat)).toBe("polymarket");
    const owners = new Set([
      "trading-polymarket",
      "trading-polymarket-trading-plan",
    ]);
    expect(
      isPluginPageDrawerUnderOwners(
        {
          kind: "plugin-page",
          nodeId: "trading-polymarket-trading-plan",
        },
        owners
      )
    ).toBe(true);
    expect(
      isPluginPageDrawerUnderOwners(
        { kind: "plugin-page", nodeId: "trading-sierra" },
        owners
      )
    ).toBe(false);
    expect(
      isPluginPageDrawerUnderOwners({ kind: "marketplace" }, owners)
    ).toBe(false);
  });

  it("groups agent-owned pages under their durable agent owner", () => {
    const pages = [
      node({
        id: "investments-interactive-brokers",
        label: "Interactive Brokers",
        kind: "placeholder",
        parentId: "agents",
        agentId: "interactive-brokers",
        ownerKind: "agent",
        ownerId: "interactive-brokers",
      }),
      node({
        id: "trading-trump-tracker",
        label: "Trump Tracker",
        kind: "placeholder",
        parentId: "agents",
        ownerKind: "agent",
        ownerId: "trump-tracker",
      }),
      node({
        id: "unowned-page",
        label: "Unowned",
        kind: "placeholder",
        parentId: "agents",
      }),
    ];

    const grouped = groupShellNodesByAgentOwner(
      pages,
      new Set(["interactive-brokers", "trump-tracker"])
    );
    expect([...grouped.byAgent.keys()]).toEqual([
      "interactive-brokers",
      "trump-tracker",
    ]);
    expect(
      grouped.byAgent.get("trump-tracker")?.map((page) => page.id)
    ).toEqual(["trading-trump-tracker"]);
    expect(grouped.unowned.map((page) => page.id)).toEqual(["unowned-page"]);
  });

  it("puts Admin above User for admins", () => {
    const groups = buildShellResourceGroups(OWNED_TREE, {
      homeLabel: "Alex",
      isAdmin: true,
    });
    expect(groups.map((g) => g.title)).toEqual([
      "Admin",
      "Alex",
      "Platform",
      "Marketplace",
      "People",
      "Agents",
      "Cloud Chat",
      "Local Chat",
    ]);
  });

  it("derives the persona row label from the signed-in user", () => {
    expect(
      shellResourceLabel(findNode(OWNED_TREE, "you-digital")!, "Alex")
    ).toBe("Digital Alex");
    expect(
      shellResourceLabel(findNode(OWNED_TREE, "you-tasks")!, "Alex")
    ).toBe("Tasks");
  });

  it("resolves dashboard, persona, agent, and surface targets", () => {
    expect(findDashboardNode(OWNED_TREE)?.id).toBe("you-dashboard");
    expect(
      shellResourceTarget(findDashboardNode(OWNED_TREE)!)
    ).toEqual({ kind: "dashboard" });
    expect(shellResourceTarget(findNode(OWNED_TREE, "you-digital")!)).toEqual({
      kind: "self-agent",
    });
    expect(shellResourceTarget(findNode(OWNED_TREE, "you-tasks")!)).toEqual({
      kind: "surface",
      surface: expect.objectContaining({ tab: "tasks" }),
    });
    expect(shellResourceTarget(findNode(OWNED_TREE, "you-calendar")!)).toEqual({
      kind: "surface",
      surface: expect.objectContaining({ tab: "calendar" }),
    });
    expect(
      shellResourceTarget(findNode(OWNED_TREE, "you-personal-vault")!)
    ).toEqual({
      kind: "surface",
      surface: expect.objectContaining({ tab: "personal-vault" }),
    });
    expect(shellResourceTarget(findNode(OWNED_TREE, "you-canvas")!)).toBeNull();
    expect(
      shellResourceTarget(findNode(OWNED_TREE, "you-digital-workflows")!)
    ).toEqual({
      kind: "surface",
      surface: expect.objectContaining({
        tab: "workflows",
        detail: { tab: "workflows" },
      }),
    });

    expect(shellResourceTarget(findNode(OWNED_TREE, "platform-intelligence")!)).toEqual({
      kind: "agent",
      agentId: "intelligence",
    });
    expect(shellResourceTarget(findNode(OWNED_TREE, "marketplace")!)).toEqual({
      kind: "surface",
      surface: expect.objectContaining({ tab: "marketplace" }),
    });
  });

  it("routes personal and persona surface rows into Agent drawer sections", () => {
    expect(personalAgentDrawerSection(findNode(OWNED_TREE, "you-tasks")!)).toBe(
      "tasks"
    );
    expect(
      personalAgentDrawerSection(findNode(OWNED_TREE, "you-calendar")!)
    ).toBe("calendar");
    expect(
      personalAgentDrawerSection(findNode(OWNED_TREE, "you-digital-workflows")!)
    ).toBe("workflows");
    expect(
      personalAgentDrawerSection(findNode(OWNED_TREE, "you-digital")!)
    ).toBeNull();
    expect(
      personalAgentDrawerSection(findNode(OWNED_TREE, "you-personal-vault")!)
    ).toBeNull();
    expect(
      personalAgentDrawerSection(findNode(OWNED_TREE, "platform-intelligence")!)
    ).toBeNull();
  });

  it("resolves orphaned product surfaces to detail-aware shell targets", () => {
    const apiKeys = shellResourceTarget(
      node({
        id: "platform-api-keys",
        label: "API keys",
        kind: "api-keys",
        parentId: "platform",
      })
    );
    expect(apiKeys).toEqual({
      kind: "surface",
      surface: expect.objectContaining({
        tab: "api-keys",
        detail: { tab: "inference", sub: "api-keys" },
      }),
    });

    const inference = shellResourceTarget(
      node({
        id: "admin-inference",
        label: "Inference supply",
        kind: "inference-supply",
        parentId: "admin",
      })
    );
    expect(inference).toEqual({
      kind: "surface",
      surface: expect.objectContaining({
        tab: "inference-supply",
        detail: { tab: "inference" },
      }),
    });

    const records = shellResourceTarget(
      node({
        id: "platform-records",
        label: "Records",
        kind: "records",
        parentId: "platform",
      })
    );
    expect(records).toEqual({
      kind: "surface",
      surface: expect.objectContaining({ tab: "records" }),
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
    expect(resolveShellDeepLink(new URLSearchParams("tab=api-keys"))).toEqual({
      kind: "surface",
      surface: expect.objectContaining({ tab: "api-keys" }),
    });
    expect(resolveShellDeepLink(new URLSearchParams("tab=write"))).toEqual({
      kind: "surface",
      surface: expect.objectContaining({ tab: "write", path: "/coding" }),
    });
    expect(resolveShellDeepLink(new URLSearchParams("tab=coding"))).toEqual({
      kind: "surface",
      surface: expect.objectContaining({ tab: "write" }),
    });
    expect(resolveShellDeepLink(new URLSearchParams("tab=browser"))).toEqual({
      kind: "surface",
      surface: expect.objectContaining({ tab: "browser", path: "/browser" }),
    });
    expect(resolveShellDeepLink(new URLSearchParams("tab=records"))).toEqual({
      kind: "surface",
      surface: expect.objectContaining({ tab: "records" }),
    });
    expect(resolveShellDeepLink(new URLSearchParams("tab=workflows"))).toEqual({
      kind: "surface",
      surface: expect.objectContaining({ tab: "workflows" }),
    });
    expect(resolveShellDeepLink(new URLSearchParams("tab=knowledge"))).toEqual({
      kind: "surface",
      surface: expect.objectContaining({ tab: "knowledge" }),
    });
  });

  it("does not treat internal tabs as top-level surfaces", () => {
    expect(resolveShellDeepLink(new URLSearchParams("tab=seller"))).toBeNull();
  });

  it("preserves Vault inner-tab detail for shell surfaces", () => {
    expect(
      resolveShellDeepLink(
        new URLSearchParams("tab=platform-vault&vault=inference&sub=api-keys")
      )
    ).toEqual({
      kind: "surface",
      surface: expect.objectContaining({ tab: "platform-vault" }),
      detail: { vault: "inference", sub: "api-keys", tab: null },
    });
  });
});

describe("vault deep-link normalization", () => {
  it("maps legacy surface and tab ids to unified Vault tabs", () => {
    expect(normalizeVaultTab("platform-vault")).toBe("cloud");
    expect(normalizeVaultTab("personal-vault")).toBe("integrations");
    expect(normalizeVaultTab("api-keys")).toBe("inference");
    expect(normalizeVaultTab("billing")).toBe("cloud");
    expect(normalizeVaultTab("accounts")).toBe("wallets");
    expect(normalizeVaultTab("search")).toBe("inference");
    expect(normalizeVaultTab(null)).toBe("integrations");
  });

  it("maps legacy inference subtabs and builds unified hrefs", () => {
    expect(normalizeVaultInferenceSub("optimized")).toBe("supported");
    expect(normalizeVaultInferenceSub(null, "api-keys")).toBe("api-keys");
    expect(normalizeVaultInferenceSub(null, "search")).toBe("search");
    expect(platformVaultHref("cloud")).toBe(`${VAULT_PATH}?tab=cloud`);
    expect(platformVaultHref("api-keys")).toBe(
      `${VAULT_PATH}?tab=inference&sub=api-keys`
    );
  });

  it("redirects legacy Settings Vault URLs without touching other tabs", () => {
    expect(
      legacySettingsVaultHref(new URLSearchParams("tab=vault"))
    ).toBe(`${VAULT_PATH}?tab=inference&sub=subscriptions`);
    expect(
      legacySettingsVaultHref(
        new URLSearchParams("tab=vault&vault=inference&sub=api-keys")
      )
    ).toBe(`${VAULT_PATH}?tab=inference&sub=api-keys`);
    expect(
      legacySettingsVaultHref(new URLSearchParams("vault=cloud"))
    ).toBe(`${VAULT_PATH}?tab=cloud`);
    expect(
      legacySettingsVaultHref(new URLSearchParams("tab=storage"))
    ).toBeNull();
  });
});
