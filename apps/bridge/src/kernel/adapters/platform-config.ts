import type {
  ActionDef,
  ObjectTypeDef,
  RecordData,
  RecordRow,
} from "@godmode/kernel";
import {
  getPlatformBillingConfig,
  setPlatformBillingKeys,
  testStripeConnection,
  type PlatformBillingConfig,
} from "../../services/platform-billing.js";
import {
  getGodModeInferenceSupplyStatus,
  setGodModeInferenceSupplyKeys,
  type GodModeInferenceSupplyStatus,
} from "../../services/godmode-inference-supply.js";
import {
  defaultTrialBudgetUsd,
  setDefaultTrialBudgetUsd,
} from "../../services/godmode-inference-grants.js";
import {
  markLlmReady,
  markOnboardingComplete,
  resetOnboarding,
} from "../../services/onboarding.js";
import {
  getCursorAuthStatus,
  isCursorSubscriptionReady,
} from "../../services/cursor-subscription.js";
import { config } from "../../config.js";
import type { AppDatabase } from "../../db.js";
import type {
  OperationContext,
  RecordAdapter,
} from "../adapter-registry.js";

export interface PlatformConfigAdapterServices {
  getBillingConfig(): PlatformBillingConfig;
  setBillingConfig(input: {
    secretKey?: string;
    publishableKey?: string;
    creditsPerUsd?: number;
  }): PlatformBillingConfig;
  testBillingConnection(): Promise<{ ok: boolean; detail?: string }>;
  getGodModeInferenceSupply(): GodModeInferenceSupplyStatus;
  setGodModeInferenceSupply(input: {
    deepseekApiKey?: string;
    zaiApiKey?: string;
    zaiCodingApiKey?: string;
    dashscopeApiKey?: string;
    openrouterApiKey?: string;
    groqApiKey?: string;
    googleAiApiKey?: string;
    freeProviderKeys?: Record<string, string | undefined>;
  }): GodModeInferenceSupplyStatus;
  defaultTrialBudgetUsd(): number;
  setDefaultTrialBudgetUsd(usd: number): number;
  getOnboardingStatus?(tenantDb: AppDatabase): {
    completed: boolean;
    llmReady: boolean;
    cursorConnected?: boolean;
    llmStatus?: unknown;
  };
}

const defaultServices: PlatformConfigAdapterServices = {
  getBillingConfig: getPlatformBillingConfig,
  setBillingConfig: setPlatformBillingKeys,
  testBillingConnection: testStripeConnection,
  getGodModeInferenceSupply: getGodModeInferenceSupplyStatus,
  setGodModeInferenceSupply: setGodModeInferenceSupplyKeys,
  defaultTrialBudgetUsd,
  setDefaultTrialBudgetUsd,
};

let services = defaultServices;

/**
 * Parent startup wiring can provide the live LLM-aware onboarding status
 * closure without constructing another manager inside the kernel.
 */
export function configurePlatformConfigAdapterServices(
  next: Partial<PlatformConfigAdapterServices>
): void {
  services = { ...defaultServices, ...next };
}

export function resetPlatformConfigAdapterServices(): void {
  services = defaultServices;
}

function httpError(status: number, message: string): Error {
  return Object.assign(new Error(message), { status });
}

function requireUser(ctx: OperationContext): string {
  if (!ctx.userId) throw httpError(401, "Authenticated user required");
  return ctx.userId;
}

function requireAdmin(ctx: OperationContext): void {
  requireUser(ctx);
  if (!ctx.isAdmin && ctx.source !== "system") {
    throw httpError(403, "Platform administrator required");
  }
}

function record(def: ObjectTypeDef, id: string, data: RecordData): RecordRow {
  return { id, objectType: def.name, data: { id, ...data } };
}

function billingRecord(def: ObjectTypeDef): RecordRow {
  const config = services.getBillingConfig();
  return record(def, "platform-billing", {
    configured: config.configured,
    publishable_key: config.publishableKey,
    credits_per_usd: config.creditsPerUsd,
    has_secret_key: config.hasSecretKey,
  });
}

