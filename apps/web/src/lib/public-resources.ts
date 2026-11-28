import { FEATURE_DOCS } from "@/lib/feature-docs";
import {
  MARKETING_BASE,
  MARKETING_HOME,
} from "@/pages/marketing/marketingBase";

export type PublicResourceNode = {
  id: string;
  label: string;
  /** Legacy marketing path, e.g. /www/features/digital-you. */
  path: string;
  children?: readonly PublicResourceNode[];
};

const GITHUB_PATH = "https://github.com/ReBoticsAI/GodMode";

/** Landing resource opened beside chat when the shell starts. */
export const DEFAULT_PUBLIC_RESOURCE_ID = "site:overview";

function marketingPath(suffix: string): string {
  const base = MARKETING_BASE.replace(/\/+$/, "");
  if (!suffix || suffix === "/") return MARKETING_HOME;
  return `${base}${suffix.startsWith("/") ? suffix : `/${suffix}`}`;
}

/**
 * Legacy paths arrive with or without the marketing prefix and with or without
 * a trailing slash. Normalizing both sides keeps lookups independent of the
 * host that produced the link.
 */
function normalizePath(pathname: string): string {
  let path = String(pathname ?? "").trim();
  const queryOrHash = path.search(/[?#]/);
  if (queryOrHash >= 0) path = path.slice(0, queryOrHash);
  try {
    path = decodeURIComponent(path);
  } catch {
    // Keep the raw path when it is not valid percent encoding.
  }
  path = path.replace(/\/+$/, "");
  if (!path) return "/";

  const bases = ["/www", MARKETING_BASE.replace(/\/+$/, "")].filter(Boolean);
  for (const base of bases) {
    if (path === base) return "/";
    if (path.startsWith(`${base}/`)) return path.slice(base.length) || "/";
  }
  return path;
}

const featureChildren: readonly PublicResourceNode[] = FEATURE_DOCS.filter(
  (doc) => doc.slug !== "_index"
).map((doc) => ({
  id: `site:features:${doc.slug}`,
  label: doc.title,
  path: marketingPath(`/features/${doc.slug}`),
}));

export const PUBLIC_HOME_RESOURCES: readonly PublicResourceNode[] = [
  {
    id: DEFAULT_PUBLIC_RESOURCE_ID,
    label: "Overview",
    path: MARKETING_HOME,
  },
  {
    id: "site:features",
    label: "Features",
    path: marketingPath("/features"),
    children: featureChildren,
  },
  { id: "site:marketplace", label: "Marketplace", path: marketingPath("/marketplace") },
  { id: "site:pricing", label: "Pricing", path: marketingPath("/pricing") },
  { id: "site:downloads", label: "Downloads", path: marketingPath("/downloads") },
  { id: "site:security", label: "Security", path: marketingPath("/security") },
  { id: "site:contact", label: "Contact", path: marketingPath("/contact") },
  { id: "site:terms", label: "Terms", path: marketingPath("/terms") },
  { id: "site:refunds", label: "Refunds", path: marketingPath("/refund") },
  { id: "site:privacy", label: "Privacy", path: marketingPath("/privacy") },
  { id: "site:github", label: "GitHub", path: GITHUB_PATH },
];

const nodesById = new Map<string, PublicResourceNode>();
const idByPath = new Map<string, string>();

function indexNodes(nodes: readonly PublicResourceNode[]): void {
  for (const node of nodes) {
    nodesById.set(node.id, node);
    if (!/^[a-z][a-z\d+.-]*:/i.test(node.path)) {
      const key = normalizePath(node.path);
      if (!idByPath.has(key)) idByPath.set(key, node.id);
    }
    if (node.children) indexNodes(node.children);
  }
}

indexNodes(PUBLIC_HOME_RESOURCES);

export function publicResourceTree(): readonly PublicResourceNode[] {
  return PUBLIC_HOME_RESOURCES;
}

/** Parent ids that must be expanded to reveal the selected resource. */
export function publicResourceAncestorIds(resourceId: string): string[] {
  function find(
    nodes: readonly PublicResourceNode[],
    trail: string[]
  ): string[] | null {
    for (const node of nodes) {
      if (node.id === resourceId) return trail;
      if (!node.children) continue;
      const nested = find(node.children, [...trail, node.id]);
      if (nested) return nested;
    }
    return null;
  }

  return find(PUBLIC_HOME_RESOURCES, []) ?? [];
}

export function resourceIdForLegacyPath(pathname: string): string | undefined {
  return idByPath.get(normalizePath(pathname));
}

export function resourcePathForId(id: string): string | undefined {
  return nodesById.get(id)?.path;
}

export function resourceLabelForId(id: string): string {
  return nodesById.get(id)?.label ?? id;
}

export function isPublicResourceId(value: string): boolean {
  return nodesById.has(value);
}
