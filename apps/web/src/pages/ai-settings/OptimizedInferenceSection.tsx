import { ExternalLinkIcon, KeyRoundIcon, SparklesIcon } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DeepSeekCard } from "@/pages/ai-settings/DeepSeekCard";
import { ZaiPaygCard } from "@/pages/ai-settings/ZaiPaygCard";
import { QwenDashScopeCard } from "@/pages/ai-settings/QwenDashScopeCard";
import { GroqCard } from "@/pages/ai-settings/GroqCard";
import { OpenRouterCard } from "@/pages/ai-settings/OpenRouterCard";
import { GoogleAiStudioCard } from "@/pages/ai-settings/GoogleAiStudioCard";
import { OpencodeConsoleCard } from "@/pages/ai-settings/OpencodeConsoleCard";
import { OpencodeGoCard } from "@/pages/ai-settings/OpencodeGoCard";
import { TogetherCard } from "@/pages/ai-settings/TogetherCard";
import { FireworksCard } from "@/pages/ai-settings/FireworksCard";
import { useTenant } from "@/lib/tenant-context";

const FREE_SIGNUP_LINKS = [
  {
    name: "Groq",
    href: "https://console.groq.com/",
    note: "Free tier API key",
  },
  {
    name: "OpenRouter",
    href: "https://openrouter.ai/",
    note: "Free / cheap models",
  },
  {
    name: "Google AI Studio",
    href: "https://aistudio.google.com/apikey",
    note: "Gemini free tier API key",
  },
  {
    name: "OpenCode",
    href: "https://opencode.ai/console",
    note: "One Console API key; Models + Go catalogs",
  },
  {
    name: "Together",
    href: "https://api.together.ai/",
    note: "Serverless free credits when available",
  },
  {
    name: "Fireworks",
    href: "https://fireworks.ai/",
    note: "Inference free credits",
  },
] as const;

const PAID_SIGNUP_LINKS = [
  {
    name: "DeepSeek",
    href: "https://platform.deepseek.com/",
    note: "Your account + API key",
  },
  {
    name: "Z.AI API key",
    href: "https://z.ai/",
    note: "Your Z.AI Platform API key",
  },
  {
    name: "Qwen / DashScope",
    href: "https://modelstudio.console.alibabacloud.com/",
    note: "Your Alibaba Cloud Model Studio API key",
  },
] as const;

/**
 * User Inference · Auto supply: Free Inference + paid Vault keys.
 * Platform GodMode Inference · Auto (Admin/env) stays under Admin and is
 * never pooled with these keys.
 */
export function OptimizedInferenceSection({
  vaultAgentId = null,
}: {
  vaultAgentId?: string | null;
}) {
  const { user } = useTenant();
  const isAdmin = Boolean(user?.isAdmin);

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-sm font-medium">User Inference · Auto supply</h2>
        <p className="text-sm text-muted-foreground">
          Your Vault keys only. Same free-provider catalog as Admin GodMode
          Inference, separate key store. One Auto router, plane=user. When
          these Free slots are connected, GodMode Inference · Auto turns off
          for your account (Admins still keep it). OpenCode Zen is retired;
          use Console and Go.
          {isAdmin ? (
            <>
              {" "}
              Platform onboarding keys belong in{" "}
              <button
                type="button"
                className="font-medium text-primary underline-offset-2 hover:underline"
                onClick={() => {
                  window.dispatchEvent(
                    new CustomEvent("godmode:open-admin", {
                      detail: { tab: "inference" },
                    })
                  );
                }}
              >
                Admin → GodMode Inference
              </button>
              .
            </>
          ) : null}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <SparklesIcon className="size-4" />
            Sign up (personal)
          </CardTitle>
          <CardDescription>
            Create provider accounts, then paste keys below. Ask Intelligence to
            drive Browser Use for free signups when you want help.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div>
            <h3 className="mb-2 text-xs font-medium text-muted-foreground">
              Free Inference
            </h3>
            <ul className="flex flex-col gap-2">
              {FREE_SIGNUP_LINKS.map((link) => (
                <li
                  key={link.name}
                  className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm"
                >
                  <a
                    href={link.href}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
                  >
                    {link.name}
                    <ExternalLinkIcon className="size-3" />
                  </a>
                  <span className="text-muted-foreground">{link.note}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="mb-2 text-xs font-medium text-muted-foreground">
              Paid / Supported
            </h3>
            <ul className="flex flex-col gap-2">
              {PAID_SIGNUP_LINKS.map((link) => (
                <li
                  key={link.name}
                  className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm"
                >
                  <a
                    href={link.href}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
                  >
                    {link.name}
                    <ExternalLinkIcon className="size-3" />
                  </a>
                  <span className="text-muted-foreground">{link.note}</span>
                </li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>

      <div>
        <h3 className="mb-2 flex items-center gap-2 text-sm font-medium">
          <KeyRoundIcon className="size-4" />
          Free Inference
        </h3>
        <p className="mb-3 text-sm text-muted-foreground">
          Free-tier friendly keys for User Inference · Auto.
        </p>
        <div className="flex flex-col gap-3">
          <GroqCard vaultAgentId={vaultAgentId} />
          <OpenRouterCard vaultAgentId={vaultAgentId} />
          <GoogleAiStudioCard vaultAgentId={vaultAgentId} />
          <OpencodeConsoleCard vaultAgentId={vaultAgentId} />
          <OpencodeGoCard vaultAgentId={vaultAgentId} />
          <TogetherCard vaultAgentId={vaultAgentId} />
          <FireworksCard vaultAgentId={vaultAgentId} />
        </div>
      </div>

      <div>
        <h3 className="mb-2 flex items-center gap-2 text-sm font-medium">
          <KeyRoundIcon className="size-4" />
          Paid keys
        </h3>
        <p className="mb-3 text-sm text-muted-foreground">
          Supported BYOK that also feeds User Inference · Auto.
        </p>
        <div className="flex flex-col gap-3">
          <DeepSeekCard vaultAgentId={vaultAgentId} />
          <ZaiPaygCard vaultAgentId={vaultAgentId} />
          <QwenDashScopeCard vaultAgentId={vaultAgentId} />
        </div>
      </div>
    </section>
  );
}
