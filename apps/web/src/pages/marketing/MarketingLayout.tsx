import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import {
  BookOpenIcon,
  ChevronRightIcon,
  CloudIcon,
  ContactIcon,
  DollarSignIcon,
  DownloadIcon,
  ExternalLinkIcon,
  HomeIcon,
  LayoutGridIcon,
  MenuIcon,
  ScaleIcon,
  ShieldIcon,
  ReceiptIcon,
  StoreIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModeToggle } from "@/components/ModeToggle";
import { Page, PageHeader } from "@/components/PageHeader";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { APP_NAME } from "@/lib/navigation";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { getFeatureDoc } from "@/lib/feature-docs";
import { CLOUD_APP_HOME } from "./cloudAppUrl";
import { MARKETING_BASE, MARKETING_HOME } from "./marketingBase";

export { MARKETING_BASE, MARKETING_HOME } from "./marketingBase";

/** Match feature-doc body scale (text-base), not default Card text-sm. */
export const marketingCardClass = "text-base";
export const marketingCardTitleClass = "text-lg font-semibold leading-snug";
export const marketingCardDescriptionClass = "text-base leading-relaxed";
export const marketingBadgeClass =
  "h-7 w-fit px-3 text-sm font-medium [&_svg]:size-3.5!";
export const marketingSectionTitleClass =
  "text-xl font-semibold tracking-tight text-foreground";
export const marketingSectionDescriptionClass =
  "max-w-5xl text-base leading-relaxed text-muted-foreground";
export const marketingPageDescriptionClass =
  "max-w-5xl text-base leading-relaxed";


const NAV_ITEMS = [
  { to: MARKETING_HOME, end: true, label: "Home", Icon: HomeIcon },
  { to: `${MARKETING_BASE}/features`, label: "Features", Icon: LayoutGridIcon },
  { to: `${MARKETING_BASE}/marketplace`, label: "Marketplace", Icon: StoreIcon },
  { to: `${MARKETING_BASE}/pricing`, label: "Pricing", Icon: DollarSignIcon },
  { to: `${MARKETING_BASE}/downloads`, label: "Downloads", Icon: DownloadIcon },
  { to: `${MARKETING_BASE}/security`, label: "Security", Icon: ShieldIcon },
  { to: `${MARKETING_BASE}/contact`, label: "Contact", Icon: ContactIcon },
  { to: `${MARKETING_BASE}/terms`, label: "Terms", Icon: ScaleIcon },
  { to: `${MARKETING_BASE}/refund`, label: "Refunds", Icon: ReceiptIcon },
  { to: `${MARKETING_BASE}/privacy`, label: "Privacy", Icon: BookOpenIcon },
] as const;

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
    "hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground",
    isActive
      ? "bg-sidebar-accent text-sidebar-accent-foreground"
      : "text-muted-foreground"
  );

function MarketingSidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <>
      <div className="flex w-full justify-center px-2 py-2">
        <NavLink
          to={MARKETING_HOME}
          end
          onClick={onNavigate}
          className="transition-opacity hover:opacity-80"
          aria-label={`Go to ${APP_NAME} marketing home`}
        >
          <img
            src="/marketing/godmode-mark-wordmark.png?v=13"
            alt="ReBoticsAI"
            width={595}
            height={543}
            className="h-24 w-auto max-w-full object-contain dark:invert"
          />
        </NavLink>
      </div>

      <nav
        aria-label="Primary"
        className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-1"
      >
        {NAV_ITEMS.map(({ to, label, Icon, ...rest }) => (
          <NavLink
            key={to}
            to={to}
            end={"end" in rest ? rest.end : false}
            onClick={onNavigate}
            className={navLinkClass}
          >
            <Icon className="size-4 shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-1 pt-2">
        <a
          href={CLOUD_APP_HOME}
          onClick={onNavigate}
          className={navLinkClass({ isActive: false })}
        >
          <CloudIcon className="size-4 shrink-0" />
          Login / Signup
        </a>
        <a
          href="https://github.com/ReBoticsAI/GodMode"
          target="_blank"
          rel="noreferrer"
          onClick={onNavigate}
          className={navLinkClass({ isActive: false })}
        >
          <ExternalLinkIcon className="size-4 shrink-0" />
          GitHub
        </a>
      </div>
    </>
  );
}

type MarketingCrumb = { label: string; to?: string };

function marketingCrumbs(pathname: string): MarketingCrumb[] {
  const home: MarketingCrumb = { label: "Home", to: MARKETING_HOME };
  const isHome =
    pathname === MARKETING_HOME || pathname === `${MARKETING_HOME}/`;
  if (isHome) return [{ label: "Home" }];

  const featurePrefix = `${MARKETING_BASE}/features`;
  const featureMatch = pathname.match(
    new RegExp(`^${featurePrefix.replace(/\//g, "\\/")}(?:\\/([^/]+))?$`)
  );
  if (featureMatch) {
    if (!featureMatch[1]) {
      return [home, { label: "Features" }];
    }
    return [
      home,
      { label: "Features", to: featurePrefix },
      { label: getFeatureDoc(featureMatch[1])?.title ?? "Feature" },
    ];
  }

  const marketplacePrefix = `${MARKETING_BASE}/marketplace`;
  const sellerMatch = pathname.match(
    new RegExp(`^${marketplacePrefix.replace(/\//g, "\\/")}\\/([^/]+)$`)
  );
  if (sellerMatch) {
    return [
      home,
      { label: "Marketplace", to: marketplacePrefix },
      { label: sellerMatch[1] },
    ];
  }

  const item = NAV_ITEMS.find(
    (n) =>
      n.to !== MARKETING_HOME &&
      (pathname === n.to || pathname.startsWith(`${n.to}/`))
  );
  if (item) return [home, { label: item.label }];
  return [home, { label: "Page" }];
}

function MarketingHeader({ onOpenNav }: { onOpenNav?: () => void }) {
  const { pathname } = useLocation();
  const crumbs = useMemo(() => marketingCrumbs(pathname), [pathname]);
  const current = crumbs[crumbs.length - 1]?.label ?? "Home";

  return (
    <header className="flex h-9 shrink-0 items-center gap-2 border-b border-border/70 bg-background/70 px-2 text-xs backdrop-blur sm:px-3">
      {onOpenNav ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="-ml-1 shrink-0 lg:hidden"
          onClick={onOpenNav}
          aria-label="Open navigation menu"
        >
          <MenuIcon />
        </Button>
      ) : null}
      <nav
        aria-label="Breadcrumb"
        className="flex min-w-0 flex-1 items-center gap-1 truncate text-muted-foreground"
      >
        <span className="truncate font-medium text-foreground sm:hidden">
          {current}
        </span>
        <ol className="hidden min-w-0 items-center gap-1 sm:flex">
          {crumbs.map((crumb, index) => {
            const isLast = index === crumbs.length - 1;
            return (
              <li
                key={`${crumb.label}-${index}`}
                className="inline-flex min-w-0 items-center gap-1"
              >
                {index > 0 ? (
                  <ChevronRightIcon className="size-3 shrink-0 opacity-50" />
                ) : null}
                {isLast || !crumb.to ? (
                  <span
                    className={cn(
                      "truncate",
                      isLast && "font-medium text-foreground"
                    )}
                    aria-current={isLast ? "page" : undefined}
                  >
                    {crumb.label}
                  </span>
                ) : (
                  <Link
                    to={crumb.to}
                    className="truncate transition-colors hover:text-foreground"
                  >
                    {crumb.label}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
      <ModeToggle className="shrink-0" />
    </header>
  );
}

function MarketingFooter() {
  return (
    <footer className="flex h-9 shrink-0 items-center gap-3 border-t border-border/70 bg-background/40 px-3 font-mono text-xs uppercase tracking-wide text-muted-foreground">
      <span className="truncate text-[10px] normal-case tracking-normal">
        {APP_NAME}
      </span>
    </footer>
  );
}

/**
 * Same shell as the authenticated app: left sidebar rail, header breadcrumb,
 * scrollable main, mono footer. Public marketing routes only.
 */
export function MarketingLayout() {
  const isMobile = useIsMobile();
  const [navOpen, setNavOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    setNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!isMobile) setNavOpen(false);
  }, [isMobile]);

  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground">
      <aside className="hidden h-dvh w-56 shrink-0 flex-col gap-2 border-r border-border/70 bg-sidebar p-3 text-sidebar-foreground lg:flex">
        <MarketingSidebarContent />
      </aside>

      <Sheet open={navOpen} onOpenChange={setNavOpen}>
        <SheetContent
          side="left"
          className="flex w-72 max-w-[85vw] flex-col gap-2 bg-sidebar p-3 text-sidebar-foreground"
        >
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <MarketingSidebarContent onNavigate={() => setNavOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="relative flex min-w-0 flex-1 flex-col">
        <MarketingHeader onOpenNav={() => setNavOpen(true)} />
        <main className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          <Outlet />
        </main>
        <MarketingFooter />
      </div>
    </div>
  );
}

export function MarketingProse({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Page>
      <PageHeader
        title={title}
        description={description}
        descriptionClassName={marketingPageDescriptionClass}
      />
      <div className="flex max-w-5xl flex-col gap-4 text-base leading-relaxed text-muted-foreground [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-foreground [&_h3]:mt-4 [&_h3]:mb-2 [&_h3]:text-lg [&_h3]:font-semibold [&_li]:ml-4 [&_li]:list-disc [&_p]:my-1 [&_strong]:text-foreground [&_ul]:my-2 [&_ul]:flex [&_ul]:flex-col [&_ul]:gap-1.5">
        {children}
      </div>
    </Page>
  );
}
