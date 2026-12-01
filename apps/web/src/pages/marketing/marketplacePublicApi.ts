import { CLOUD_APP_ORIGIN } from "./cloudAppUrl";

const COMMERCE_API_PATH = "/api/marketplace/commerce";

/**
 * Unauthenticated Marketplace public JSON (#688).
 * Prefer same-origin Bridge (Vite proxy, SaaS app, self-host) so visitors are not
 * blocked by Cloud CORS. Fall back to Cloud when this host has no /api Bridge.
 */
export function marketplacePublicApiBase(): string {
  return COMMERCE_API_PATH;
}

/** @deprecated Prefer marketplacePublicApiBase(); kept for imports that expect a string. */
export const MARKETPLACE_PUBLIC_API_BASE = COMMERCE_API_PATH;

export type PublicCatalogListing = {
  id: string;
  title?: string;
  description?: string | null;
  kind?: string;
  price_cents?: number;
  currency?: string;
  status?: string;
  catalog_entry_id?: string | null;
  seller_public_handle?: string | null;
};

export type PublicOfficialEntry = {
  id: string;
  name?: string;
  title?: string;
  description?: string;
  priceCents?: number;
  price_cents?: number;
  kind?: string;
};

export type PublicSellerListing = {
  id: string;
  title: string;
  description: string | null;
  kind: string;
  priceCents: number;
  currency: string;
  status: string;
  catalogEntryId: string | null;
  deliveryMode: string | null;
  buyEnabled: boolean;
};

export type PublicSellerStorefront = {
  handle: string;
  storefrontUrl: string;
  listings: PublicSellerListing[];
};

async function fetchMarketplacePublic(path: string): Promise<Response> {
  const relativeUrl = `${COMMERCE_API_PATH}${path}`;
  try {
    const local = await fetch(relativeUrl);
    if (local.ok || local.status === 404) return local;
    // Bridge 5xx / unexpected: try Cloud.
  } catch {
    // No Bridge on this host (static Pages): try Cloud.
  }
  return fetch(`${CLOUD_APP_ORIGIN}${COMMERCE_API_PATH}${path}`);
}

export async function fetchPublicOfficialCatalog(): Promise<{
  entries: PublicOfficialEntry[];
}> {
  const res = await fetchMarketplacePublic("/catalog/official/public");
  if (!res.ok) throw new Error(`Official catalog failed (${res.status})`);
  const json = (await res.json()) as {
    entries?: PublicOfficialEntry[];
    plugins?: PublicOfficialEntry[];
  };
  const entries = json.entries ?? json.plugins ?? [];
  return { entries: Array.isArray(entries) ? entries : [] };
}

export async function fetchPublicCommunityCatalog(): Promise<{
  listings: PublicCatalogListing[];
  entries: PublicOfficialEntry[];
}> {
  const res = await fetchMarketplacePublic("/catalog/community/public");
  if (!res.ok) throw new Error(`Community catalog failed (${res.status})`);
  const json = (await res.json()) as {
    listings?: PublicCatalogListing[];
    entries?: PublicOfficialEntry[];
  };
  return {
    listings: Array.isArray(json.listings) ? json.listings : [],
    entries: Array.isArray(json.entries) ? json.entries : [],
  };
}

export async function fetchPublicSellerStorefront(
  handle: string
): Promise<PublicSellerStorefront | null> {
  const res = await fetchMarketplacePublic(
    `/sellers/${encodeURIComponent(handle)}`
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Seller storefront failed (${res.status})`);
  return (await res.json()) as PublicSellerStorefront;
}

export function cloudBuyListingUrl(listingId: string): string {
  return `${CLOUD_APP_ORIGIN}/marketplace?tab=community&listing=${encodeURIComponent(listingId)}`;
}

export function cloudOfficialMarketplaceUrl(): string {
  return `${CLOUD_APP_ORIGIN}/marketplace?tab=official`;
}

export function cloudCommunityMarketplaceUrl(): string {
  return `${CLOUD_APP_ORIGIN}/marketplace?tab=community`;
}

export function cloudSellUrl(): string {
  return `${CLOUD_APP_ORIGIN}/marketplace?tab=seller`;
}

export function formatPublicPriceCents(cents: number | null | undefined): string {
  const n = Number(cents ?? 0);
  if (!Number.isFinite(n) || n <= 0) return "Free";
  return `$${(n / 100).toFixed(2)}`;
}
