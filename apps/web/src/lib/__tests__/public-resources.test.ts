import { describe, expect, it } from "vitest";
import { FEATURE_DOCS } from "@/lib/feature-docs";
import { MARKETING_BASE } from "@/pages/marketing/marketingBase";
import {
  DEFAULT_PUBLIC_RESOURCE_ID,
  PUBLIC_HOME_RESOURCES,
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

  it("builds feature children from FEATURE_DOCS without _index", () => {
    const features = PUBLIC_HOME_RESOURCES.find((node) => node.id === "site:features");
    expect(features?.children).toEqual(
      FEATURE_DOCS.filter((doc) => doc.slug !== "_index").map((doc) => ({
        id: `site:features:${doc.slug}`,
        label: doc.title,
        path: legacyPath(`/features/${doc.slug}`),
      }))
    );
    expect(
      features?.children?.some((child) => child.id === "site:features:wiki")
    ).toBe(true);
  });

  it("reports ancestors for nested resource selection", () => {
    expect(publicResourceAncestorIds("site:features:digital-you")).toEqual([
      "site:features",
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
  });

  it("handles unknown ids and paths", () => {
    expect(resourcePathForId("site:not-real")).toBeUndefined();
    expect(resourceIdForLegacyPath("/www/not-a-resource")).toBeUndefined();
    expect(isPublicResourceId("site:not-real")).toBe(false);
    expect(resourceLabelForId("site:not-real")).toBe("site:not-real");
  });
});
