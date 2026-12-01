import { describe, expect, it } from "vitest";
import {
  listMissionSuiteIds,
  listResolvedMissionSuites,
  resolveMissionSuite,
} from "../mission-resolve.js";

describe("mission-resolve CLI builtins", () => {
  it("exposes only the two artifact suites to cli- agents", () => {
    const ids = listMissionSuiteIds(null, { agentId: "cli-opencode" });
    expect(ids).toEqual(
      expect.arrayContaining([
        "dogfood-source-edit",
        "dogfood-plugin-scaffold",
      ])
    );
    expect(ids).not.toContain("dogfood-trivial-faq");
    expect(ids).not.toContain("dogfood-browser-light");
  });

  it("resolves artifact contracts with agent ownership preserved", () => {
    const source = resolveMissionSuite(null, "dogfood-source-edit", {
      agentId: "cli-opencode",
    });
    const plugin = resolveMissionSuite(null, "dogfood-plugin-scaffold", {
      agentId: "cli-opencode",
    });
    expect(source?.contract.artifactGate).toBe("source_edit");
    expect(source?.agentId).toBe("cli-opencode");
    expect(plugin?.contract.artifactGate).toBe("plugin_scaffold");
    expect(plugin?.toolSet).toBe("coding");

    const suites = listResolvedMissionSuites(null, {
      agentId: "cli-claude",
    });
    expect(suites).toHaveLength(2);
    expect(suites.every((s) => s.agentId === "cli-claude")).toBe(true);
  });
});
