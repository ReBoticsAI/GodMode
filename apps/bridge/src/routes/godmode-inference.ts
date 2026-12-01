import { Router } from "express";
import type { Request, Response } from "express";
import { requireAuth, resolveTenant } from "../services/auth/middleware.js";
import {
  createGodModeInferenceCheckoutSession,
  getGodModeInferencePublicConfig,
  getGodModeInferenceUserStatus,
  handleGodModeInferenceStripeWebhook,
  getAdminGodModeInferenceHealth,
  isGodModeInferencePackPlanId,
} from "../services/godmode-inference-billing.js";
import {
  defaultTrialBudgetUsd,
  listAdminGodModeInferenceGrants,
  patchGodModeInferenceGrantBudget,
  revokeAdminGodModeInferenceGrant,
  setDefaultTrialBudgetUsd,
  toAdminGodModeInferenceGrant,
  topUpGodModeInferenceGrant,
} from "../services/godmode-inference-grants.js";
import { config } from "../config.js";
import {
  assertInferenceCloudReturnUrl,
  claimDelegatedInferenceCheckout,
  claimInferenceCloudCheckout,
  inferenceCheckoutDelegatesToCloud,
  startDelegatedInferenceCheckout,
} from "../services/godmode-inference-cloud-checkout.js";
import {
  applyRosterFromCatalog,
  getAutoRouterAdminSnapshot,
  invalidateRosterBlurbCache,
  resetInferenceRoster,
  setInferenceRoster,
} from "../services/inference-router/index.js";
import {
  listBenchProvidersFromCandidates,
  listFreeCatalogBenchCandidates,
  listSelectedFreeBenchCandidates,
  loadBenchFreeSelection,
  saveBenchFreeSelection,
} from "../services/inference-router/bench-candidates.js";
import { runModelAcceptProbe } from "../services/inference-router/model-accept-probe.js";
import { runBenchPreflight } from "../services/inference-router/bench-preflight.js";
import {
  listBenchScores,
  loadBenchScores,
} from "../services/inference-router/bench-scores.js";
import { listBenchEvents } from "../services/inference-router/bench-events.js";
import {
  BENCH_SUITES,
  listBenchSuiteIds,
  runBenchSuite,
  type BenchSuiteId,
} from "../services/inference-router/bench-runner.js";
import {
  DOGFOOD_SUITES,
  isDogfoodSuiteId,
  listDogfoodSuiteIds,
  replayAutoRouteForMission,
  runDogfoodSuite,
} from "../services/inference-router/dogfood-runner.js";
import {
  isIntelligenceBenchAgent,
  listResolvedMissionSuites,
  normalizeBenchAgentId,
  resolveMissionSuite,
} from "../services/inference-router/mission-resolve.js";
import {
  AUTO_BENCH_ROSTER_ID,
  BENCH_SKILL_IDS,
  getBestRosterForSkill,
  listBenchSkillScores,
  loadBenchSkills,
  type BenchSkillId,
} from "../services/inference-router/bench-skills.js";
import { getInferenceRoster } from "../services/inference-router/roster.js";
import type { ToolSet } from "../services/inference-router/types.js";
import type { AppDatabase } from "../db.js";

const BENCH_TOOL_SETS = new Set<ToolSet>([
  "none",
  "light",
  "browser",
  "filesystem",
  "git",
  "coding",
  "vault",
  "full",
]);

function agentIdFromBenchReq(req: {
  query?: Record<string, unknown>;
  body?: Record<string, unknown>;
}): string {
  const q = req.query?.agentId;
  const b = req.body?.agentId;
  const raw =
    typeof q === "string"
      ? q
      : typeof b === "string"
        ? b
        : "";
  return normalizeBenchAgentId(raw);
}

function trialsFromBenchReq(req: {
  body?: Record<string, unknown>;
}): number | undefined {
  const raw = Number(req.body?.trials);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : undefined;
}

/** Explicit toolSet query, or resolve from suiteId when present. */
function toolSetFromBenchReq(
  req: { query?: Record<string, unknown>; body?: Record<string, unknown> },
  db?: AppDatabase | null,
  agentId?: string
): ToolSet | null {
  const raw =
    typeof req.query?.toolSet === "string"
      ? req.query.toolSet.trim()
      : typeof req.body?.toolSet === "string"
        ? req.body.toolSet.trim()
        : "";
  if (raw && BENCH_TOOL_SETS.has(raw as ToolSet)) return raw as ToolSet;
  const suiteId =
    typeof req.query?.suiteId === "string"
      ? req.query.suiteId.trim()
      : typeof req.body?.suiteId === "string"
        ? req.body.suiteId.trim()
        : "";
  if (!suiteId) return null;
  const mission = resolveMissionSuite(db, suiteId, { agentId });
  if (mission?.toolSet) return mission.toolSet;
  if (isDogfoodSuiteId(suiteId)) {
    return DOGFOOD_SUITES[suiteId].toolSet;
  }
  return null;
}

function mapMissionSuites(
  db?: AppDatabase | null,
  agentId?: string | null
) {
  const scoped = normalizeBenchAgentId(agentId);
  const fromWf = listResolvedMissionSuites(db, { agentId: scoped });
  if (fromWf.length > 0) {
    return fromWf.map((s) => ({
      id: s.id,
      label: s.label,
      workflowId: s.workflowId,
      mode: "dogfood" as const,
      skillId: s.skillId,
      toolSet: s.toolSet,
      agentId: s.agentId,
    }));
  }
  if (!isIntelligenceBenchAgent(scoped)) return [];
  return listDogfoodSuiteIds().map((id) => ({
    id,
    label: DOGFOOD_SUITES[id].label,
    workflowId: id,
    mode: "dogfood" as const,
    skillId: DOGFOOD_SUITES[id].skillId,
    toolSet: DOGFOOD_SUITES[id].toolSet,
    agentId: scoped,
  }));
}