export const platformBillingConfigAdapter: RecordAdapter = {
  id: "platform_billing_config_service",
  list(_core, def, _query, ctx) {
    requireAdmin(ctx);
    return {
      objectType: def.name,
      records: [billingRecord(def)],
      total: 1,
    };
  },
  get(_core, def, id, ctx) {
    requireAdmin(ctx);
    return id === "platform-billing" ? billingRecord(def) : null;
  },
  actions: {
    configure(_core, def, _id, input, ctx) {
      requireAdmin(ctx);
      services.setBillingConfig({
        secretKey:
          typeof input.secret_key === "string" ? input.secret_key : undefined,
        publishableKey:
          typeof input.publishable_key === "string"
            ? input.publishable_key
            : undefined,
        creditsPerUsd:
          typeof input.credits_per_usd === "number"
            ? input.credits_per_usd
            : undefined,
      });
      return billingRecord(def);
    },
    async test_connection(_core, _def, _id, _input, ctx) {
      requireAdmin(ctx);
      return services.testBillingConnection();
    },
  },
};

function inferenceProviderData(status: {
  connected: boolean;
  source: string;
  masked?: string;
}) {
  return {
    connected: status.connected,
    source: status.source,
    masked: status.masked ?? null,
  };
}

function godModeInferenceRecord(def: ObjectTypeDef): RecordRow {
  const status = services.getGodModeInferenceSupply();
  const bag: Record<string, ReturnType<typeof inferenceProviderData>> = {};
  for (const [id, st] of Object.entries(status.bag ?? {})) {
    bag[id] = inferenceProviderData(st);
  }
  return record(def, "godmode-inference", {
    configured: status.configured,
    deepseek: inferenceProviderData(status.deepseek),
    zai: inferenceProviderData(status.zai),
    zai_coding: inferenceProviderData(status.zaiCoding),
    dashscope: inferenceProviderData(status.dashscope),
    openrouter: inferenceProviderData(status.openrouter),
    groq: inferenceProviderData(status.groq),
    google_ai: inferenceProviderData(status.googleAi),
    bag,
    local: {
      connected: status.local?.connected ?? false,
      ready: status.local?.ready ?? false,
      source: status.local?.source ?? "none",
      masked: status.local?.masked ?? null,
    },
    default_trial_budget_usd: services.defaultTrialBudgetUsd(),
  });
}

export const godModeInferenceConfigAdapter: RecordAdapter = {
  id: "godmode_inference_config_service",
  list(_core, def, _query, ctx) {
    requireAdmin(ctx);
    return {
      objectType: def.name,
      records: [godModeInferenceRecord(def)],
      total: 1,
    };
  },
  get(_core, def, id, ctx) {
    requireAdmin(ctx);
    return id === "godmode-inference" ? godModeInferenceRecord(def) : null;
  },
  actions: {
    configure(_core, def, _id, input, ctx) {
      requireAdmin(ctx);
      const freeProviderKeys: Record<string, string | undefined> = {};
      if (
        input.free_provider_keys &&
        typeof input.free_provider_keys === "object" &&
        !Array.isArray(input.free_provider_keys)
      ) {
        for (const [k, v] of Object.entries(
          input.free_provider_keys as Record<string, unknown>
        )) {
          if (typeof v === "string") freeProviderKeys[k] = v;
        }
      }
      // Also accept admin:<id>_api_key flat fields for bag providers.
      for (const [k, v] of Object.entries(input)) {
        if (typeof v !== "string") continue;
        const m = /^(.+)_api_key$/.exec(k);
        if (!m) continue;
        const id = m[1]!;
        if (
          id === "deepseek" ||
          id === "zai" ||
          id === "zai_coding" ||
          id === "dashscope" ||
          id === "openrouter" ||
          id === "groq" ||
          id === "google_ai"
        ) {
          continue;
        }
        freeProviderKeys[id] = v;
      }
      services.setGodModeInferenceSupply({
        deepseekApiKey:
          typeof input.deepseek_api_key === "string"
            ? input.deepseek_api_key
            : undefined,
        zaiApiKey:
          typeof input.zai_api_key === "string" ? input.zai_api_key : undefined,
        zaiCodingApiKey:
          typeof input.zai_coding_api_key === "string"
            ? input.zai_coding_api_key
            : undefined,
        dashscopeApiKey:
          typeof input.dashscope_api_key === "string"
            ? input.dashscope_api_key
            : undefined,
        openrouterApiKey:
          typeof input.openrouter_api_key === "string"
            ? input.openrouter_api_key
            : undefined,
        groqApiKey:
          typeof input.groq_api_key === "string"
            ? input.groq_api_key
            : undefined,
        googleAiApiKey:
          typeof input.google_ai_api_key === "string"
            ? input.google_ai_api_key
            : undefined,
        freeProviderKeys:
          Object.keys(freeProviderKeys).length > 0
            ? freeProviderKeys
            : undefined,
      });
      if (
        input.default_trial_budget_usd != null &&
        input.default_trial_budget_usd !== ""
      ) {
        services.setDefaultTrialBudgetUsd(
          Number(input.default_trial_budget_usd)
        );
      }
      return godModeInferenceRecord(def);
    },
  },
};

