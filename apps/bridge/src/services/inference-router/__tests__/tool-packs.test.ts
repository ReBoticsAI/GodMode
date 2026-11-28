import { describe, expect, it } from "vitest";
import {
  expandToolNames,
  filterSchemasByToolSet,
  initialAdvertisedToolNames,
  MAX_TOOL_EXPAND_PER_TURN,
  namesForPacks,
  REQUEST_TOOLS_NAME,
  toolPolicyFromToolSet,
} from "../tool-packs.js";

describe("tool-packs", () => {
  it("maps toolSet to coarse toolPolicy", () => {
    expect(toolPolicyFromToolSet("none")).toBe("none");
    expect(toolPolicyFromToolSet("browser")).toBe("light");
    expect(toolPolicyFromToolSet("coding")).toBe("full");
    expect(toolPolicyFromToolSet("full")).toBe("full");
  });

  it("initial advertise includes request_tools except none/full", () => {
    expect(initialAdvertisedToolNames("none")).toEqual([]);
    expect(initialAdvertisedToolNames("full")).toBeNull();
    const browser = initialAdvertisedToolNames("browser")!;
    expect(browser).toContain(REQUEST_TOOLS_NAME);
    expect(browser).toContain("browser_navigate");
    expect(browser).not.toContain("git_status");
  });

  it("filterSchemasByToolSet keeps pack ∪ request_tools", () => {
    const schemas = [
      "browser_navigate",
      "git_status",
      REQUEST_TOOLS_NAME,
      "read_file",
    ].map((name) => ({
      type: "function" as const,
      function: { name, description: "", parameters: {} },
    }));
    const filtered = filterSchemasByToolSet(schemas, "browser");
    expect(filtered.map((s) => s.function.name).sort()).toEqual(
      ["browser_navigate", REQUEST_TOOLS_NAME].sort()
    );
  });

  it("expandToolNames adds packs within ceiling and tracks added", () => {
    const { next, added } = expandToolNames({
      current: ["browser_navigate", REQUEST_TOOLS_NAME],
      ceiling: [
        "browser_navigate",
        "git_status",
        "read_file",
        REQUEST_TOOLS_NAME,
      ],
      packs: ["git"],
    });
    expect(added).toContain("git_status");
    expect(next).toContain("git_status");
    expect(next).not.toContain("read_file");
  });

  it("expandToolNames refuses names outside ceiling", () => {
    const { added } = expandToolNames({
      current: [REQUEST_TOOLS_NAME],
      ceiling: [REQUEST_TOOLS_NAME, "browser_navigate"],
      names: ["git_status"],
    });
    expect(added).toEqual([]);
  });

  it("namesForPacks unions pack lists", () => {
    const names = namesForPacks(["filesystem", "git"]);
    expect(names).toContain("read_file");
    expect(names).toContain("git_commit");
  });

  it("exposes a finite mid-turn expand cap", () => {
    expect(MAX_TOOL_EXPAND_PER_TURN).toBe(2);
  });
});
