import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  defaultPlatformDataDir,
  resolveCloudDbPath,
} from "./services/data-dir-migration.js";

const bridgeDir = path.dirname(fileURLToPath(import.meta.url));

/** Treat blank env values (common after copying `.env.example`) as unset. */
function envNonEmpty(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v ? v : undefined;
}

const repoRoot =
  envNonEmpty("PLATFORM_REPO_ROOT") ??
  path.resolve(bridgeDir, "../../..");

const appDataRoot =
  envNonEmpty("APPDATA") ?? path.join(os.homedir(), "AppData", "Roaming");

const appData =
  envNonEmpty("PLATFORM_DATA_DIR") ?? defaultPlatformDataDir(appDataRoot);

const deploymentModeRaw = (process.env.DEPLOYMENT_MODE ?? "local").toLowerCase();
const deploymentMode =
  deploymentModeRaw === "hub" || deploymentModeRaw === "client"
    ? deploymentModeRaw
    : "local";

const webPublicUrl =
  process.env.WEB_PUBLIC_URL ??
  (deploymentMode === "hub" ? "" : "http://127.0.0.1:5173");

const corsOrigins = (process.env.WEB_ORIGIN ?? (webPublicUrl || "http://127.0.0.1:5173"))
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

/** Marketing hosts that fetch public Marketplace APIs from the Cloud Bridge (#688). */
const MARKETING_CORS_ORIGINS = [
  "https://godmode.software",
  "https://www.godmode.software",
];

function mergeCorsOrigins(base: string[]): string[] {
  const out = [...base];
  const seen = new Set(base);
  const extras: string[] = [...MARKETING_CORS_ORIGINS];
  const business = (process.env.BUSINESS_WEBSITE_URL ?? "").trim().replace(/\/$/, "");
  if (business) extras.push(business);
  for (const o of extras) {
    if (!seen.has(o)) {
      seen.add(o);
      out.push(o);
    }
  }
  return out.length > 0 ? out : ["http://127.0.0.1:5173"];
}

const isHub = deploymentMode === "hub";
const isProduction = deploymentMode === "hub" || deploymentMode === "client";
const installationSurface = (
  process.env.INSTALLATION_SURFACE ?? "developer_source"
).toLowerCase();
/** Official paid multi-tenant hub (ReBotics SaaS). Self-hosted hubs use `private_hub`. */
const isSaas = isHub && installationSurface === "saas";

function defaultCloudMarketplacePublicUrl(suffix: string): string {
  if (process.env.VITEST) return "";
  return `https://app.godmode.software${suffix}`;
}

/**
 * SaaS coding gate (#178): unset defaults on for SaaS, off otherwise.
 * Explicit `true` / `false` always win.
 */
export function resolveSaasAllowCodeAccess(
  raw: string | undefined,
  saas: boolean
): boolean {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "true") return true;
  if (v === "false") return false;
  return saas;
}