function skillIdsForAgentSuites(
  db: AppDatabase | null | undefined,
  agentId: string
): string[] {
  const fromSuites = mapMissionSuites(db, agentId)
    .map((s) => String(s.skillId ?? ""))
    .filter((id) => id.length > 0);
  if (fromSuites.length > 0) return [...new Set(fromSuites)];
  if (isIntelligenceBenchAgent(agentId)) return [...BENCH_SKILL_IDS];
  return [];
}

function buildAutoSummaryBlock(
  skillScores: ReturnType<typeof listBenchSkillScores>,
  skillId: string
) {
  const pinned = skillScores.filter(
    (r) =>
      r.skillId === skillId &&
      (r.mode ?? "pinned") === "pinned" &&
      (r.experiment ?? "fresh") === "fresh"
  );
  const auto = skillScores.find(
    (r) =>
      r.skillId === skillId &&
      r.rosterId === AUTO_BENCH_ROSTER_ID &&
      (r.mode ?? "auto") === "auto" &&
      (r.experiment ?? "fresh") === "fresh"
  );
  const bestPinned =
    pinned.length > 0
      ? pinned.reduce((a, b) => (a.score >= b.score ? a : b))
      : null;
  const sorted = [...pinned].sort((a, b) => b.score - a.score);
  let executionRank: number | null = null;
  if (auto) {
    executionRank =
      sorted.filter((p) => p.score > auto.score).length + 1;
  }
  return {
    skillId,
    auto: auto
      ? {
          score: auto.score,
          ok: auto.ok,
          latencyMs: auto.latencyMs,
          chosenRosterId: auto.chosenRosterId ?? null,
          chatId: auto.chatId,
          routeDecision: auto.routeDecision,
        }
      : null,
    bestPinned: bestPinned
      ? {
          rosterId: bestPinned.rosterId,
          score: bestPinned.score,
          ok: bestPinned.ok,
        }
      : null,
    executionRank,
    regretVsBest:
      auto && bestPinned != null ? bestPinned.score - auto.score : null,
  };
}

function mapRosterPublic(
  rows: ReturnType<typeof getInferenceRoster>
): Array<{
  id: string;
  provider: string;
  model: string;
  band: string;
  capabilityScore?: number;
  costPer1kIn?: number;
  costPer1kOut?: number;
  capabilities?: string[];
}> {
  return rows.map((e) => ({
    id: e.id,
    provider: e.provider,
    model: e.model,
    band: e.band,
    capabilityScore: e.capabilityScore,
    costPer1kIn: e.costPer1kIn,
    costPer1kOut: e.costPer1kOut,
    capabilities: e.capabilities,
  }));
}
import {
  listActiveFreeProviders,
  listFreeModelsForProvider,
  listAllFreeModelsSnapshots,
  listCatalogModelRows,
  listCatalogProviderProbes,
  persistProbesAfterLive,
  probeConnectedAdminProviders,
  probeProvider,
  syncInferenceModelCatalog,
} from "../services/free-inference-providers/index.js";
import { getGodModeInferenceSupplyStatus } from "../services/godmode-inference-supply.js";

