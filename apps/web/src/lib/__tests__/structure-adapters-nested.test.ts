import { describe, expect, it } from "vitest";
import type { StructureNode } from "../navigation";
import {
  nodesToLegacyDepartments,
  resolveRightSidebar,
  flattenStructureNodes,
  nodeFromPath,
} from "../structure-adapters";

function node(
  partial: Partial<StructureNode> &
    Pick<StructureNode, "id" | "label" | "path" | "segment">
): StructureNode {
  return {
    parentId: null,
    kind: "placeholder",
    objectType: null,
    icon: "folder",
    builtIn: false,
    sortOrder: 0,
    agentId: null,
    rightSidebar: null,
    ownerKind: "person",
    ownerId: "self",
    tabs: null,
    children: [],
    ...partial,
  };
}

describe("nodesToLegacyDepartments nested plugin pages", () => {
  it("flattens grandchildren into multi-segment page routes", () => {
    const you = node({
      id: "you",
      label: "You",
      path: "/you",
      segment: "you",
      children: [
        node({
          id: "trading",
          label: "Trading",
          path: "/you/trading",
          segment: "trading",
          parentId: "you",
          children: [
            node({
              id: "trading-plug",
              label: "Plugin",
              path: "/you/trading/plug",
              segment: "plug",
              parentId: "trading",
              kind: "plugin-dashboard-group",
              agentId: "plug",
              rightSidebar: "plug",
              children: [
                node({
                  id: "trading-plug-plan",
                  label: "Plan",
                  path: "/you/trading/plug/plan",
                  segment: "plan",
                  parentId: "trading-plug",
                  kind: "plugin-plan-group",
                }),
              ],
            }),
          ],
        }),
      ],
    });

    const depts = nodesToLegacyDepartments([you]);
    const trading = depts[0]?.divisions.find((d) => d.id === "trading");
    expect(trading?.pages.map((p) => p.segment)).toEqual([
      "",
      "plug",
      "plug/plan",
    ]);
    expect(trading?.pages.find((p) => p.segment === "plug")?.kind).toBe(
      "plugin-dashboard-group"
    );
    expect(trading?.pages.find((p) => p.segment === "plug/plan")?.kind).toBe(
      "plugin-plan-group"
    );
  });

  it("resolveRightSidebar walks ancestors", () => {
    const root = node({
      id: "trading-plug",
      label: "Plugin",
      path: "/you/trading/plug",
      segment: "plug",
      rightSidebar: "plug",
      children: [
        node({
          id: "trading-plug-plan",
          label: "Plan",
          path: "/you/trading/plug/plan",
          segment: "plan",
          parentId: "trading-plug",
        }),
      ],
    });
    const flat = flattenStructureNodes([root]);
    const plan = nodeFromPath("/you/trading/plug/plan", [root]);
    expect(resolveRightSidebar(plan, flat)).toBe("plug");
  });
});