export const config = {
  /** local = dev workstation; hub = multi-tenant; client = personal Docker instance. */
  deploymentMode: deploymentMode as "local" | "hub" | "client",
  isHub,
  isClient: deploymentMode === "client",
  isProduction,
  installationSurface,
  isSaas,
  saas: {
    /**
     * Allowed Stripe Price IDs for SaaS Checkout.
     * Prefer monthly/yearly env vars; `STRIPE_SAAS_PRICE_ID` remains a single-plan fallback.
     */
    plans: (() => {
      const monthly = (process.env.STRIPE_SAAS_PRICE_MONTHLY ?? "").trim();
      const yearly = (process.env.STRIPE_SAAS_PRICE_YEARLY ?? "").trim();
      const seller = (process.env.STRIPE_SAAS_PRICE_SELLER_MONTHLY ?? "").trim();
      const legacy = (process.env.STRIPE_SAAS_PRICE_ID ?? "").trim();
      const monthlyInference = (
        process.env.STRIPE_SAAS_PRICE_MONTHLY_INFERENCE ?? ""
      ).trim();
      const monthlyInferencePlus = (
        process.env.STRIPE_SAAS_PRICE_MONTHLY_INFERENCE_PLUS ?? ""
      ).trim();
      const monthlyInferencePro = (
        process.env.STRIPE_SAAS_PRICE_MONTHLY_INFERENCE_PRO ?? ""
      ).trim();
      const yearlyInference = (
        process.env.STRIPE_SAAS_PRICE_YEARLY_INFERENCE ?? ""
      ).trim();
      const yearlyInferencePlus = (
        process.env.STRIPE_SAAS_PRICE_YEARLY_INFERENCE_PLUS ?? ""
      ).trim();
      const yearlyInferencePro = (
        process.env.STRIPE_SAAS_PRICE_YEARLY_INFERENCE_PRO ?? ""
      ).trim();
      const plans: Array<{
        id: string;
        priceId: string;
        label: string;
        amountLabel: string;
        interval: "month" | "year" | "one_time";
        /** Retail Inference credit included each billing period (Cloud with Inference). */
        includedInferenceBudgetUsd?: number;
      }> = [];
      if (monthly) {
        plans.push({
          id: "monthly",
          priceId: monthly,
          label: "Monthly",
          amountLabel: "$9.99/month",
          interval: "month",
        });
      }
      if (yearly) {
        plans.push({
          id: "yearly",
          priceId: yearly,
          label: "Yearly",
          amountLabel: "$74.99/year",
          interval: "year",
        });
      }
      if (monthlyInference) {
        plans.push({
          id: "monthly_inference",
          priceId: monthlyInference,
          label: "Cloud with Inference",
          amountLabel: "$12.99/month",
          interval: "month",
          includedInferenceBudgetUsd: 5,
        });
      }
      if (monthlyInferencePlus) {
        plans.push({
          id: "monthly_inference_plus",
          priceId: monthlyInferencePlus,
          label: "Cloud with Inference Plus",
          amountLabel: "$17.99/month",
          interval: "month",
          includedInferenceBudgetUsd: 10,
        });
      }
      if (monthlyInferencePro) {
        plans.push({
          id: "monthly_inference_pro",
          priceId: monthlyInferencePro,
          label: "Cloud with Inference Pro",
          amountLabel: "$29.99/month",
          interval: "month",
          includedInferenceBudgetUsd: 25,
        });
      }
      if (yearlyInference) {
        plans.push({
          id: "yearly_inference",
          priceId: yearlyInference,
          label: "Cloud with Inference (yearly)",
          amountLabel: "$129/year",
          interval: "year",
          includedInferenceBudgetUsd: 60,
        });
      }
      if (yearlyInferencePlus) {
        plans.push({
          id: "yearly_inference_plus",
          priceId: yearlyInferencePlus,
          label: "Cloud with Inference Plus (yearly)",
          amountLabel: "$179/year",
          interval: "year",
          includedInferenceBudgetUsd: 120,
        });
      }
      if (yearlyInferencePro) {
        plans.push({
          id: "yearly_inference_pro",
          priceId: yearlyInferencePro,
          label: "Cloud with Inference Pro (yearly)",
          amountLabel: "$349/year",
          interval: "year",
          includedInferenceBudgetUsd: 300,
        });
      }
      if (seller) {
        plans.push({
          id: "seller",
          priceId: seller,
          label: "GodMode Seller",
          amountLabel: "$4.99/month",
          interval: "month",
        });
      }
      if (plans.length === 0 && legacy) {
        plans.push({
          id: "default",
          priceId: legacy,
          label: "GodMode Cloud",
          amountLabel: "Paid access",
          interval: "one_time",
        });
      }
      return plans;
    })(),
    /** `payment` (one-time) or `subscription`. Defaults to subscription when plan prices are set. */
    checkoutMode: ((
      process.env.STRIPE_SAAS_CHECKOUT_MODE ??
      ((process.env.STRIPE_SAAS_PRICE_MONTHLY ||
        process.env.STRIPE_SAAS_PRICE_YEARLY ||
        process.env.STRIPE_SAAS_PRICE_SELLER_MONTHLY ||
        process.env.STRIPE_SAAS_PRICE_MONTHLY_INFERENCE ||
        process.env.STRIPE_SAAS_PRICE_YEARLY_INFERENCE)
        ? "subscription"
        : "payment")
    ).toLowerCase() === "subscription"
      ? "subscription"
      : "payment") as "payment" | "subscription",
    webhookSecret: (process.env.STRIPE_WEBHOOK_SECRET ?? "").trim(),
  },
  /** Official cloud hub for marketplace/credits when running in client mode. */
  cloudHubUrl: (process.env.CLOUD_HUB_URL ?? "").replace(/\/$/, ""),
  port: Number(process.env.BRIDGE_PORT ?? 3847),
  host: process.env.BRIDGE_HOST ?? "127.0.0.1",
  web: {
    publicUrl: webPublicUrl || "http://127.0.0.1:5173",
    allowedOrigins: mergeCorsOrigins(corsOrigins),
  },
  /** When true, allow any Origin in non-production (dev convenience). Default: strict WEB_ORIGIN only. */
  corsPermissive: process.env.CORS_PERMISSIVE === "true",
  /** Optional token for cloning private GitHub plugin repos via Marketplace install. */
  githubToken: process.env.GITHUB_TOKEN ?? "",
  /**
   * Background poll for linked Tasks ↔ GitHub Projects boards.
   * Default 1 minute: near-real-time for user-owned boards. Org-owned Projects
   * also receive App `projects_v2_item` webhooks when GitHub emits them.
   */
  githubProjectsSync: {
    pollEnabled: process.env.GITHUB_PROJECTS_SYNC_POLL_ENABLED !== "0",
    pollIntervalMs: Number(
      process.env.GITHUB_PROJECTS_SYNC_POLL_MS ?? 60_000
    ),
  },
  dataDir: appData,
  /** Root directory for per-agent sandboxes ({dataDir}/agents/<agentId>). */
  agentsDir: path.join(appData, "agents"),
  dbPath: path.join(appData, "platform.db"),
  /**
   * Host Cloud DB path (identity, tenants, billing, marketplace, releases).
   * Live file is Cloud.sqlite (boot-migrates from legacy core.sqlite). Open via getCloudDb().
   */
  cloudDbPath: resolveCloudDbPath(appData),
  /**
   * Host Users DB (DMs, Support, Notifications, platform groups).
   * Distinct from per-account User DB files under usersDir.
   */
  hostUsersDbPath: path.join(appData, "Users.sqlite"),
  /**
   * Per-account User DB files ({usersDir}/<userId>.sqlite).
   * Holds Platform Vault Connect keys and future personal-layer continuity.
   * Distinct from Workspace tenant DBs and from host Cloud / Users files.
   */
  usersDir: path.join(appData, "users"),
  /** Per-tenant workspace SQLite files ({tenantsDir}/<tenantId>.sqlite). */
  tenantsDir: path.join(appData, "tenants"),
  /** Per-tenant Intelligence sandbox workspaces ({tenantWorkspacesDir}/<tenantId>/). */
  tenantWorkspacesDir: path.join(appData, "tenant-workspaces"),
  auth: {
    /** Bridge base URL for session cookies (e.g. http://127.0.0.1:3847). */
    publicUrl: process.env.AUTH_PUBLIC_URL ?? `http://127.0.0.1:${process.env.BRIDGE_PORT ?? 3847}`,
    sessionSecret:
      process.env.AUTH_SESSION_SECRET ?? "dev-change-me-in-production",
    sessionTtlDays: Number(process.env.AUTH_SESSION_TTL_DAYS ?? 30),
    /**
     * Dev tooling flag. It does not impersonate the install user.
     * A signed-out browser gets its own temporary account (see visitor-identity).
     */
    allowAnonymous: process.env.AUTH_ALLOW_ANONYMOUS === "true",
    /** Open email/password signup (disabled on hub by default). */
    allowSignup:
      process.env.AUTH_ALLOW_SIGNUP != null
        ? process.env.AUTH_ALLOW_SIGNUP === "true"
        : !isHub,
    /** Comma-separated invite codes required for signup when set (hub). */
    inviteCodes: (process.env.AUTH_INVITE_CODES ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    /** Pre-seeded platform admins: "Name:email,Name:email" (emails must match signup/login). */
    initialAdmins: (process.env.INITIAL_ADMINS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((entry) => {
        const colon = entry.indexOf(":");
        if (colon <= 0) return null;
        return {
          name: entry.slice(0, colon).trim(),
          email: entry.slice(colon + 1).trim().toLowerCase(),
        };
      })
      .filter((a): a is { name: string; email: string } => Boolean(a?.name && a?.email)),
    /** Optional password for INITIAL_ADMINS seed users (local/client only). Empty = no password seeded. */
    initialAdminPassword: process.env.INITIAL_ADMIN_PASSWORD ?? "",
  },
  email: {
    provider: (process.env.EMAIL_PROVIDER ?? "none").toLowerCase() as
      | "none"
      | "resend"
      | "smtp",
    from: process.env.EMAIL_FROM ?? "GodMode <noreply@localhost>",
    resendApiKey: (process.env.RESEND_API_KEY ?? "").trim(),
    smtp: {
      host: process.env.SMTP_HOST ?? "",
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: process.env.SMTP_SECURE === "true",
      user: process.env.SMTP_USER ?? "",
      pass: process.env.SMTP_PASS ?? "",
    },
  },
  oauth: {
    google: {
      clientId: (process.env.OAUTH_GOOGLE_CLIENT_ID ?? "").trim(),
      clientSecret: (process.env.OAUTH_GOOGLE_CLIENT_SECRET ?? "").trim(),
    },
    github: {
      clientId: (process.env.OAUTH_GITHUB_CLIENT_ID ?? "").trim(),
      clientSecret: (process.env.OAUTH_GITHUB_CLIENT_SECRET ?? "").trim(),
    },
    /** Projects sync OAuth (legacy). Prefer githubApp when configured. */
    githubIntegration: {
      clientId: (
        process.env.OAUTH_GITHUB_INTEGRATION_CLIENT_ID ??
        process.env.OAUTH_GITHUB_CLIENT_ID ??
        ""
      ).trim(),
      clientSecret: (
        process.env.OAUTH_GITHUB_INTEGRATION_CLIENT_SECRET ??
        process.env.OAUTH_GITHUB_CLIENT_SECRET ??
        ""
      ).trim(),
    },
  },
  /**
   * GitHub App (sign-in + Connect / Projects + webhooks + Core Support issues).
   * When appId+client+private key are set, this supersedes classic OAuth clients.
   */
  githubApp: {
    appId: (process.env.GITHUB_APP_ID ?? "").trim(),
    clientId: (
      process.env.GITHUB_APP_CLIENT_ID ??
      process.env.OAUTH_GITHUB_CLIENT_ID ??
      ""
    ).trim(),
    clientSecret: (
      process.env.GITHUB_APP_CLIENT_SECRET ??
      process.env.OAUTH_GITHUB_CLIENT_SECRET ??
      ""
    ).trim(),
    /** PEM contents (use \\n for newlines) or leave empty and set privateKeyPath. */
    privateKey: (process.env.GITHUB_APP_PRIVATE_KEY ?? "").trim(),
    privateKeyPath: (process.env.GITHUB_APP_PRIVATE_KEY_PATH ?? "").trim(),
    webhookSecret: (process.env.GITHUB_APP_WEBHOOK_SECRET ?? "").trim(),
    /** URL slug for install links, e.g. godmode-cloud */
    slug: (process.env.GITHUB_APP_SLUG ?? "godmode-cloud").trim(),
    /** Optional fixed install id for ReBoticsAI / platform Core issues */
    platformInstallationId: (
      process.env.GITHUB_APP_PLATFORM_INSTALLATION_ID ?? ""
    ).trim(),
    platformAccountLogin: (
      process.env.GITHUB_APP_PLATFORM_ACCOUNT_LOGIN ?? "ReBoticsAI"
    ).trim(),
  },
  backups: {
    localDir: process.env.BACKUP_LOCAL_DIR ?? "",
    s3: {
      endpoint: (process.env.BACKUP_S3_ENDPOINT ?? "").trim(),
      region: process.env.BACKUP_S3_REGION ?? "auto",
      bucket: (process.env.BACKUP_S3_BUCKET ?? "").trim(),
      accessKeyId: (process.env.BACKUP_S3_ACCESS_KEY_ID ?? "").trim(),
      secretAccessKey: (process.env.BACKUP_S3_SECRET_ACCESS_KEY ?? "").trim(),
      prefix: process.env.BACKUP_S3_PREFIX ?? "godmode/",
    },
  },
  businessWebsiteUrl: (process.env.BUSINESS_WEBSITE_URL ?? "").trim(),
  /**
   * When saas: agent codeAccess + Coding UI (#178).
   * Unset → true on SaaS (opt-out); explicit true/false win; non-SaaS defaults false.
   */
  saasAllowCodeAccess: resolveSaasAllowCodeAccess(
    process.env.PLATFORM_SAAS_ALLOW_CODE_ACCESS,
    isSaas
  ),
  /** When saas: block tenant Local plugin path registration unless true */
  saasAllowLocalPlugins: process.env.PLATFORM_SAAS_ALLOW_LOCAL_PLUGINS === "true",
  /**
   * Layer 3 terminal FS jail (#112).
   * - required: hub/client Linux default (fail closed if bubblewrap missing)
   * - off: local Windows / local Linux default; override with CODING_TERMINAL_SANDBOX=off|required
   */
  codingTerminalSandbox: ((): "required" | "off" => {
    const raw = (process.env.CODING_TERMINAL_SANDBOX ?? "").trim().toLowerCase();
    if (raw === "required" || raw === "off") return raw;
    if (process.platform === "win32") return "off";
    return isHub || deploymentMode === "client" ? "required" : "off";
  })(),
  /**
   * Cursor SDK local sandbox for cursor_cloud built-in Shell/FS (#171 / #112).
   * - required: hub/client Linux default (fail closed if SDK sandbox unsupported)
   * - off: win32 / local default; GodMode customTools still use Bridge Layer 3
   */
  cursorSdkSandbox: ((): "required" | "off" => {
    const raw = (process.env.CURSOR_SDK_SANDBOX ?? "").trim().toLowerCase();
    if (raw === "required" || raw === "off") return raw;
    if (process.platform === "win32") return "off";
    return isHub || deploymentMode === "client" ? "required" : "off";
  })(),
  /**
   * Network inside the terminal sandbox.
   * - none: --unshare-net (local default; no egress)
   * - allowlist: FS jail + --unshare-net + UDS CONNECT allowlist (kernel-enforced)
   * - shared: full host network (FS jail still on)
   *
   * Hub/client (including SaaS) default to allowlist so git_clone / push can
   * reach GitHub via the Bridge CONNECT proxy (#442). Override with
   * CODING_TERMINAL_NET=none to lock interactive terminals to no egress.
   */
  codingTerminalNet: ((): "none" | "shared" | "allowlist" => {
    const raw = (process.env.CODING_TERMINAL_NET ?? "").trim().toLowerCase();
    if (raw === "shared" || raw === "none" || raw === "allowlist") return raw;
    if (isHub || deploymentMode === "client") return "allowlist";
    return "none";
  })(),
  /**
   * Hostnames for CODING_TERMINAL_NET=allowlist (comma-separated).
   * Empty uses built-in npm/GitHub defaults when mode is allowlist.
   */
  codingTerminalEgressHosts: (process.env.CODING_TERMINAL_EGRESS_HOSTS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean),
  /**
   * Layer 4 ephemeral builds (#164 / #112).
   * - off: default; build_plugin stays in-process esbuild
   * - ephemeral: delegate allowlisted npm builds to host build supervisor
   */
  codingBuildMode: ((): "off" | "ephemeral" => {
    const raw = (process.env.CODING_BUILD_MODE ?? "").trim().toLowerCase();
    return raw === "ephemeral" ? "ephemeral" : "off";
  })(),
  codingBuildSupervisorUrl: (process.env.CODING_BUILD_SUPERVISOR_URL ?? "").trim(),
  codingBuildSupervisorToken: (process.env.CODING_BUILD_SUPERVISOR_TOKEN ?? "").trim(),
  /**
   * Layer 4 build-container network (#167).
   * - none: docker --network none (default)
   * - allowlist: bridge + HTTP(S)_PROXY to supervisor CONNECT allowlist (npm/git)
   * shared is rejected (out of scope for builds)
   */
  codingBuildNet: ((): "none" | "allowlist" => {
    const raw = (process.env.CODING_BUILD_NET ?? "").trim().toLowerCase();
    return raw === "allowlist" ? "allowlist" : "none";
  })(),
  /**
   * Per-user runtime box registry (#781). Cloud default isolation unit once enabled.
   * - off: shared Bridge process (today's Local / Cloud baseline)
   * - registry: in-process provision/heartbeat/reclaim prototype (not fleet default)
   */
  userBoxMode: ((): "off" | "registry" => {
    const raw = (process.env.USER_BOX_MODE ?? "").trim().toLowerCase();
    return raw === "registry" ? "registry" : "off";
  })(),
  /**
   * Disposable job throwaways (#780). One throwaway per toolful burst.
   * - off: untrusted bursts stay on shared Bridge Layers 1–4
   * - stub: lifecycle only (tests / Windows without Docker)
   * - supervisor: strong containers via host build supervisor POST /v1/job
   */
  jobThrowawayMode: ((): "off" | "stub" | "supervisor" => {
    const raw = (process.env.JOB_THROWAWAY_MODE ?? "").trim().toLowerCase();
    if (raw === "stub" || raw === "supervisor") return raw;
    return "off";
  })(),
  federation: {
    /** Shared secret peers present to this Bridge's federation API (empty = derive from share grants only). */
    token: process.env.FEDERATION_TOKEN ?? "",
    /** Publicly reachable base URL of this Bridge for remote peers. */
    publicUrl:
      process.env.FEDERATION_PUBLIC_URL ??
      `http://${process.env.BRIDGE_HOST ?? "127.0.0.1"}:${process.env.BRIDGE_PORT ?? 3847}`,
  },
  ipcDir: path.join(appData, "ipc"),
  repoRoot,
  ai: {
    llamaServerBin:
      process.env.LLAMA_SERVER_BIN ??
      path.join(os.homedir(), "llama.cpp", "bin", "llama-server.exe"),
    /**
     * When true, Bridge does not spawn llama-server; it attaches to an
     * already-running OpenAI-compatible server at serverHost:serverPort
     * (e.g. host systemd on a Docker hub).
     */
    external: (process.env.LLAMA_EXTERNAL ?? "false") === "true",
    modelDirs: (
      process.env.LLAMA_MODEL_DIRS ??
      [
        path.join(os.homedir(), "llama.cpp", "models"),
        path.join(os.homedir(), "Downloads"),
      ].join(";")
    )
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean),
    serverHost: process.env.LLAMA_SERVER_HOST ?? "127.0.0.1",
    serverPort: Number(process.env.LLAMA_SERVER_PORT ?? 8080),
    // Gemma 4 trains to 131072 and uses sliding-window attention, so the KV
    // cache stays small even at large contexts (~2GB per 128k slot on a 16GB
    // GPU with full offload). --ctx-size is the TOTAL split across --parallel
    // slots, so 262144 over 2 slots gives each concurrent request the full
    // 128k window (~13.4GB used). Lower if you hit VRAM limits with a different
    // model; 3 slots of 128k would OOM on 16GB.
    defaultCtxSize: Number(process.env.LLAMA_CTX_SIZE ?? 262144),
    defaultGpuLayers: Number(process.env.LLAMA_GPU_LAYERS ?? 99),
    flashAttn: process.env.LLAMA_FLASH_ATTN ?? "on",
    // --- Server launch flags (passed to llama-server) ---
    defaultThreads: Number(process.env.LLAMA_THREADS ?? 0), // 0 = let llama decide
    defaultBatchSize: Number(process.env.LLAMA_BATCH_SIZE ?? 2048),
    defaultUbatchSize: Number(process.env.LLAMA_UBATCH_SIZE ?? 512),
    defaultParallel: Number(process.env.LLAMA_PARALLEL ?? 2),
    defaultJinja: (process.env.LLAMA_JINJA ?? "true") !== "false",
    // Free-form extra llama-server flags appended verbatim to the launch argv.
    // Needed for MoE expert CPU offload (e.g. "--n-cpu-moe 8"), tensor
    // overrides ("-ot exps=CPU"), or KV cache quant ("--cache-type-k q8_0").
    // Quoted tokens are preserved so JSON values (e.g. --chat-template-kwargs)
    // survive intact. Empty by default so existing dense models are unchanged.
    defaultExtraArgs: process.env.LLAMA_EXTRA_ARGS ?? "",
    // --- Sampling / generation defaults (per chat request) ---
    defaultTemperature: Number(process.env.LLAMA_TEMPERATURE ?? 1.0),
    defaultTopP: Number(process.env.LLAMA_TOP_P ?? 0.95),
    defaultTopK: Number(process.env.LLAMA_TOP_K ?? 64),
    defaultMinP: Number(process.env.LLAMA_MIN_P ?? 0.05),
    defaultRepeatPenalty: Number(process.env.LLAMA_REPEAT_PENALTY ?? 1.1),
    defaultPresencePenalty: Number(process.env.LLAMA_PRESENCE_PENALTY ?? 0),
    defaultFrequencyPenalty: Number(process.env.LLAMA_FREQUENCY_PENALTY ?? 0),
    defaultMaxTokens: Number(process.env.LLAMA_MAX_TOKENS ?? 2048),
    defaultSeed: Number(process.env.LLAMA_SEED ?? -1), // -1 = random
    // Base system prompt. Platform context (current page + @mentions) is
    // appended at request time; this is just the persona/instructions block.
    defaultSystemPrompt:
      process.env.LLAMA_SYSTEM_PROMPT ??
      [
        "You are Intelligence, GodMode's built-in AI assistant.",
        "GodMode is the platform; Intelligence is the assistant inside it — never refer to the platform as Intelligence.",
        "Help the user understand their workspace, agents, structure, and automations.",
        "Be concise, actionable, and specific to the data provided. Use markdown formatting.",
        "When you see platform context below, treat it as ground truth for what the user is currently viewing.",
      ].join("\n"),
    defaultEnableThinking: (process.env.LLAMA_ENABLE_THINKING ?? "false") === "true",
    defaultThinkingEfficiency: (process.env.LLAMA_THINKING_EFFICIENCY ?? "normal") as
      | "normal"
      | "low",
    defaultNativeTools: (process.env.LLAMA_NATIVE_TOOLS ?? "true") !== "false",
    /**
     * Minutes after which a `running` ai_prompt_queue row is marked error
     * (worker crash / lost job). Must exceed autonomous turn (4m) and
     * delegate max timeout (5m).
     */
    queueStaleRunningMinutes: Number(
      process.env.AI_QUEUE_STALE_RUNNING_MINUTES ?? 60
    ),
    /**
     * native = OpenAI-style tools via llama-server --jinja;
     * grammar = JSON-schema constrained decoding.
     * External llama-server (Gemma + --jinja) defaults to native — grammar
     * often loops on empty-arg discovery tools like list_subagents.
     */
    defaultToolMode: (process.env.LLAMA_TOOL_MODE ??
      ((process.env.LLAMA_EXTERNAL ?? "false") === "true" ? "native" : "grammar")) as
      | "native"
      | "grammar",
    adaptersDir:
      process.env.LLAMA_ADAPTERS_DIR ??
      path.join(process.cwd(), "apps", "bridge", "data", "ai", "adapters"),
    datasetsDir:
      process.env.LLAMA_DATASETS_DIR ??
      path.join(process.cwd(), "apps", "bridge", "data", "ai", "datasets"),
    /** HuggingFace id for QLoRA base model (must match active GGUF family). */
    trainBaseModel:
      process.env.LLAMA_TRAIN_BASE_MODEL ?? "unsloth/gemma-3-4b-it",
    /** llama.cpp repo root — used to locate convert_lora_to_gguf.py. */
    llamaCppDir: process.env.LLAMA_CPP_DIR ?? path.join(os.homedir(), "llama.cpp"),
  },
  /**
   * Embedding engine. A SMALL llama-server instance pinned to the CPU
   * (`-ngl 0`) so it never touches the GPU that hosts the main model. The
   * embedder powers semantic (RAG) memory retrieval. Feature-flagged: when
   * disabled (the default) nothing spawns and chat/RAG fall back to recency.
   */
  embeddings: {
    /** Master enable flag. When false nothing spawns and RAG falls back to recency. */
    enabled: (process.env.EMBEDDINGS_ENABLED ?? "false") === "true",
    /** Re-launch the embedder on bridge boot when enabled. */
    autoStart: (process.env.EMBEDDINGS_AUTO_START ?? "true") !== "false",
    /**
     * When true, do not spawn embedder llama-server; attach to
     * serverHost:embedderPort (e.g. host systemd on Docker hub).
     */
    external: (process.env.EMBEDDINGS_EXTERNAL ?? "false") === "true",
    serverHost: process.env.EMBEDDINGS_SERVER_HOST ?? "127.0.0.1",
    /**
     * Embedding model (EmbeddingGemma 2). Launch with --embeddings --pooling mean.
     * Same process serves knowledge RAG and Auto router enrich
     * (`GODMODE_ROUTER_EMBED_BASE_URL` → this host:port).
     */
    embedderModelPath:
      process.env.EMBEDDINGS_MODEL_PATH ??
      path.join(os.homedir(), "llama.cpp", "models", "embeddinggemma-2-Q8_0.gguf"),
    embedderPort: Number(process.env.EMBEDDINGS_PORT ?? 8082),
    embedderCtxSize: Number(process.env.EMBEDDINGS_CTX_SIZE ?? 2048),
    /** CPU threads the embedder may use (0 = let llama.cpp decide). */
    threads: Number(process.env.EMBEDDINGS_THREADS ?? 4),
    /** Top-K active memories returned by semantic (cosine) retrieval. */
    ragTopK: Number(process.env.EMBEDDINGS_RAG_TOP_K ?? 12),
    /** Top-K wiki snippets for chat prompt section. */
    wikiRagTopK: Number(process.env.EMBEDDINGS_WIKI_RAG_TOP_K ?? 4),
    /** Top-K code chunks for semantic codebase_search. */
    codeRagTopK: Number(process.env.EMBEDDINGS_CODE_RAG_TOP_K ?? 20),
    /**
     * Shared embed queue (#69 track C). Env override wins; otherwise on for SaaS.
     * When off, writers embed inline (OSS / developer default).
     */
    queueEnabled:
      process.env.EMBEDDINGS_QUEUE_ENABLED === "true"
        ? true
        : process.env.EMBEDDINGS_QUEUE_ENABLED === "false"
          ? false
          : isSaas,
    queuePollMs: Number(process.env.EMBEDDINGS_QUEUE_POLL_MS ?? 750),
    /** Max embed HTTP requests per 10s window (shared llama-server). */
    queueRps: Number(process.env.EMBEDDINGS_QUEUE_RPS ?? 8),
    queueStaleMinutes: Number(process.env.EMBEDDINGS_QUEUE_STALE_MINUTES ?? 15),
    /** Optional in-memory ANN accelerator (#69 track D). */
    annEnabled: (process.env.EMBEDDINGS_ANN_ENABLED ?? "false") === "true",
    annBackend: (process.env.EMBEDDINGS_ANN_BACKEND ?? "hnsw") as "hnsw" | "brute_force",
    /** Use HNSW only when corpus size is at least this many vectors. */
    annMinRows: Number(process.env.EMBEDDINGS_ANN_MIN_ROWS ?? 2000),
    /**
     * Per-job profiles (#69). Unset fields inherit the shared embedder above.
     * Set EMBEDDINGS_CODE_MODEL_PATH / EMBEDDINGS_CODE_PORT to specialize code.
     */
    profiles: {
      memory: {
        modelPath: (process.env.EMBEDDINGS_MEMORY_MODEL_PATH ?? "").trim(),
        port: Number(process.env.EMBEDDINGS_MEMORY_PORT ?? 0) || 0,
        ctxSize: Number(process.env.EMBEDDINGS_MEMORY_CTX_SIZE ?? 0) || 0,
        pooling: (process.env.EMBEDDINGS_MEMORY_POOLING ?? "mean") as
          | "mean"
          | "cls"
          | "none",
      },
      code: {
        modelPath: (process.env.EMBEDDINGS_CODE_MODEL_PATH ?? "").trim(),
        port: Number(process.env.EMBEDDINGS_CODE_PORT ?? 0) || 0,
        ctxSize: Number(process.env.EMBEDDINGS_CODE_CTX_SIZE ?? 0) || 0,
        pooling: (process.env.EMBEDDINGS_CODE_POOLING ?? "mean") as
          | "mean"
          | "cls"
          | "none",
      },
    },
  },
  holdings: {
    /** AES-256-GCM key (hex). Auto-generated to data dir if absent. */
    secretKey: process.env.HOLDINGS_SECRET_KEY ?? "",
    secretKeyPath: path.join(appData, ".holdings-key"),
    moralisApiKey: process.env.MORALIS_API_KEY ?? "",
    paypalClientId: process.env.PAYPAL_CLIENT_ID ?? "",
    paypalClientSecret: process.env.PAYPAL_CLIENT_SECRET ?? "",
    paypalEnv: (process.env.PAYPAL_ENV ?? "sandbox") as "sandbox" | "live",
    /** Moralis-supported EVM chains for portfolio aggregation. */
    cryptoChains: (
      process.env.HOLDINGS_CRYPTO_CHAINS ??
      "eth,polygon,bsc,arbitrum,optimism,base,avalanche"
    )
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  },
  marketplace: {
    /** Official (ReBotics-only) catalog index. Prefer catalog/official/; legacy catalog/index.json still works. */
    officialUrl:
      process.env.MARKETPLACE_OFFICIAL_URL ??
      "https://raw.githubusercontent.com/ReBoticsAI/GodMode-Marketplace/main/catalog/official/index.json",
    /** Community (user seller) gated catalog index. */
    communityUrl:
      process.env.MARKETPLACE_COMMUNITY_URL ??
      "https://raw.githubusercontent.com/ReBoticsAI/GodMode-Marketplace/main/catalog/community/index.json",
    /**
     * Explicit Official file override for catalog authors. Unset means GitHub
     * `catalog/official/index.json` (do not auto-detect a sibling clone).
     */
    localCatalogPath: (process.env.MARKETPLACE_LOCAL_CATALOG_PATH ?? "").trim(),
    /**
     * Explicit Community file override for catalog authors. Unset means GitHub
     * `catalog/community/index.json` (do not auto-detect a sibling clone).
     */
    localCommunityCatalogPath: (process.env.MARKETPLACE_LOCAL_COMMUNITY_CATALOG_PATH ?? "").trim(),
    cacheTtlMs: Number(process.env.MARKETPLACE_CACHE_TTL_MS ?? 300_000),
    /** GitHub/raw catalog GET budget. Misses must fail closed before the proxy 502s. */
    catalogFetchTimeoutMs: Number(process.env.MARKETPLACE_CATALOG_FETCH_TIMEOUT_MS ?? 4000),
    pluginsDir: path.join(appData, "marketplace-plugins"),
    /** Marketplace ToS version buyers/sellers must accept. */
    tosVersion: (process.env.MARKETPLACE_TOS_VERSION ?? "2").trim() || "2",
    /**
     * Public Official catalog on GodMode Cloud (prices + curated pins).
     * Local / private-hub / desktop pull this so paid Official matches Cloud.
     * Set empty to disable the Cloud overlay.
     */
    saasOfficialCatalogUrl: (
      process.env.MARKETPLACE_SAAS_OFFICIAL_URL ??
      defaultCloudMarketplacePublicUrl("/api/marketplace/commerce/catalog/official/public")
    ).trim(),
    /**
     * Public Community shelf on GodMode Cloud (listing ids, prices, clone/live cards).
     * Local / private-hub / desktop pull this so Community matches Cloud.
     * Set empty to disable the Cloud overlay.
     */
    saasCommunityCatalogUrl: (
      process.env.MARKETPLACE_SAAS_COMMUNITY_URL ??
      defaultCloudMarketplacePublicUrl("/api/marketplace/commerce/catalog/community/public")
    ).trim(),
    payments: {
      stripeEnabled: Boolean(
        (process.env.STRIPE_SECRET_KEY ?? "").trim() ||
          (process.env.STRIPE_MARKETPLACE_WEBHOOK_SECRET ?? "").trim() ||
          (process.env.STRIPE_MARKETPLACE_CONNECT_WEBHOOK_SECRET ?? "").trim()
      ),
      stripeWebhookSecret: (process.env.STRIPE_MARKETPLACE_WEBHOOK_SECRET ?? "").trim(),
      /** Connect-scoped webhook secret (direct-charge events on connected accounts). */
      stripeConnectWebhookSecret: (
        process.env.STRIPE_MARKETPLACE_CONNECT_WEBHOOK_SECRET ?? ""
      ).trim(),
      paypalEnabled: Boolean(
        (process.env.PAYPAL_CLIENT_ID ?? process.env.PAYPAL_MARKETPLACE_CLIENT_ID ?? "").trim() &&
          (
            process.env.PAYPAL_CLIENT_SECRET ??
            process.env.PAYPAL_MARKETPLACE_CLIENT_SECRET ??
            ""
          ).trim()
      ),
      paypalClientId: (
        process.env.PAYPAL_MARKETPLACE_CLIENT_ID ??
        process.env.PAYPAL_CLIENT_ID ??
        ""
      ).trim(),
      paypalClientSecret: (
        process.env.PAYPAL_MARKETPLACE_CLIENT_SECRET ??
        process.env.PAYPAL_CLIENT_SECRET ??
        ""
      ).trim(),
      paypalEnv: (process.env.PAYPAL_ENV ?? "sandbox") as "sandbox" | "live",
      paypalWebhookId: (process.env.PAYPAL_MARKETPLACE_WEBHOOK_ID ?? "").trim(),
      cryptoTreasuryAddress: (process.env.MARKETPLACE_CRYPTO_TREASURY_ADDRESS ?? "").trim(),
      cryptoChainId: Number(process.env.MARKETPLACE_CRYPTO_CHAIN_ID ?? 1),
      cryptoAsset: (process.env.MARKETPLACE_CRYPTO_ASSET ?? "USDC").trim() || "USDC",
      /** Platform Connect application fee is fixed at 10% in code. */
      platformFeeBps: 1000,
    },
  },
};

/** Filesystem-safe slug for an agent id (used as the sandbox folder name). */
export function slugAgentId(agentId: string): string {
  return (agentId || "").replace(/[^a-zA-Z0-9._-]/g, "_") || "agent";
}

/**
 * True when Origin is marketing apex/www or a godmode-www Cloudflare Pages preview (#688).
 * Exact WEB_ORIGIN / BUSINESS_WEBSITE_URL values are already in allowedOrigins.
 */
export function isMarketingCorsOrigin(origin: string): boolean {
  try {
    const u = new URL(origin);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    if (host === "godmode.software" || host === "www.godmode.software") return true;
    if (host.endsWith(".pages.dev") && host.includes("godmode-www")) return true;
    return false;
  } catch {
    return false;
  }
}

/** Root sandbox/workspace directory for a single agent. */
export function agentDir(agentId: string): string {
  return path.join(appData, "agents", slugAgentId(agentId));
}

/** Per-agent artifacts directory (real files registered in ai_artifacts). */
export function agentArtifactsDir(agentId: string): string {
  return path.join(agentDir(agentId), "artifacts");
}

/** Per-tenant sandbox root for coding tools (Intelligence self-expansion). */
export function tenantWorkspaceDir(tenantId: string): string {
  return path.join(config.tenantWorkspacesDir, tenantId);
}
