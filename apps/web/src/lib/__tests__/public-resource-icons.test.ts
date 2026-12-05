import { describe, expect, it } from "vitest";
import { PUBLIC_HOME_RESOURCES } from "@/lib/public-resources";
import { publicResourceIcon } from "@/lib/public-resource-icons";

describe("public resource icons", () => {
  it("gives every top-level resource an icon", () => {
    for (const node of PUBLIC_HOME_RESOURCES) {
      expect(publicResourceIcon(node.id)).toBeTruthy();
    }
  });

  it("reuses the marketing navigation icons instead of one home icon everywhere", () => {
    const overview = publicResourceIcon("site:overview");
    expect(publicResourceIcon("site:features")).not.toBe(overview);
    expect(publicResourceIcon("site:marketplace")).not.toBe(overview);
    expect(publicResourceIcon("site:pricing")).not.toBe(overview);
    expect(publicResourceIcon("site:security")).not.toBe(overview);
    expect(publicResourceIcon("site:github")).not.toBe(overview);
  });

  it("uses page-specific icons for feature children", () => {
    expect(publicResourceIcon("site:features:wiki")).not.toBe(
      publicResourceIcon("site:features:tasks")
    );
    expect(publicResourceIcon("site:features:digital-you")).not.toBe(
      publicResourceIcon("site:features:godmode-overview")
    );
  });

  it("falls back to a document icon for unknown resources", () => {
    expect(publicResourceIcon("site:unknown")).toBeTruthy();
  });
});
