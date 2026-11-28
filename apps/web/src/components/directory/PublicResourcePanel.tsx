import { useCallback, useEffect, useMemo, useState } from "react";
import type React from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import {
  BookOpenIcon,
  ExternalLinkIcon,
  StoreIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  isPublicResourceId,
  resourceIdForLegacyPath,
  resourcePathForId,
} from "@/lib/public-resources";
import { cn } from "@/lib/utils";
import { MARKETING_BASE } from "@/pages/marketing/marketingBase";
import MarketingHome from "@/pages/marketing/MarketingHome";
import MarketingFeaturesIndex from "@/pages/marketing/MarketingFeaturesIndex";
import MarketingFeaturePage from "@/pages/marketing/MarketingFeaturePage";
import MarketingMarketplace from "@/pages/marketing/MarketingMarketplace";
import MarketingSellerStorefront from "@/pages/marketing/MarketingSellerStorefront";
import MarketingPricing from "@/pages/marketing/MarketingPricing";
import MarketingDownloads from "@/pages/marketing/MarketingDownloads";
import MarketingTerms from "@/pages/marketing/MarketingTerms";
import MarketingRefund from "@/pages/marketing/MarketingRefund";
import MarketingPrivacy from "@/pages/marketing/MarketingPrivacy";
import MarketingSecurity from "@/pages/marketing/MarketingSecurity";
import MarketingContact from "@/pages/marketing/MarketingContact";

const GITHUB_RESOURCE_ID = "site:github";
const FILE_DOWNLOAD =
  /\.(?:zip|tar|gz|tgz|bz2|xz|7z|dmg|exe|msi|deb|rpm|appimage|apk|pkg|whl|pdf)$/i;

function browserOrigin(): string {
  return typeof window !== "undefined" ? window.location.origin : "http://localhost";
}

function isMarketingPath(pathname: string): boolean {
  const base = MARKETING_BASE.replace(/\/+$/, "");
  if (!base) return pathname.startsWith("/");
  return pathname === base || pathname.startsWith(`${base}/`);
}

/**
 * Public Home resources render the existing marketing pages wholesale. Only
 * MarketingLayout is left out, so the drawer keeps its own chrome.
 */
export function PublicResourcePanel({
  resourceId,
  onOpenResource,
}: {
  resourceId: string;
  onOpenResource: (id: string) => void;
}): React.JSX.Element {
  const outerLocation = useLocation();
  const catalogPath = resourcePathForId(resourceId);
  const [nestedPath, setNestedPath] = useState<string | null>(null);

  useEffect(() => {
    setNestedPath(null);
  }, [resourceId]);

  const pathname = nestedPath ?? catalogPath;

  const syntheticLocation = useMemo(
    () => ({
      ...outerLocation,
      pathname: pathname ?? outerLocation.pathname,
      search: "",
      hash: "",
    }),
    [outerLocation, pathname]
  );

  const handleLinkClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const anchor = (event.target as HTMLElement | null)?.closest?.("a");
      if (!anchor || anchor.hasAttribute("download")) return;

      const target = anchor.getAttribute("target");
      if (target && target.toLowerCase() !== "_self") return;

      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#")) return;

      let url: URL;
      try {
        url = new URL(href, browserOrigin());
      } catch {
        return;
      }
      if (
        (url.protocol !== "http:" && url.protocol !== "https:") ||
        url.origin !== browserOrigin() ||
        FILE_DOWNLOAD.test(url.pathname)
      ) {
        return;
      }

      const id = resourceIdForLegacyPath(url.pathname);
      if (id) {
        event.preventDefault();
        setNestedPath(null);
        onOpenResource(id);
        return;
      }

      if (isMarketingPath(url.pathname)) {
        event.preventDefault();
        setNestedPath(`${url.pathname}${url.search}${url.hash}`);
      }
    },
    [onOpenResource]
  );

  if (resourceId === GITHUB_RESOURCE_ID) {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <Card>
          <CardHeader>
            <CardTitle>GitHub</CardTitle>
            <CardDescription>
              Source code, issues, and releases for GodMode.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              render={
                <a
                  href="https://github.com/ReBoticsAI/GodMode"
                  target="_blank"
                  rel="noreferrer"
                />
              }
            >
              Open repository
              <ExternalLinkIcon />
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!isPublicResourceId(resourceId) || !catalogPath) {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BookOpenIcon />
            </EmptyMedia>
            <EmptyTitle>Resource unavailable</EmptyTitle>
            <EmptyDescription>
              This public resource is not part of the Home catalog.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }

  const base = MARKETING_BASE.replace(/\/+$/, "");

  return (
    <div
      className={cn(
        "min-h-0 flex-1 overflow-y-auto overflow-x-hidden",
        "[&_img]:max-w-full"
      )}
      onClickCapture={handleLinkClick}
    >
      <Routes location={syntheticLocation}>
        <Route path={base || "/"} element={<MarketingHome />} />
        <Route path={`${base}/features`} element={<MarketingFeaturesIndex />} />
        <Route path={`${base}/features/:slug`} element={<MarketingFeaturePage />} />
        <Route path={`${base}/marketplace`} element={<MarketingMarketplace />} />
        <Route
          path={`${base}/marketplace/:handle`}
          element={<MarketingSellerStorefront />}
        />
        <Route path={`${base}/pricing`} element={<MarketingPricing />} />
        <Route path={`${base}/downloads`} element={<MarketingDownloads />} />
        <Route path={`${base}/terms`} element={<MarketingTerms />} />
        <Route path={`${base}/refund`} element={<MarketingRefund />} />
        <Route path={`${base}/privacy`} element={<MarketingPrivacy />} />
        <Route path={`${base}/security`} element={<MarketingSecurity />} />
        <Route path={`${base}/contact`} element={<MarketingContact />} />
        <Route
          path="*"
          element={
            <Empty className="m-4 border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <StoreIcon />
                </EmptyMedia>
                <EmptyTitle>Page unavailable</EmptyTitle>
                <EmptyDescription>
                  This page is not part of the public Home catalog.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          }
        />
      </Routes>
    </div>
  );
}
