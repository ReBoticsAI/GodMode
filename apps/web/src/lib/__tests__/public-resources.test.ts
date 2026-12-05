import { describe, expect, it } from "vitest";
import { FEATURE_DOCS, FEATURE_SECTION_ORDER } from "@/lib/feature-docs";
import { MARKETING_BASE } from "@/pages/marketing/marketingBase";
import {
  DEFAULT_PUBLIC_RESOURCE_ID,
  PUBLIC_HOME_RESOURCES,
  featureSectionResourceId,
  isPublicResourceId,
  publicResourceAncestorIds,
  publicResourceTree,
  resourceIdForLegacyPath,
  resourceLabelForId,
  resourcePathForId,
} from "../public-resources";

const legacyPath = (suffix: string) => `${MARKETING_BASE}${suffix}`;

describe("public resource catalog", () => {
  it("uses the required top-level order", () => {
    expect(PUBLIC_HOME_RESOURCES.map((node) => node.id)).toEqual([
      "site:overview",
      "site:features",
      "site:marketplace",
      "site:pricing",
      "site:downloads",
      "site:security",
      "site:contact",
      "site:terms",
      "site:refunds",
      "site:privacy",
      "site:github",
    ]);
    expect(publicResourceTree()).toBe(PUBLIC_HOME_RESOURCES);
    expect(DEFAULT_PUBLIC_RESOURCE_ID).toBe("site:overview");
  });

  it("groups feature children into collapsible section folders", () => {
    const features = PUBLIC_HOME_RESOURCES.find((node) => node.id === "site:features");
    expect(features?.children?.every((child) => child.folder === true)).toBe(true);
    expect(features?.children?.length).toBeGreaterThan(1);

    const knownOrder = FEATURE_SECTION_ORDER.filter((section) =>
      FEATURE_DOCS.some((doc) => doc.slug !== "_index" && doc.section === section)
    );
    expect(features?.children?.slice(0, knownOrder.length).map((child) => child.label)).toEqual(
      knownOrder
    );

    const leafIds =
      features?.children?.flatMap((section) =>
        (section.children ?? []).map((leaf) => leaf.id)
      ) ?? [];
    expect(leafIds).toContain("site:features:wiki");
    expect(leafIds).toContain("site:features:digital-you");
    expect(leafIds).toHaveLength(
      FEATURE_DOCS.filter((doc) => doc.slug !== "_index").length
    );
  });

  it("reports ancestors for nested resource selection including section folders", () => {
    expect(publicResourceAncestorIds("site:features:digital-you")).toEqual([
      "site:features",
      featureSectionResourceId("Platform and agents"),
    ]);
    expect(publicResourceAncestorIds("site:features:godmode-overview")).toEqual([
      "site:features",
      featureSectionResourceId("Hubs"),
    ]);
    expect(publicResourceAncestorIds("site:overview")).toEqual([]);
    expect(publicResourceAncestorIds("site:not-real")).toEqual([]);
  });

  it("maps legacy paths with and without /www or a trailing slash", () => {
    expect(resourceIdForLegacyPath("/")).toBe("site:overview");
    expect(resourceIdForLegacyPath("/www")).toBe("site:overview");
    expect(resourceIdForLegacyPath("/www/")).toBe("site:overview");

    for (const prefix of ["", "/www"]) {
      expect(resourceIdForLegacyPath(`${prefix}/features`)).toBe("site:features");
      expect(resourceIdForLegacyPath(`${prefix}/features/`)).toBe("site:features");
      expect(resourceIdForLegacyPath(`${prefix}/features/digital-you`)).toBe(
        "site:features:digital-you"
      );
      expect(resourceIdForLegacyPath(`${prefix}/features/wiki`)).toBe(
        "site:features:wiki"
      );
      expect(resourceIdForLegacyPath(`${prefix}/marketplace`)).toBe(
        "site:marketplace"
      );
      expect(resourceIdForLegacyPath(`${prefix}/pricing`)).toBe("site:pricing");
      expect(resourceIdForLegacyPath(`${prefix}/refund`)).toBe("site:refunds");
    }
  });

  it("returns synthetic paths and labels for known ids", () => {
    expect(resourcePathForId("site:features:digital-you")).toBe(
      legacyPath("/features/digital-you")
    );
    expect(resourcePathForId("site:refunds")).toBe(legacyPath("/refund"));
    expect(resourcePathForId("site:github")).toBe(
      "https://github.com/ReBoticsAI/GodMode"
    );
    expect(resourceLabelForId("site:features:wiki")).toBe("Wiki");
    expect(isPublicResourceId("site:overview")).toBe(true);
    expect(isPublicResourceId(featureSectionResourceId("Hubs"))).toBe(true);
  });

  it("handles unknown ids and paths", () => {
    expect(resourcePathForId("site:not-real")).toBeUndefined();
    expect(resourceIdForLegacyPath("/www/not-a-resource")).toBeUndefined();
    expect(isPublicResourceId("site:not-real")).toBe(false);
    expect(resourceLabelForId("site:not-real")).toBe("site:not-real");
  });
});