export function createGodModeInferenceRouter(): Router {
  const router = Router();

  router.get("/config", (_req, res) => {
    res.json(getGodModeInferencePublicConfig());
  });

  router.get("/status", requireAuth, (req, res) => {
    const user = req.user!;
    res.json(
      getGodModeInferenceUserStatus(user.id, {
        email: user.email,
        temporary: user.temporary,
        isAdmin: Boolean(user.isAdmin),
      })
    );
  });

  router.post("/checkout", requireAuth, async (req, res) => {
    try {
      const user = req.user!;
      const email = (user.email ?? "").trim().toLowerCase();
      const planId =
        typeof req.body?.planId === "string" ? req.body.planId.trim() : "pack_10";
      const webBase = config.web.publicUrl.replace(/\/$/, "");
      const successUrl =
        typeof req.body?.successUrl === "string" && req.body.successUrl.trim()
          ? req.body.successUrl.trim()
          : `${webBase}/platform-vault?vault=inference&sub=godmode&paid=1&session_id={CHECKOUT_SESSION_ID}`;
      const cancelUrl =
        typeof req.body?.cancelUrl === "string" && req.body.cancelUrl.trim()
          ? req.body.cancelUrl.trim()
          : `${webBase}/platform-vault?vault=inference&sub=godmode`;
      if (inferenceCheckoutDelegatesToCloud()) {
        const session = await startDelegatedInferenceCheckout({
          planId,
          successUrl,
          cancelUrl,
          email:
            user.temporary || email.startsWith("visitor+") ? undefined : user.email,
        });
        res.json(session);
        return;
      }
      if (user.temporary || email.startsWith("visitor+")) {
        res.status(403).json({
          error: "Sign in with an account email before buying GodMode Inference",
        });
        return;
      }
      const session = await createGodModeInferenceCheckoutSession({
        userId: user.id,
        email: user.email,
        planId,
        successUrl,
        cancelUrl,
      });
      res.json(session);
    } catch (err) {
      const status =
        err && typeof err === "object" && "status" in err
          ? Number((err as { status: number }).status) || 500
          : 500;
      res.status(status).json({
        error: err instanceof Error ? err.message : "Checkout failed",
      });
    }
  });

  router.post("/checkout/complete", requireAuth, async (req, res) => {
    const sessionId = String(req.body?.sessionId ?? req.body?.session_id ?? "").trim();
    if (!sessionId) {
      res.status(400).json({ error: "sessionId required" });
      return;
    }
    try {
      const claimed = await claimDelegatedInferenceCheckout(sessionId);
      const grant = topUpGodModeInferenceGrant({
        userId: req.user!.id,
        kind: isGodModeInferencePackPlanId(claimed.planId) ? "pack" : "subscription",
        budgetUsd: claimed.budgetUsd,
        stripeSessionId: sessionId,
      });
      res.json({
        ok: true,
        remainingUsd: grant.budget_usd != null ? grant.budget_usd - grant.spent_usd : null,
      });
    } catch (err) {
      const status =
        err && typeof err === "object" && "status" in err
          ? Number((err as { status: number }).status) || 500
          : 500;
      res.status(status).json({
        error: err instanceof Error ? err.message : "Could not apply Inference payment",
      });
    }
  });

  /** GodMode Cloud: create Stripe Checkout for a Local install. */
  router.post("/cloud-checkout", async (req, res) => {
    if (!config.isSaas) {
      res.status(404).json({ error: "Inference Cloud checkout runs on GodMode Cloud" });
      return;
    }
    try {
      const planId =
        typeof req.body?.planId === "string" ? req.body.planId.trim() : "pack_10";
      const successUrl = assertInferenceCloudReturnUrl(req.body?.successUrl, "success");
      const cancelUrl = assertInferenceCloudReturnUrl(req.body?.cancelUrl, "cancel");
      const email = typeof req.body?.email === "string" ? req.body.email : undefined;
      const session = await createGodModeInferenceCheckoutSession({
        email,
        planId,
        successUrl,
        cancelUrl,
        cloudClaim: true,
      });
      res.json(session);
    } catch (err) {
      const status =
        err && typeof err === "object" && "status" in err
          ? Number((err as { status: number }).status) || 500
          : 500;
      res.status(status).json({
        error: err instanceof Error ? err.message : "Checkout failed",
      });
    }
  });

  router.post("/cloud-checkout/claim", (req, res) => {
    if (!config.isSaas) {
      res.status(404).json({ error: "Inference Cloud checkout runs on GodMode Cloud" });
      return;
    }
    const sessionId = String(req.body?.sessionId ?? req.body?.session_id ?? "").trim();
    if (!sessionId) {
      res.status(400).json({ error: "sessionId required" });
      return;
    }
    try {
      res.json(claimInferenceCloudCheckout(sessionId));
    } catch (err) {
      const status =
        err && typeof err === "object" && "status" in err
          ? Number((err as { status: number }).status) || 500
          : 500;
      res.status(status).json({
        error: err instanceof Error ? err.message : "Claim failed",
      });
    }
  });

  router.get("/admin/health", requireAuth, (req, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: "Admin only" });
      return;
    }
    res.json({
      ...getAdminGodModeInferenceHealth(),
      defaultTrialBudgetUsd: defaultTrialBudgetUsd(),
      deploymentSurface: config.isSaas ? "saas" : "local",
    });
  });

  router.get("/admin/grants", requireAuth, (req, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: "Admin only" });
      return;
    }
    const limit = Number(req.query.limit);
    const status =
      typeof req.query.status === "string" ? req.query.status : null;
    res.json({
      grants: listAdminGodModeInferenceGrants({
        limit: Number.isFinite(limit) ? limit : 50,
        status,
      }),
      defaultTrialBudgetUsd: defaultTrialBudgetUsd(),
    });
  });

  /** Create complimentary Inference credit for a user (no Stripe). */
  router.post("/admin/grants", requireAuth, (req, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: "Admin only" });
      return;
    }
    try {
      const userId = String(req.body?.userId ?? req.body?.user_id ?? "").trim();
      if (!userId) {
        res.status(400).json({ error: "userId required" });
        return;
      }
      const budgetRaw = Number(req.body?.budgetUsd ?? req.body?.budget_usd ?? 5);
      if (!Number.isFinite(budgetRaw) || budgetRaw <= 0) {
        res.status(400).json({ error: "budgetUsd must be a positive number" });
        return;
      }
      const grant = topUpGodModeInferenceGrant({
        userId,
        kind: "pack",
        budgetUsd: budgetRaw,
      });
      res.status(201).json({ grant: toAdminGodModeInferenceGrant(grant) });
    } catch (err) {
      const status =
        err && typeof err === "object" && "status" in err
          ? Number((err as { status: number }).status) || 500
          : 500;
      res.status(status).json({
        error: err instanceof Error ? err.message : "Grant failed",
      });
    }
  });

  router.patch("/admin/grants/:id", requireAuth, (req, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: "Admin only" });
      return;
    }
    try {
      const budgetRaw = req.body?.budgetUsd ?? req.body?.budget_usd;
      if (budgetRaw == null) {
        res.status(400).json({ error: "budgetUsd required" });
        return;
      }
      const updated = patchGodModeInferenceGrantBudget(
        String(req.params.id ?? ""),
        Number(budgetRaw)
      );
      if (!updated) {
        res.status(404).json({ error: "Grant not found" });
        return;
      }
      res.json({ grant: toAdminGodModeInferenceGrant(updated) });
    } catch (err) {
      const status =
        err && typeof err === "object" && "status" in err
          ? Number((err as { status: number }).status) || 500
          : 500;
      res.status(status).json({
        error: err instanceof Error ? err.message : "Update failed",
      });
    }
  });

  router.post("/admin/grants/:id/revoke", requireAuth, async (req, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: "Admin only" });
      return;
    }
    const updated = await revokeAdminGodModeInferenceGrant(
      String(req.params.id ?? "")
    );
    if (!updated) {
      res.status(404).json({ error: "Grant not found" });
      return;
    }
    res.json({ grant: updated });
  });

  router.post("/admin/grants/revoke-all", requireAuth, async (req, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: "Admin only" });
      return;
    }
    const active = listAdminGodModeInferenceGrants({
      status: "active",
      limit: 200,
    });
    let revoked = 0;
    for (const g of active) {
      const updated = await revokeAdminGodModeInferenceGrant(g.id);
      if (updated) revoked += 1;
    }
    res.json({
      revoked,
      remainingActive: listAdminGodModeInferenceGrants({
        status: "active",
        limit: 200,
      }).length,
    });
  });

  router.post("/admin/probe", requireAuth, async (req, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: "Admin only" });
      return;
    }
    const providerId =
      typeof req.body?.provider === "string"
        ? req.body.provider.trim()
        : typeof req.body?.providerId === "string"
          ? req.body.providerId.trim()
          : "";
    const acceptRaw = req.body?.acceptModels;
    const acceptModels =
      acceptRaw === undefined || acceptRaw === null
        ? true
        : acceptRaw === true ||
          acceptRaw === 1 ||
          acceptRaw === "1" ||
          acceptRaw === "true";
    try {
      const probes = providerId
        ? [await probeProvider(providerId)]
        : await probeConnectedAdminProviders();
      const catalogRows = await persistProbesAfterLive(probes);
      let accept = null;
      if (acceptModels) {
        accept = await runModelAcceptProbe({
          plane: "platform",
          providerId: providerId || undefined,
          concurrency:
            typeof req.body?.concurrency === "number"
              ? req.body.concurrency
              : undefined,
        });
      }
      res.json({ probes, catalogRows, accept });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Probe failed",
      });
    }
  });

  /** Tiny chat ping per free model; quarantines durable failures before dogfood. */
  router.post("/admin/models/accept-probe", requireAuth, async (req, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: "Admin only" });
      return;
    }
    try {
      const providerId =
        typeof req.body?.provider === "string"
          ? req.body.provider.trim()
          : typeof req.body?.providerId === "string"
            ? req.body.providerId.trim()
            : "";
      const accept = await runModelAcceptProbe({
        plane: "platform",
        providerId: providerId || undefined,
        rosterIds: Array.isArray(req.body?.rosterIds)
          ? req.body.rosterIds.map((id: unknown) => String(id))
          : undefined,
        concurrency:
          typeof req.body?.concurrency === "number"
            ? req.body.concurrency
            : undefined,
      });
      res.json({ accept });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Accept probe failed",
      });
    }
  });

  router.post(
    "/user/models/accept-probe",
    requireAuth,
    async (req, res) => {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: "Sign in required" });
        return;
      }
      try {
        const providerId =
          typeof req.body?.provider === "string"
            ? req.body.provider.trim()
            : typeof req.body?.providerId === "string"
              ? req.body.providerId.trim()
              : "";
        const accept = await runModelAcceptProbe({
          plane: "user",
          userId,
          providerId: providerId || undefined,
          rosterIds: Array.isArray(req.body?.rosterIds)
            ? req.body.rosterIds.map((id: unknown) => String(id))
            : undefined,
          concurrency:
            typeof req.body?.concurrency === "number"
              ? req.body.concurrency
              : undefined,
        });
        res.json({ accept });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : "Accept probe failed",
        });
      }
    }
  );

  router.get("/admin/models", requireAuth, (req, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: "Admin only" });
      return;
    }
    const providerId =
      typeof req.query.provider === "string" ? req.query.provider.trim() : "";
    const freeOnly =
      req.query.free === "1" ||
      req.query.free === "true" ||
      req.query.freeOnly === "1";
    res.json({
      models: listCatalogModelRows({
        providerId: providerId || undefined,
        freeOnly,
      }),
      providerProbes: listCatalogProviderProbes(),
    });
  });

  router.post("/admin/models/sync", requireAuth, async (req, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: "Admin only" });
      return;
    }
    try {
      const probe =
        req.body?.probe === true ||
        req.body?.probe === 1 ||
        req.body?.probe === "1";
      const result = await syncInferenceModelCatalog({
        probe,
        forceModelsDev: true,
      });
      res.json({
        modelsDev: result.modelsDev,
        probes: result.probes,
        models: result.rows,
        providerProbes: listCatalogProviderProbes(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Catalog sync failed",
      });
    }
  });

  router.put("/admin/default-trial-budget", requireAuth, (req, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: "Admin only" });
      return;
    }
    try {
      const raw = req.body?.budgetUsd ?? req.body?.budget_usd;
      const next = setDefaultTrialBudgetUsd(Number(raw));
      res.json({ defaultTrialBudgetUsd: next });
    } catch (err) {
      const status =
        err && typeof err === "object" && "status" in err
          ? Number((err as { status: number }).status) || 500
          : 500;
      res.status(status).json({
        error: err instanceof Error ? err.message : "Update failed",
      });
    }
  });

  router.get("/admin/auto-router", requireAuth, (req, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: "Admin only" });
      return;
    }
    res.json(getAutoRouterAdminSnapshot());
  });

  /** Shared free-provider catalog (mirrored Admin ↔ Vault; keys stay separate). */
  router.get("/admin/free-providers", requireAuth, (req, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: "Admin only" });
      return;
    }
    res.json({
      providers: listActiveFreeProviders().map((p) => ({
        id: p.id,
        label: p.label,
        signupUrl: p.signupUrl,
        docsUrl: p.docsUrl ?? null,
        modelsDevId: p.modelsDevId ?? null,
        baseUrl: p.baseUrl,
        auth: p.auth,
        freeSlot: p.freeSlot,
        paidSlot: p.paidSlot ?? false,
        wave: p.wave,
        typedAdmin: p.typedAdmin ?? false,
        note: p.note ?? null,
      })),
    });
  });

  router.get("/admin/free-models", requireAuth, (req, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: "Admin only" });
      return;
    }
    const status = getGodModeInferenceSupplyStatus();
    const connected = new Set<string>();
    if (status.deepseek.connected) connected.add("deepseek");
    if (status.zai.connected) connected.add("zai");
    if (status.zaiCoding.connected) connected.add("zai_coding");
    if (status.dashscope.connected) connected.add("dashscope");
    if (status.openrouter.connected) connected.add("openrouter");
    if (status.groq.connected) connected.add("groq");
    if (status.googleAi.connected) connected.add("google_ai");
    if (status.local?.ready) connected.add("local");
    for (const [id, st] of Object.entries(status.bag ?? {})) {
      if (st.connected) connected.add(id);
    }
    const providerId =
      typeof req.query.provider === "string" ? req.query.provider.trim() : "";
    if (providerId) {
      const one = listFreeModelsForProvider(providerId, {
        connected: connected.has(providerId),
      });
      if (!one) {
        res.status(404).json({ error: `Unknown provider "${providerId}"` });
        return;
      }
      res.json(one);
      return;
    }
    res.json({ providers: listAllFreeModelsSnapshots(connected) });
  });

  router.put("/admin/auto-router/roster", requireAuth, (req, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: "Admin only" });
      return;
    }
    try {
      if (req.body?.reset === true) {
        resetInferenceRoster();
      } else if (Array.isArray(req.body?.roster)) {
        setInferenceRoster(req.body.roster);
      } else {
        res.status(400).json({ error: "roster array or reset:true required" });
        return;
      }
      invalidateRosterBlurbCache();
      res.json(getAutoRouterAdminSnapshot());
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Roster update failed",
      });
    }
  });

  /** Last workflow bench scores (suite × roster) for Auto capabilityScore. */
  router.get("/admin/auto-router/bench", requireAuth, resolveTenant, (req, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: "Admin only" });
      return;
    }
    const agentId = agentIdFromBenchReq(req);
    const state = loadBenchScores();
    const skills = loadBenchSkills({ plane: "platform", agentId });
    const suiteId =
      typeof req.query.suiteId === "string" ? req.query.suiteId.trim() : "";
    const toolSet = toolSetFromBenchReq(req, req.tenantDb ?? null, agentId);
    const records = suiteId
      ? listBenchScores({ suiteId })
      : listBenchScores();
    const roster = getInferenceRoster();
    const skillScores = listBenchSkillScores({
      plane: "platform",
      agentId,
    });
    const catalogFree = listFreeCatalogBenchCandidates({
      plane: "platform",
      toolSet,
    });
    const selectedFree = listSelectedFreeBenchCandidates({
      plane: "platform",
      toolSet,
    });
    const selection = loadBenchFreeSelection({ plane: "platform" });
    const skillIds = skillIdsForAgentSuites(req.tenantDb ?? null, agentId);
    const missionSuites = mapMissionSuites(req.tenantDb ?? null, agentId);
    const healthSuites = isIntelligenceBenchAgent(agentId)
      ? listBenchSuiteIds().map((id) => ({
          id,
          label: `${BENCH_SUITES[id].label} (health ping)`,
          workflowId: id,
          mode: "health" as const,
          skillId: null as string | null,
          agentId,
        }))
      : [];
    res.json({
      updatedAt: state.updatedAt,
      skillsUpdatedAt: skills.updatedAt,
      agentId,
      suites: [...missionSuites, ...healthSuites],
      plane: "platform" as const,
      skillIds,
      skillScores,
      records: isIntelligenceBenchAgent(agentId) ? records : [],
      events: listBenchEvents({ limit: 50, plane: "platform", agentId }),
      roster: mapRosterPublic(roster),
      /** Selected free bench pool (catalog-backed). Empty selection = all. */
      availableFree: mapRosterPublic(selectedFree),
      catalogFree: mapRosterPublic(catalogFree),
      selectedRosterIds: selection.rosterIds,
      selectionUpdatedAt: selection.updatedAt,
      freeProviders: listBenchProvidersFromCandidates(catalogFree).map((p) => ({
        provider: p.provider,
        count: p.count,
        modelIds: p.models.map((m) => m.id),
      })),
      bestBySkill: Object.fromEntries(
        skillIds.map((id) => [
          id,
          getBestRosterForSkill(id as BenchSkillId, {
            plane: "platform",
            agentId,
            limit: 5,
          }),
        ])
      ),
      autoSummary: Object.fromEntries(
        skillIds.map((id) => [id, buildAutoSummaryBlock(skillScores, id)])
      ),
    });
  });

  /** Persist which free catalog models to dogfood (empty = all). */
  router.put(
    "/admin/auto-router/bench/selection",
    requireAuth,
    (req, res) => {
      if (!req.user?.isAdmin) {
        res.status(403).json({ error: "Admin only" });
        return;
      }
      const ids = Array.isArray(req.body?.rosterIds)
        ? req.body.rosterIds.map((id: unknown) => String(id))
        : [];
      const toolSet = toolSetFromBenchReq(req, null, agentIdFromBenchReq(req));
      const selection = saveBenchFreeSelection(ids, { plane: "platform" });
      const catalogFree = listFreeCatalogBenchCandidates({
        plane: "platform",
        toolSet,
      });
      const selectedFree = listSelectedFreeBenchCandidates({
        plane: "platform",
        toolSet,
      });
      res.json({
        selection,
        availableFree: mapRosterPublic(selectedFree),
        catalogFree: mapRosterPublic(catalogFree),
        freeProviders: listBenchProvidersFromCandidates(catalogFree).map(
          (p) => ({
            provider: p.provider,
            count: p.count,
            modelIds: p.models.map((m) => m.id),
          })
        ),
      });
    }
  );

  router.get(
    "/admin/auto-router/bench/auto-replay",
    requireAuth,
    resolveTenant,
    async (req, res) => {
      if (!req.user?.isAdmin) {
        res.status(403).json({ error: "Admin only" });
        return;
      }
      const suiteId =
        typeof req.query.suiteId === "string" ? req.query.suiteId.trim() : "";
      if (!suiteId || !req.tenantDb) {
        res.status(400).json({ error: "suiteId and tenant required" });
        return;
      }
      const agentId = agentIdFromBenchReq(req);
      const suite = resolveMissionSuite(req.tenantDb, suiteId, { agentId });
      if (!suite) {
        res.status(404).json({ error: `Unknown suite: ${suiteId}` });
        return;
      }
      try {
        const replay = await replayAutoRouteForMission({
          suite,
          plane: "platform",
          userId: req.user.id,
          agentId,
        });
        res.json({
          suiteId,
          skillId: suite.skillId,
          plane: "platform",
          agentId,
          ...replay,
        });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : "Auto replay failed",
        });
      }
    }
  );

  router.get(
    "/user/auto-router/bench/auto-replay",
    requireAuth,
    resolveTenant,
    async (req, res) => {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: "Sign in required" });
        return;
      }
      const suiteId =
        typeof req.query.suiteId === "string" ? req.query.suiteId.trim() : "";
      if (!suiteId || !req.tenantDb) {
        res.status(400).json({ error: "suiteId and tenant required" });
        return;
      }
      const agentId = agentIdFromBenchReq(req);
      const suite = resolveMissionSuite(req.tenantDb, suiteId, { agentId });
      if (!suite) {
        res.status(404).json({ error: `Unknown suite: ${suiteId}` });
        return;
      }
      try {
        const replay = await replayAutoRouteForMission({
          suite,
          plane: "user",
          userId,
          agentId,
        });
        res.json({
          suiteId,
          skillId: suite.skillId,
          plane: "user",
          agentId,
          ...replay,
        });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : "Auto replay failed",
        });
      }
    }
  );

  /**
   * User Inference dogfood snapshot (caller Vault keys + private scores).
   * Available to any signed-in user; never exposes Admin platform scores.
   */
  router.get("/user/auto-router/bench", requireAuth, resolveTenant, (req, res) => {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: "Sign in required" });
      return;
    }
    const agentId = agentIdFromBenchReq(req);
    const toolSet = toolSetFromBenchReq(req, req.tenantDb ?? null, agentId);
    const skills = loadBenchSkills({ plane: "user", userId, agentId });
    const catalogFree = listFreeCatalogBenchCandidates({
      plane: "user",
      userId,
      toolSet,
    });
    const selectedFree = listSelectedFreeBenchCandidates({
      plane: "user",
      userId,
      toolSet,
    });
    const selection = loadBenchFreeSelection({ plane: "user", userId });
    const skillScores = listBenchSkillScores({
      plane: "user",
      userId,
      agentId,
    });
    const skillIds = skillIdsForAgentSuites(req.tenantDb ?? null, agentId);
    res.json({
      plane: "user" as const,
      agentId,
      updatedAt: skills.updatedAt,
      skillsUpdatedAt: skills.updatedAt,
      suites: mapMissionSuites(req.tenantDb ?? null, agentId),
      skillIds,
      skillScores,
      records: [],
      events: listBenchEvents({
        limit: 50,
        plane: "user",
        userId,
        agentId,
      }),
      roster: mapRosterPublic(selectedFree),
      availableFree: mapRosterPublic(selectedFree),
      catalogFree: mapRosterPublic(catalogFree),
      selectedRosterIds: selection.rosterIds,
      selectionUpdatedAt: selection.updatedAt,
      freeProviders: listBenchProvidersFromCandidates(catalogFree).map((p) => ({
        provider: p.provider,
        count: p.count,
        modelIds: p.models.map((m) => m.id),
      })),
      bestBySkill: Object.fromEntries(
        skillIds.map((id) => [
          id,
          getBestRosterForSkill(id as BenchSkillId, {
            plane: "user",
            userId,
            agentId,
            limit: 5,
          }),
        ])
      ),
      autoSummary: Object.fromEntries(
        skillIds.map((id) => [id, buildAutoSummaryBlock(skillScores, id)])
      ),
    });
  });

  router.put(
    "/user/auto-router/bench/selection",
    requireAuth,
    (req, res) => {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: "Sign in required" });
        return;
      }
      const ids = Array.isArray(req.body?.rosterIds)
        ? req.body.rosterIds.map((id: unknown) => String(id))
        : [];
      const toolSet = toolSetFromBenchReq(req, null, agentIdFromBenchReq(req));
      const selection = saveBenchFreeSelection(ids, {
        plane: "user",
        userId,
      });
      const catalogFree = listFreeCatalogBenchCandidates({
        plane: "user",
        userId,
        toolSet,
      });
      const selectedFree = listSelectedFreeBenchCandidates({
        plane: "user",
        userId,
        toolSet,
      });
      res.json({
        selection,
        availableFree: mapRosterPublic(selectedFree),
        catalogFree: mapRosterPublic(catalogFree),
        freeProviders: listBenchProvidersFromCandidates(catalogFree).map(
          (p) => ({
            provider: p.provider,
            count: p.count,
            modelIds: p.models.map((m) => m.id),
          })
        ),
      });
    }
  );

  /** Read-only infrastructure + quota check before scored agent runs. */
  router.get("/admin/auto-router/bench/preflight", requireAuth, async (req, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: "Admin only" });
      return;
    }
    try {
      res.json(await runBenchPreflight());
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Bench preflight failed",
      });
    }
  });

  /**
   * Run a bench suite. Default mode=dogfood (Intelligence clean chat).
   * mode=health keeps the light pinned-completion ping.
   * candidate: roster | auto | compare
   */
  router.post(
    "/admin/auto-router/bench/run",
    requireAuth,
    resolveTenant,
    async (req, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: "Admin only" });
      return;
    }
    try {
      const suiteId = String(req.body?.suiteId ?? "").trim();
      const agentId = agentIdFromBenchReq(req);
      const resolved = req.tenantDb
        ? resolveMissionSuite(req.tenantDb, suiteId, { agentId })
        : null;
      const mode =
        req.body?.mode === "health"
          ? "health"
          : resolved ||
              (isIntelligenceBenchAgent(agentId) && isDogfoodSuiteId(suiteId))
            ? "dogfood"
            : isIntelligenceBenchAgent(agentId) &&
                listBenchSuiteIds().includes(suiteId as BenchSuiteId)
              ? "health"
              : "dogfood";
      const rosterIds = Array.isArray(req.body?.rosterIds)
        ? req.body.rosterIds.map((id: unknown) => String(id))
        : undefined;
      const candidateRaw = String(req.body?.candidate ?? "roster").trim();
      const candidate =
        candidateRaw === "auto" || candidateRaw === "compare"
          ? candidateRaw
          : "roster";
      const experimentRaw = String(req.body?.experiment ?? "fresh").trim();
      const experiment =
        experimentRaw === "harness" || experimentRaw === "scaffold"
          ? experimentRaw
          : "fresh";

      if (mode === "dogfood") {
        if (
          !resolved &&
          !(isIntelligenceBenchAgent(agentId) && isDogfoodSuiteId(suiteId))
        ) {
          res.status(400).json({
            error: `mission suiteId required for agent ${agentId}. Expected a Workflow with bench owned by this agent${
              isIntelligenceBenchAgent(agentId)
                ? ` or one of: ${listDogfoodSuiteIds().join(", ")}`
                : ""
            }`,
          });
          return;
        }
        if (!req.tenantId || !req.tenantDb) {
          res.status(400).json({ error: "tenant required" });
          return;
        }
        const roster = getInferenceRoster();
        const result = await runDogfoodSuite({
          suiteId,
          rosterIds,
          maxCandidates: 100,
          plane: "platform",
          candidate,
          experiment,
          agentId,
          trials: trialsFromBenchReq(req),
          sourceVariant:
            req.body?.sourceVariant === "heldout" ? "heldout" : undefined,
          pluginCaseId:
            req.body?.pluginCaseId === "bench-audit" ? "bench-audit" : undefined,
          harnessProfile:
            typeof req.body?.harnessProfile === "string"
              ? req.body.harnessProfile
              : undefined,
          scaffoldHint:
            typeof req.body?.scaffoldHint === "string"
              ? req.body.scaffoldHint
              : undefined,
          auth: {
            user: { id: req.user.id, isAdmin: true },
            tenantId: req.tenantId,
            tenantRole: String(req.tenantRole ?? "owner"),
            tenantDb: req.tenantDb,
          },
        });
        const skillsState = loadBenchSkills({ plane: "platform", agentId });
        const skillScores = listBenchSkillScores({
          plane: "platform",
          agentId,
        });
        const skillIds = skillIdsForAgentSuites(req.tenantDb, agentId);
        res.json({
          mode: "dogfood",
          plane: "platform",
          agentId,
          ...result,
          autoRouter: getAutoRouterAdminSnapshot(),
          bench: {
            updatedAt: skillsState.updatedAt,
            plane: "platform" as const,
            agentId,
            skillScores,
            events: listBenchEvents({
              limit: 50,
              plane: "platform",
              agentId,
            }),
            records: isIntelligenceBenchAgent(agentId)
              ? listBenchScores()
              : [],
            suites: mapMissionSuites(req.tenantDb, agentId),
            roster: mapRosterPublic(roster),
            availableFree: mapRosterPublic(
              listSelectedFreeBenchCandidates({
                plane: "platform",
                toolSet: resolveMissionSuite(req.tenantDb, suiteId, {
                  agentId,
                })?.toolSet ??
                  (isDogfoodSuiteId(suiteId)
                    ? DOGFOOD_SUITES[suiteId].toolSet
                    : null),
              })
            ),
            catalogFree: mapRosterPublic(
              listFreeCatalogBenchCandidates({
                plane: "platform",
                toolSet: resolveMissionSuite(req.tenantDb, suiteId, {
                  agentId,
                })?.toolSet ??
                  (isDogfoodSuiteId(suiteId)
                    ? DOGFOOD_SUITES[suiteId].toolSet
                    : null),
              })
            ),
            bestBySkill: Object.fromEntries(
              skillIds.map((id) => [
                id,
                getBestRosterForSkill(id as BenchSkillId, {
                  plane: "platform",
                  agentId,
                  limit: 5,
                }),
              ])
            ),
            autoSummary: Object.fromEntries(
              skillIds.map((id) => [
                id,
                buildAutoSummaryBlock(skillScores, id),
              ])
            ),
          },
        });
        return;
      }

      if (!listBenchSuiteIds().includes(suiteId as BenchSuiteId)) {
        res.status(400).json({
          error: `health suiteId required. Expected one of: ${listBenchSuiteIds().join(", ")}`,
        });
        return;
      }
      const result = await runBenchSuite({
        suiteId: suiteId as BenchSuiteId,
        rosterIds,
      });
      res.json({
        mode: "health",
        ...result,
        autoRouter: getAutoRouterAdminSnapshot(),
        bench: {
          updatedAt: loadBenchScores().updatedAt,
          records: listBenchScores({ suiteId }),
          events: listBenchEvents({ limit: 50 }),
          skillScores: listBenchSkillScores(),
        },
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Bench run failed",
      });
    }
  });

  /**
   * Run User Inference dogfood for the caller's Vault-keyed free roster.
   * Scores stay private to this user (never write platform Admin prior).
   */
  router.post(
    "/user/auto-router/bench/run",
    requireAuth,
    resolveTenant,
    async (req, res) => {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: "Sign in required" });
        return;
      }
      try {
        const suiteId = String(req.body?.suiteId ?? "").trim();
        if (!req.tenantId || !req.tenantDb) {
          res.status(400).json({ error: "tenant required" });
          return;
        }
        const agentId = agentIdFromBenchReq(req);
        const resolved = resolveMissionSuite(req.tenantDb, suiteId, {
          agentId,
        });
        if (
          !resolved &&
          !(isIntelligenceBenchAgent(agentId) && isDogfoodSuiteId(suiteId))
        ) {
          res.status(400).json({
            error: `mission suiteId required for agent ${agentId}. Expected a Workflow with bench owned by this agent${
              isIntelligenceBenchAgent(agentId)
                ? ` or one of: ${listDogfoodSuiteIds().join(", ")}`
                : ""
            }`,
          });
          return;
        }
        const rosterIds = Array.isArray(req.body?.rosterIds)
          ? req.body.rosterIds.map((id: unknown) => String(id))
          : undefined;
        const candidateRaw = String(req.body?.candidate ?? "roster").trim();
        const candidate =
          candidateRaw === "auto" || candidateRaw === "compare"
            ? candidateRaw
            : "roster";
        const experimentRaw = String(req.body?.experiment ?? "fresh").trim();
        const experiment =
          experimentRaw === "harness" || experimentRaw === "scaffold"
            ? experimentRaw
            : "fresh";
        const runToolSet =
          resolveMissionSuite(req.tenantDb, suiteId, { agentId })?.toolSet ??
          (isDogfoodSuiteId(suiteId) ? DOGFOOD_SUITES[suiteId].toolSet : null);
        const available = listSelectedFreeBenchCandidates({
          plane: "user",
          userId,
          toolSet: runToolSet,
        });
        const catalogFree = listFreeCatalogBenchCandidates({
          plane: "user",
          userId,
          toolSet: runToolSet,
        });
        const result = await runDogfoodSuite({
          suiteId,
          rosterIds,
          maxCandidates: 100,
          plane: "user",
          candidate,
          experiment,
          agentId,
          trials: trialsFromBenchReq(req),
          sourceVariant:
            req.body?.sourceVariant === "heldout" ? "heldout" : undefined,
          pluginCaseId:
            req.body?.pluginCaseId === "bench-audit" ? "bench-audit" : undefined,
          harnessProfile:
            typeof req.body?.harnessProfile === "string"
              ? req.body.harnessProfile
              : undefined,
          scaffoldHint:
            typeof req.body?.scaffoldHint === "string"
              ? req.body.scaffoldHint
              : undefined,
          auth: {
            user: {
              id: userId,
              isAdmin: Boolean(req.user?.isAdmin),
            },
            tenantId: req.tenantId,
            tenantRole: String(req.tenantRole ?? "owner"),
            tenantDb: req.tenantDb,
          },
        });
        const skillsState = loadBenchSkills({
          plane: "user",
          userId,
          agentId,
        });
        const skillScores = listBenchSkillScores({
          plane: "user",
          userId,
          agentId,
        });
        const skillIds = skillIdsForAgentSuites(req.tenantDb, agentId);
        res.json({
          mode: "dogfood",
          plane: "user",
          agentId,
          ...result,
          bench: {
            plane: "user" as const,
            agentId,
            updatedAt: skillsState.updatedAt,
            skillScores,
            events: listBenchEvents({
              limit: 50,
              plane: "user",
              userId,
              agentId,
            }),
            records: [],
            suites: mapMissionSuites(req.tenantDb, agentId),
            roster: mapRosterPublic(available),
            availableFree: mapRosterPublic(available),
            catalogFree: mapRosterPublic(catalogFree),
            bestBySkill: Object.fromEntries(
              skillIds.map((id) => [
                id,
                getBestRosterForSkill(id as BenchSkillId, {
                  plane: "user",
                  userId,
                  agentId,
                  limit: 5,
                }),
              ])
            ),
            autoSummary: Object.fromEntries(
              skillIds.map((id) => [
                id,
                buildAutoSummaryBlock(skillScores, id),
              ])
            ),
          },
        });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : "Bench run failed",
        });
      }
    }
  );

  /** Sync Auto roster from Probe/models.dev catalog (Systems‑1 blurbs). */
  router.post(
    "/admin/auto-router/roster/sync-from-catalog",
    requireAuth,
    (req, res) => {
      if (!req.user?.isAdmin) {
        res.status(403).json({ error: "Admin only" });
        return;
      }
      try {
        const dryRun = req.body?.dryRun === true;
        const replaceAll = req.body?.replaceAll === true;
        const freeOnly = req.body?.freeOnly !== false;
        const sync = applyRosterFromCatalog({
          dryRun,
          replaceAll,
          freeOnly,
          connectedOnly: req.body?.connectedOnly !== false,
          preserveCustomCaps: req.body?.preserveCustomCaps !== false,
        });
        res.json({
          sync,
          autoRouter: getAutoRouterAdminSnapshot(),
        });
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error ? err.message : "Roster catalog sync failed",
        });
      }
    }
  );

  return router;
}

/** Raw-body Stripe webhook (mount before express.json). */
export function godModeInferenceStripeWebhookHandler(
  req: Request,
  res: Response
): void {
  const raw =
    (req as Request & { rawBody?: Buffer }).rawBody ??
    (Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body ?? "")));
  const sig = req.headers["stripe-signature"];
  const result = handleGodModeInferenceStripeWebhook(
    raw,
    typeof sig === "string" ? sig : undefined
  );
  if (!result.ok) {
    res.status(result.status ?? 400).json({ error: result.detail ?? "Webhook failed" });
    return;
  }
  res.json({ received: true, detail: result.detail });
}
