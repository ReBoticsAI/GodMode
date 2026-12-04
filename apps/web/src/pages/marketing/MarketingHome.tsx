import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Page, PageHeader } from "@/components/PageHeader";
import {
  MARKETING_BASE,
  marketingCardClass,
  marketingCardTitleClass,
  marketingPageDescriptionClass,
  marketingSectionDescriptionClass,
} from "./MarketingLayout";
import { cn } from "@/lib/utils";
import {
  GODMODE_CATEGORY,
  GODMODE_MANIFESTO,
  GODMODE_PUBLIC_NAMES,
} from "@/lib/product-copy";

const SELL_LINKS = [
  {
    title: "Free to self-host",
    description:
      "Open source under the GodMode License. Clone it, run it locally, keep your data on your machine.",
    to: `${MARKETING_BASE}/downloads`,
  },
  {
    title: `${GODMODE_PUBLIC_NAMES.inferenceRouter} + ${GODMODE_PUBLIC_NAMES.systems1PromptRouter}`,
    description:
      "Included with the product: multi-provider supply routing and local turn routing. Bring your own keys, or use Cloud Auto when you want it.",
    to: `${MARKETING_BASE}/features/godmode-inference`,
  },
  {
    title: "Marketplace",
    description:
      "Install Official and Community packs. Earn by selling plugins, skills, and surfaces to other GodMode users.",
    to: `${MARKETING_BASE}/marketplace`,
  },
  {
    title: "Cloud when you want it",
    description:
      "Same Command Center, hosted. Sign up for convenience without giving up the self-host path.",
    to: `${MARKETING_BASE}/pricing`,
  },
  {
    title: GODMODE_PUBLIC_NAMES.digitalYou,
    description:
      "Your twin stand-in. Shares Calendar, Tasks, and Vault with you, and works while you are away.",
    to: `${MARKETING_BASE}/features/digital-you`,
  },
  {
    title: "Chat-first home",
    description:
      "One Directory, one chat, one drawer for you, your people, and your agents. Not a scattered multi-app desk.",
    to: `${MARKETING_BASE}/features/chat-panel`,
  },
] as const;

export default function MarketingHome() {
  return (
    <Page>
      <PageHeader
        align="center"
        title={
          <img
            src="/marketing/godmode-wordmark.png?v=1"
            alt="GodMode"
            width={992}
            height={280}
            fetchPriority="high"
            className="h-42 w-auto max-w-full object-contain sm:h-48 dark:invert"
          />
        }
        description={GODMODE_MANIFESTO}
        descriptionClassName={marketingPageDescriptionClass}
      />

      <Card className={cn(marketingCardClass, "gap-0 overflow-hidden py-0")}>
        <video
          className="aspect-video w-full bg-black object-cover object-top"
          width={1280}
          height={720}
          poster="/marketing/godmode-hero-poster.png?v=2"
          autoPlay
          muted
          loop
          playsInline
          controls
          preload="metadata"
        >
          <source src="/marketing/godmode-hero.webm?v=2" type="video/webm" />
        </video>
        <CardHeader className="gap-2 px-4 py-6 sm:px-6">
          <CardTitle className={cn(marketingCardTitleClass, "text-2xl sm:text-3xl")}>
            {GODMODE_CATEGORY}
          </CardTitle>
          <p className={marketingSectionDescriptionClass}>
            One chat-first home for you, your people, and your agents. Free to self-host,
            with Marketplace to earn, routers included, and Cloud when you want convenience.
          </p>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2 px-4 pb-6 sm:px-6">
          <Button render={<Link to="/login?signup=1" />}>Signup / Login</Button>
          <Button variant="outline" render={<Link to={`${MARKETING_BASE}/features`} />}>
            Features
          </Button>
          <Button variant="outline" render={<Link to={`${MARKETING_BASE}/downloads`} />}>
            Downloads
          </Button>
          <Button variant="outline" render={<Link to={`${MARKETING_BASE}/pricing`} />}>
            Pricing
          </Button>
        </CardContent>
      </Card>

      <section className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {SELL_LINKS.map((item) => (
            <Card
              key={item.to}
              className={cn(marketingCardClass, "transition-colors hover:bg-muted/40")}
            >
              <Link
                to={item.to}
                className="block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <CardHeader>
                  <CardTitle className={marketingCardTitleClass}>{item.title}</CardTitle>
                  <p className={marketingSectionDescriptionClass}>{item.description}</p>
                </CardHeader>
              </Link>
            </Card>
          ))}
        </div>
      </section>
    </Page>
  );
}