function readFlag(db: AppDatabase, key: string): boolean {
  const row = db
    .prepare(`SELECT value FROM ai_settings WHERE key=?`)
    .get(key) as { value: string } | undefined;
  return row?.value === "true";
}

function onboardingRecord(
  db: AppDatabase,
  def: ObjectTypeDef,
  ctx: OperationContext
): RecordRow {
  const tenantId = ctx.tenantId;
  if (!tenantId) throw httpError(403, "Tenant context required");
  const configured = services.getOnboardingStatus?.(db);
  const cursorConnected = configured?.cursorConnected ?? isCursorSubscriptionReady(db);
  const cursorReadyForTenant =
    cursorConnected &&
    (!config.isHub || getCursorAuthStatus(db).source === "vault");
  return record(def, tenantId, {
    tenant_id: tenantId,
    completed:
      configured?.completed ?? readFlag(db, "onboarding.completed"),
    llm_ready:
      configured?.llmReady ??
      (readFlag(db, "onboarding.llm_ready") || cursorReadyForTenant),
    cursor_connected: cursorConnected,
    llm_status: configured?.llmStatus ?? null,
  });
}

export const tenantOnboardingConfigAdapter: RecordAdapter = {
  id: "tenant_onboarding_config_service",
  list(db, def, _query, ctx) {
    requireUser(ctx);
    return {
      objectType: def.name,
      records: [onboardingRecord(db, def, ctx)],
      total: 1,
    };
  },
  get(db, def, id, ctx) {
    requireUser(ctx);
    return id === ctx.tenantId ? onboardingRecord(db, def, ctx) : null;
  },
  actions: {
    complete(db, def, _id, _input, ctx) {
      requireUser(ctx);
      markOnboardingComplete(db);
      return onboardingRecord(db, def, ctx);
    },
    mark_llm_ready(db, def, _id, _input, ctx) {
      requireUser(ctx);
      markLlmReady(db);
      return onboardingRecord(db, def, ctx);
    },
    reset(db, def, _id, _input, ctx) {
      requireUser(ctx);
      resetOnboarding(db);
      return onboardingRecord(db, def, ctx);
    },
  },
};

const schema = (
  properties: Record<string, unknown>,
  required: string[] = []
): Record<string, unknown> => ({
  type: "object",
  additionalProperties: false,
  properties,
  ...(required.length ? { required } : {}),
});

const action = (
  name: string,
  options: Partial<ActionDef> = {}
): ActionDef => ({
  name,
  label: name
    .split("_")
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join(" "),
  target: "record",
  effect: "write",
  execution: "sync",
  roles: ["owner", "intelligence"],
  inputSchema: schema({}),
  ...options,
});

export const PLATFORM_CONFIG_ACTIONS: Record<string, ActionDef[]> = {
  PlatformBillingConfig: [
    action("configure", {
      confirmation: { required: true },
      sensitiveInputPaths: ["secret_key"],
      inputSchema: schema({
        secret_key: { type: "string" },
        publishable_key: { type: "string" },
        credits_per_usd: { type: "number", minimum: 1 },
      }),
    }),
    action("test_connection", {
      effect: "external",
      execution: "async",
      cancellable: false,
      confirmation: { required: true },
    }),
  ],
  GodModeInferenceConfig: [
    action("configure", {
      confirmation: { required: true },
      sensitiveInputPaths: [
        "deepseek_api_key",
        "zai_api_key",
        "zai_coding_api_key",
        "dashscope_api_key",
        "openrouter_api_key",
        "groq_api_key",
        "google_ai_api_key",
        "free_provider_keys",
      ],
      inputSchema: schema({
        deepseek_api_key: { type: "string" },
        zai_api_key: { type: "string" },
        zai_coding_api_key: { type: "string" },
        dashscope_api_key: { type: "string" },
        openrouter_api_key: { type: "string" },
        groq_api_key: { type: "string" },
        google_ai_api_key: { type: "string" },
        free_provider_keys: { type: "object" },
        default_trial_budget_usd: { type: "number" },
      }),
    }),
  ],
  TenantOnboardingConfig: [
    action("complete"),
    action("mark_llm_ready"),
    action("reset"),
  ],
};

export const platformConfigAdapters = [
  platformBillingConfigAdapter,
  godModeInferenceConfigAdapter,
  tenantOnboardingConfigAdapter,
] as const;
