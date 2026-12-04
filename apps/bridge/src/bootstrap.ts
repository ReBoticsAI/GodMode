import cors from "cors";
import express from "express";
import fs from "node:fs";
import http from "node:http";
import { WebSocketServer } from "ws";
import { EventEmitter } from "node:events";
import "dotenv/config";
import { config, isMarketingCorsOrigin } from "./config.js";
import { initCoreDb } from "./core-db.js";
import { getTenantDb, pinTenantDb, closeAllTenantDbs, listTenantDbAccessors } from "./tenant-registry.js";
import { closeAllPluginSqlite } from "./services/plugin-sqlite.js";
import { closeAllUserDbs } from "./user-registry.js";
import { ensurePlatformBootstrap, ensureInitialAdmins, repairNonOperatorTenantStructure, removeLegacyLifeDepartmentFromPersonalTenants } from "./services/tenant-bootstrap.js";
import { ensureSupportReportHooks } from "./services/support-report-hooks-seed.js";
import { ensureCoreMaintainerAgents } from "./services/core-maintainer-agents.js";
import type { CoreDatabase } from "./core-db.js";
import { tenantDbMiddleware, attachAuthContext, requireAuth } from "./services/auth/middleware.js";
import { requireTrustedOrigin } from "./services/auth/rate-limit.js";
import { structuredRequestLog } from "./services/request-log.js";
import { createAuthRouter } from "./routes/auth.js";
import { createHandlesRouter } from "./routes/handles.js";
import { createUpdateRouter } from "./routes/update.js";
import { createMarketplaceRouter } from "./routes/marketplace.js";
import { createMarketplaceCatalogRouter } from "./routes/marketplace-catalog.js";
import {
  createMarketplaceCommerceRouter,
  marketplacePayPalWebhookHandler,
  marketplaceStripeWebhookHandler,
} from "./routes/marketplace-commerce.js";
import { createNetworkRouter } from "./routes/network.js";
import { createOnboardingRouter } from "./routes/onboarding.js";
import { createChatUnlockRouter } from "./routes/chat-unlock.js";
import { createGraphProjectionRouter } from "./routes/graph-projection.js";
import { createGraphMissionsRouter } from "./routes/graph-missions.js";
import { createSqliteUniverseRouter } from "./routes/sqlite-universe.js";
import { createTrialInferenceRouter } from "./routes/trial-inference.js";
import {
  createGodModeInferenceRouter,
  godModeInferenceStripeWebhookHandler,
} from "./routes/godmode-inference.js";
import { createSharesRouter } from "./routes/shares.js";
import { shareChatSession } from "./services/share-service.js";
import { createDmRouter } from "./routes/dm.js";
import { getHostUsersDb } from "./host-users-db.js";
import { seedChannelAgents } from "./services/agents/channel-agents.js";
import { seedCliHarnessAgents } from "./services/agents/cli-harness-agents.js";
import {
  bindChannelAgentsToPublicConversations,
  ensurePublicChannelMemberRoles,
  ensurePublicChannelSchema,
} from "./services/public-channels.js";
import { ensurePublicAgentHandles } from "./services/public-handles.js";
import { createUserProductivityRouter } from "./routes/user-productivity.js";
import { createConnectionsRouter } from "./routes/connections.js";
import { legacyEndpointTelemetry } from "./services/legacy-endpoint-telemetry.js";
import {
  assertRuntimeAdapterServicesConfigured,
  configureRuntimeAdapterServices,
} from "./kernel/adapters/runtime.js";
import { createFederationRouter } from "./routes/federation.js";
import { createInferenceRouter } from "./routes/inference.js";
import { createNotificationsRouter } from "./routes/notifications.js";
import { createHooksRouter, createEventsRouter } from "./routes/hooks.js";
import { createSupportRouter } from "./routes/support.js";
import { createWikiRouter } from "./routes/wiki.js";
import { createNotebooksRouter } from "./routes/notebooks.js";
import { createBankRouter } from "./routes/bank.js";
import { createIntegrationsRouter } from "./routes/integrations.js";
import { createGithubIntegrationRouter } from "./routes/github-integration.js";
import { createReleaseSubmissionsRouter } from "./routes/release-submissions.js";
import { createPublisherConnectorsRouter } from "./routes/publisher-connectors.js";
import { seedCorePublisherConnectors } from "./services/publisher-connectors.js";
import { githubAppWebhookHandler } from "./services/github-app-webhook.js";
import { createAdminBillingRouter } from "./routes/admin-billing.js";
import { createAdminSaasRouter } from "./routes/admin-saas.js";
import { createAdminAuthorityRouter } from "./routes/admin-authority.js";
import { createSaasRouter, saasStripeWebhookHandler } from "./routes/saas.js";
import { getTransactionalMailStatus } from "./services/auth/mailer.js";
import { createAdminUsersRouter } from "./routes/admin-users.js";
import { createAdminMarketplaceRouter, createAdminObservabilityRouter } from "./routes/admin-marketplace.js";
import { createAdminWorkspaceTemplateRouter } from "./routes/admin-workspace-template.js";
import { createTenantDataRouter } from "./routes/tenant-data.js";
import { setDispatcherDeps } from "./services/hook-dispatcher.js";
import { setAgentResponseDeps } from "./services/agent-response-service.js";
import { startScheduler, stopScheduler } from "./services/scheduler.js";
import { ensureLocalConnection } from "./services/bridge-connections.js";
import type { AppDatabase } from "./db.js";
import { createAiRouter } from "./routes/ai.js";
import {
  createFinancialRouter,
  createFinancialServices,
} from "./routes/financial.js";
import { LlmManager } from "./services/llm-manager.js";
import { setRsiRuntime } from "./services/rsi-runtime.js";
import { EmbeddingManager } from "./services/embeddings/embedding-manager.js";
import { AiQueueWorker } from "./services/ai-queue-worker.js";
import { AiScheduler, registerAiScheduler } from "./services/ai-scheduler.js";
import { AiTrainingManager } from "./services/ai-training-manager.js";
import { ReflectionService } from "./services/reflection-service.js";
import { MemoryMaintenanceService } from "./services/memory-maintenance.js";
import { setWikiEmbedder } from "./services/wiki-service.js";
import { syncAdaptersFromDisk } from "./services/ai-adapters.js";
import { attachWebSocket } from "./ws.js";
import { attachTerminalWebSocket } from "./terminal-ws.js";
import { attachChatWebSocket } from "./chat-ws.js";
import { attachWsUpgradeRouter } from "./ws-upgrade-router.js";
import { EngineRegistry } from "./services/engines/registry.js";
import { EngineReconciler } from "./services/engines/reconciler.js";
import { startDbMaintenance } from "./services/db-maintenance.js";
import { startRetentionScheduler } from "./services/retention.js";
import { startAccountRetentionScheduler } from "./services/account-lifecycle.js";
import { startMarketplaceBillingScheduler } from "./services/marketplace-billing.js";
import { ensureOfficialCatalogHydrated } from "./services/marketplace-official-catalog.js";
import { refreshPeerHealth } from "./services/federation-peers.js";
import { startTenantEventsRelay } from "./services/events-relay.js";
import {
  initTimeseriesStore,
} from "./services/timeseries-store.js";
import { backfillMemoryFts } from "./services/vector-rag.js";
import { createWorkerPool } from "./services/worker-pool.js";
import { initPluginHost } from "./plugins/plugin-host-bridge.js";
import { pluginRuntime } from "./plugins/runtime.js";
import { getPluginHost } from "@godmode/plugin-host";
import { createCoreApiRouter } from "./routes/api-core.js";
import {
  createKernelRouter,
  createSystemOperationContext,
  executeCollectionAction,
  assertCoreObjectTypeBootstrapComplete,
  materializeAllNativeTypes,
  OperationRunWorker,
  processClaimedOperationRun,
  recoverInterruptedOperationRuns,
  registerCoreObjectTypes,
  setKernelEventBus,
} from "./kernel/index.js";
import { createPluginsRouter, createPluginsManifestHandler } from "./routes/plugins.js";
import {
  reconcileInstalledVersion,
  ReleasePoller,
} from "./services/release-flow.js";
import { githubProjectsSyncPoller } from "./services/github-projects-sync-poller.js";

export async function startBridge(): Promise<void> {
const coreDb = initCoreDb();
reconcileInstalledVersion(coreDb);
const { operatorTenantId } = ensurePlatformBootstrap();
ensureInitialAdmins(coreDb);
repairNonOperatorTenantStructure(coreDb);
removeLegacyLifeDepartmentFromPersonalTenants(coreDb);
const db: AppDatabase = getTenantDb(operatorTenantId);
pinTenantDb(operatorTenantId);
seedChannelAgents(db);
try {
  seedCliHarnessAgents(db);
} catch (err) {
  console.warn(
    "[bootstrap] CLI harness agents seed failed:",
    err instanceof Error ? err.message : err
  );
}
try {
  ensureSupportReportHooks(db as unknown as CoreDatabase, {
    ownerKind: "agent",
    ownerId: "intelligence",
    ownerTenantId: operatorTenantId,
  });
} catch (err) {
  console.warn(
    "[bootstrap] support report hooks seed failed:",
    err instanceof Error ? err.message : err
  );
}
try {
  ensureCoreMaintainerAgents(db, operatorTenantId);
} catch (err) {
  console.warn(
    "[bootstrap] core maintainer agents seed failed:",
    err instanceof Error ? err.message : err
  );
}
try {
  const hub = getHostUsersDb();
  ensurePublicChannelSchema(hub);
  ensurePublicChannelMemberRoles(hub);
  bindChannelAgentsToPublicConversations(hub);
} catch (err) {
  console.warn(
    "[bootstrap] channel agent bind failed:",
    err instanceof Error ? err.message : err
  );
}
try {
  ensurePublicAgentHandles(operatorTenantId);
} catch (err) {
  console.warn(
    "[bootstrap] public agent handles seed failed:",
    err instanceof Error ? err.message : err
  );
}
const tenantDatabases = (): Array<{ tenantId: string; db: AppDatabase }> =>
  listTenantDbAccessors(db);
const kernelDatabases = (): Array<{ tenantId: string; db: AppDatabase }> => [
  { tenantId: "core", db: coreDb },
  ...tenantDatabases(),
];
registerCoreObjectTypes();
materializeAllNativeTypes(db, createSystemOperationContext());
for (const tenant of kernelDatabases()) {
  try {
    recoverInterruptedOperationRuns(tenant.db);
  } catch (error) {
    console.warn(
      `[kernel] recovery failed for tenant ${tenant.tenantId}:`,
      error instanceof Error ? error.message : error
    );
  }
}

initPluginHost();
const lifecycleContext = () =>
  createSystemOperationContext({ tenantId: operatorTenantId });
const pluginLoad = (await executeCollectionAction(
  db,
  "CatalogInstall",
  "load_runtime",
  {},
  lifecycleContext()
)) as { loaded: string[]; errors: Array<{ path: string; error: string }> };
if (pluginLoad.loaded.length === 0) {
  console.log("[plugins] none loaded — personal OS only (set GODMODE_PLUGIN_PATH or install from Marketplace)");
} else {
  console.log(`[plugins] active: ${pluginLoad.loaded.join(", ")}`);
}
for (const err of pluginLoad.errors) {
  console.warn(`[plugins] ${err.path}: ${err.error}`);
}

const bus = new EventEmitter();
setKernelEventBus(bus);
pluginRuntime.configure({ operatorTenantId, bus });
seedCorePublisherConnectors();
try {
  await executeCollectionAction(
    db,
    "CatalogInstall",
    "reconcile_runtime",
    { operator_tenant_id: operatorTenantId },
    lifecycleContext()
  );
} catch (error) {
  console.warn(
    "[plugins] reconcile_runtime failed (continuing boot):",
    error instanceof Error ? error.message : error
  );
}

const hasSierra = pluginRuntime.hasPlugin("sierra-chart");

await pluginRuntime.emitHook("boot", {
  operatorTenantId,
  bus,
  operatorDb: db,
  host: getPluginHost(),
});

if (hasSierra) {
  try {
    const operatorOwner = coreDb
      .prepare("SELECT owner_user_id FROM tenants WHERE id = ?")
      .get(operatorTenantId) as { owner_user_id: string } | undefined;
    if (operatorOwner) {
      ensureLocalConnection(coreDb, {
        ownerTenantId: operatorTenantId,
        ownerUserId: operatorOwner.owner_user_id,
      });
    }
  } catch (err) {
    console.warn(
      "[bootstrap] could not register local connection:",
      err instanceof Error ? err.message : err
    );
  }
} else {
  console.log("[plugins] sierra-chart not loaded ? SC/trading IPC disabled");
}

startDbMaintenance(db);
startRetentionScheduler(db);
if (config.isSaas) {
  startAccountRetentionScheduler();
}
if (config.isHub) {
  startMarketplaceBillingScheduler();
  if (config.isSaas) {
    try {
      const hydrated = await ensureOfficialCatalogHydrated(coreDb);
      if (hydrated.synced || hydrated.defaultPricesApplied > 0) {
        console.log(
          `[marketplace-official] hydrated catalog (synced=${hydrated.synced}, defaultPrices=${hydrated.defaultPricesApplied})`
        );
      }
    } catch (err) {
      console.warn(
        "[marketplace-official] bootstrap hydrate failed:",
        err instanceof Error ? err.message : err
      );
    }
  }
}
const stopEventsRelay = startTenantEventsRelay(kernelDatabases, bus);
const workerPool = createWorkerPool();

void initTimeseriesStore().then(async () => {
  try {
    backfillMemoryFts(db);
  } catch {
    /* optional */
  }
}).catch((err) => {
  console.warn("[timeseries] startup failed:", err instanceof Error ? err.message : err);
});

const llmManager = new LlmManager(db);
setRsiRuntime({ llm: llmManager, bus });

// Embedding engine: a single CPU-pinned llama-server (embedder) powering
// semantic (RAG) memory retrieval. Feature-flagged and fully optional ? when
// disabled this is inert and chat/RAG fall back to recency. Started after the
// listen() callback below.
const embeddingManager = new EmbeddingManager(db);

// Intelligence: native-tool agent loop runtime ? register any adapters that already
// exist on disk, then stand up the serial queue worker and the event/cron
// scheduler. The scheduler enqueues onto the worker so all automated runs are
// serialized and observable.
syncAdaptersFromDisk(db);
const aiTraining = new AiTrainingManager(db);
const aiQueueWorker = new AiQueueWorker(db, llmManager, {
  bridgePort: config.port,
  bus,
  embeddings: embeddingManager,
});
const operationRunWorker = new OperationRunWorker(
  kernelDatabases,
  processClaimedOperationRun
);
const releasePoller = new ReleasePoller(coreDb);
if (hasSierra) {
  getPluginHost().registerAutonomousRunnerKick?.((reason) => {
    if (aiQueueWorker.hasPendingOrRunningWorkflow("autonomous-task-runner")) return;
    aiQueueWorker.enqueue({
      workflowId: "autonomous-task-runner",
      context: { autonomousTick: true, autoChainTick: 0, reason: reason ?? "backtest-terminal" },
      priority: 1,
    });
  });
}
const aiScheduler = new AiScheduler(db, bus, aiQueueWorker);
registerAiScheduler(aiScheduler);
const reflectionService = new ReflectionService(db, bus, llmManager, aiQueueWorker);
const memoryMaintenance = new MemoryMaintenanceService(db, bus, aiQueueWorker);
configureRuntimeAdapterServices({
  llm: llmManager,
  queue: aiQueueWorker,
  training: aiTraining,
  embeddings: embeddingManager,
  memoryMaintenance,
  shareChat(input) {
    return shareChatSession(coreDb, {
      db: input.db,
      chatId: input.chatId,
      agentId: input.agentId,
      tenantId: input.context.tenantId,
      userId: input.context.userId,
    });
  },
  async syncIntegration() {
    return {
      ok: true,
      queued: true,
      message:
        "Integration sync queued through the configured provider scheduler",
    };
  },
});
assertRuntimeAdapterServicesConfigured();
assertCoreObjectTypeBootstrapComplete();

// Self-discovering engines: provision per-department subagents, rules, skills,
// tools, context, and seed memory. Reconcile at boot (safety net) and on the
// structure bus. Constructed after the LLM + queue so engines can use them.
const engineRegistry = new EngineRegistry(db, {
  llm: llmManager,
  queue: aiQueueWorker,
});
engineRegistry.reconcileAll();
new EngineReconciler(bus, engineRegistry);


const app = express();
// Do not advertise Express; reduces trivial fingerprinting on the public edge.
app.disable("x-powered-by");
app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (config.web.allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      if (isMarketingCorsOrigin(origin)) {
        callback(null, true);
        return;
      }
      if (config.corsPermissive && !config.isProduction) {
        callback(null, true);
        return;
      }
      // Deny without throwing: Error callbacks become HTTP 500 and mask the
      // CSRF 403 from requireTrustedOrigin. False omits ACAO and continues.
      callback(null, false);
    },
    credentials: true,
  })
);
// Stripe webhooks need the raw body — mount before express.json().
if (config.isSaas) {
  app.post(
    "/api/saas/stripe/webhook",
    express.raw({ type: "application/json" }),
    saasStripeWebhookHandler
  );
  app.post(
    "/api/marketplace/commerce/stripe/webhook",
    express.raw({ type: "application/json" }),
    marketplaceStripeWebhookHandler
  );
}
app.post(
  "/api/godmode-inference/stripe/webhook",
  express.raw({ type: "application/json" }),
  godModeInferenceStripeWebhookHandler
);
// GitHub App webhooks (Projects sync) — raw body + HMAC.
app.post(
  "/api/integrations/github/webhook",
  express.raw({ type: "application/json" }),
  (req, res) => {
    void githubAppWebhookHandler(req, res);
  }
);
app.use(express.json({ limit: "25mb" }));
app.use(legacyEndpointTelemetry(coreDb));
app.use(structuredRequestLog);
app.use(requireTrustedOrigin);

app.get("/api/health", (_req, res) => {
  const email = getTransactionalMailStatus();
  res.json({
    ok: true,
    deploymentMode: config.deploymentMode,
    installationSurface: config.installationSurface,
    hub: config.isHub,
    client: config.isClient,
    saas: config.isSaas,
    email: {
      provider: email.provider,
      ready: email.ready,
      detail: email.detail,
    },
  });
});
app.use("/api", attachAuthContext, (req, res, next) => {
  // Platform admins skip email verification (MFA remains required). Lets
  // operators bootstrap SaaS before transactional mail (Resend) is configured.
  // Soft visitor sessions stay on the public lander; they are not product accounts.
  if (
    !config.isSaas ||
    !req.user ||
    req.user.emailVerified ||
    req.user.isAdmin ||
    req.user.temporary
  ) {
    next();
    return;
  }
  const raw = (req.originalUrl || req.url || "").split("?")[0] ?? "";
  const p = raw.replace(/^\/api/, "") || req.path;
  if (
    p.startsWith("/auth") ||
    p.startsWith("/saas") ||
    p.includes("webhook") ||
    p === "/health" ||
    p.startsWith("/update")
  ) {
    next();
    return;
  }
  res.status(403).json({
    error: "Email verification required",
    code: "EMAIL_NOT_VERIFIED",
  });
});
app.use("/api", (req, res, next) => {
  if (
    !config.isSaas ||
    !req.user ||
    !req.user.isAdmin ||
    req.user.mfaEnabled
  ) {
    next();
    return;
  }
  const raw = (req.originalUrl || req.url || "").split("?")[0] ?? "";
  const p = raw.replace(/^\/api/, "") || req.path;
  if (
    p.startsWith("/auth") ||
    p.startsWith("/saas") ||
    p.includes("webhook") ||
    p === "/health" ||
    p.startsWith("/update")
  ) {
    next();
    return;
  }
  res.status(403).json({
    error: "MFA enrollment required for platform admins",
    code: "MFA_SETUP_REQUIRED",
  });
});
app.use("/api/update", createUpdateRouter(coreDb));
app.use("/api/auth", createAuthRouter());
app.use("/api/handles", createHandlesRouter());
if (config.isSaas) {
  app.use("/api/saas", createSaasRouter());
}
app.use("/api/marketplace/commerce", createMarketplaceCommerceRouter());
if (config.isSaas) {
  app.post(
    "/api/marketplace/commerce/paypal/webhook",
    marketplacePayPalWebhookHandler
  );
}
app.use("/api/marketplace", createMarketplaceRouter());
app.use("/api/marketplace/catalog", createMarketplaceCatalogRouter());
app.use("/api/network", createNetworkRouter());
app.use("/api/onboarding", createOnboardingRouter(llmManager));
app.use("/api/chat-unlock", createChatUnlockRouter());
app.use("/api/graph", createGraphProjectionRouter());
app.use("/api/graph-missions", createGraphMissionsRouter());
app.use("/api/sqlite-universe", createSqliteUniverseRouter());
app.use("/api/trial-inference", createTrialInferenceRouter(llmManager));
app.use("/api/godmode-inference", createGodModeInferenceRouter());
app.use("/api/shares", createSharesRouter());
app.use("/api/dm", createDmRouter({ llm: llmManager, bridgePort: config.port }));
setAgentResponseDeps({ llm: llmManager, bridgePort: config.port });
app.use("/api/notifications", createNotificationsRouter());
app.use("/api/hooks", createHooksRouter());
app.use("/api/events", createEventsRouter());
app.use("/api/support", createSupportRouter());
app.use("/api/wiki", createWikiRouter(embeddingManager));
app.use("/api/notebooks", createNotebooksRouter());
app.use("/api/bank", createBankRouter());
// Calendar/email status helpers are local-connector oriented (client installs).
if (!config.isHub) {
  app.use("/api/integrations", createIntegrationsRouter());
}
// GitHub Projects OAuth (Vault → Integrations) is required on hub/SaaS too.
app.use("/api/integrations/github", createGithubIntegrationRouter());
app.use("/api/release-submissions", createReleaseSubmissionsRouter());
app.use("/api/publisher-connectors", createPublisherConnectorsRouter());
if (config.isHub) {
  app.use("/api/admin/billing", createAdminBillingRouter());
  app.use("/api/admin/authority", createAdminAuthorityRouter());
}
if (config.isSaas) {
  app.use("/api/admin/saas", createAdminSaasRouter());
}
app.use("/api/admin", createAdminUsersRouter());
app.use("/api/admin/marketplace", createAdminMarketplaceRouter());
app.use("/api/admin/observability", createAdminObservabilityRouter());
app.use("/api/admin/workspace-template", createAdminWorkspaceTemplateRouter());
app.use("/api/inference", createInferenceRouter(llmManager));
app.use("/api/connections", createConnectionsRouter());
app.use("/api/user", createUserProductivityRouter());
app.use("/api/tenant", createTenantDataRouter());
app.use("/api/federation", createFederationRouter({
  pingSc: () =>
    getPluginHost().pingHealthProbe?.("chart-ipc") ??
    Promise.resolve({ ok: false, detail: "chart-ipc plugin not loaded" }),
}));
app.get("/api/plugins/manifest", tenantDbMiddleware, attachAuthContext, requireAuth, createPluginsManifestHandler(coreDb));
app.use("/api", tenantDbMiddleware, createCoreApiRouter(db, { bus }));
app.use("/api", tenantDbMiddleware, createKernelRouter(db, { bus }));
app.use("/api/plugins", tenantDbMiddleware, attachAuthContext, requireAuth, createPluginsRouter(coreDb));
pluginRuntime.setApp(app);
pluginRuntime.mountOn(app);

const server = http.createServer(app);
// Multiple path-based WebSocketServers on one HTTP server race: a non-match
// abortHandshake(400)s before the other server can accept (#210 /ws/terminal).
const wss = new WebSocketServer({ noServer: true });
const broadcast = attachWebSocket(wss, bus);
const terminalWss = new WebSocketServer({ noServer: true });
attachTerminalWebSocket(terminalWss);
const chatWss = new WebSocketServer({ noServer: true });
attachChatWebSocket(chatWss);
const browserWss = new WebSocketServer({ noServer: true });
const { attachBrowserWebSocket } = await import(
  "./services/browser/browser-ws.js"
);
attachBrowserWebSocket(browserWss);
attachWsUpgradeRouter(server, [
  { path: "/ws", wss },
  { path: "/ws/terminal", wss: terminalWss },
  { path: "/ws/chat", wss: chatWss },
  { path: "/ws/browser", wss: browserWss },
]);

await pluginRuntime.emitHook("server:beforeListen", {
  operatorTenantId,
  bus,
  operatorDb: db,
  host: getPluginHost(),
  app,
  broadcast,
});

const financialRouter = createFinancialRouter();
app.use("/api/financial", tenantDbMiddleware, financialRouter);
app.use(
  "/api/ai",
  tenantDbMiddleware,
  createAiRouter(db, llmManager, {
    queue: aiQueueWorker,
    training: aiTraining,
    scheduler: aiScheduler,
    bridgePort: config.port,
    embeddings: embeddingManager,
    reflection: reflectionService,
    memoryMaintenance,
    bus,
  })
);

server.listen(config.port, config.host, () => {
  console.log(`Bridge listening on http://${config.host}:${config.port} [${config.deploymentMode}]`);
  if (config.isHub) {
    console.log("[hub] Multi-tenant SaaS mode ? anonymous auth disabled by default");
  }
  if (config.isClient) {
    console.log(`[client] Marketplace proxy -> ${config.cloudHubUrl || "(CLOUD_HUB_URL not set)"}`);
  }
  if (config.isSaas) {
    const email = getTransactionalMailStatus();
    if (!email.ready) {
      console.error(
        `[mail] SaaS transactional email is not ready (${email.detail}). ` +
          `Verification and password-reset mail will fail until EMAIL_PROVIDER/RESEND_API_KEY/EMAIL_FROM are fixed.`
      );
    } else {
      console.log(`[mail] SaaS transactional email ready (${email.provider})`);
    }
  }
  console.log(`IPC directory: ${config.ipcDir}`);
  console.log(`Database (operator tenant): ${config.tenantsDir}/${operatorTenantId}.sqlite`);
  console.log(`Cloud database: ${config.cloudDbPath}`);
  void llmManager.maybeAutoStart();
  void (async () => {
    if (
      config.embeddings.external ||
      fs.existsSync(config.embeddings.embedderModelPath)
    ) {
      try {
        const status = await embeddingManager.setEnabled(true);
        console.log(`[embeddings] boot enabled=${status.enabled} external=${config.embeddings.external}`);
        if (embeddingManager.isEmbedderReady()) {
          setWikiEmbedder(embeddingManager.getEmbeddingClient());
        }
      } catch (err) {
        console.warn(
          "[embeddings] boot enable failed:",
          err instanceof Error ? err.message : String(err)
        );
      }
    } else {
      void embeddingManager.maybeAutoStart();
    }
    try {
      const { rebuildAllAgentCapabilityIndexes } = await import(
        "./services/capability-index.js"
      );
      const n = await rebuildAllAgentCapabilityIndexes(
        db,
        embeddingManager.getEmbeddingClient()
      );
      console.log(`[capability-index] boot rebuild: ${n} rows`);
    } catch (err) {
      console.warn(
        "[capability-index] boot rebuild failed:",
        err instanceof Error ? err.message : String(err)
      );
    }
  })();
  aiQueueWorker.start();
  operationRunWorker.start();
  releasePoller.start();
  githubProjectsSyncPoller.start();
  aiScheduler.start();
  reflectionService.start();
  memoryMaintenance.start();
  if (embeddingManager.isEmbedderReady()) {
    setWikiEmbedder(embeddingManager.getEmbeddingClient());
  }
  // Keep wiki index embedder in sync when the engine comes up after boot.
  const wikiEmbedSync = setInterval(() => {
    if (embeddingManager.isEmbedderReady()) {
      setWikiEmbedder(embeddingManager.getEmbeddingClient());
    }
  }, 15_000);
  void wikiEmbedSync;
  setDispatcherDeps({ llm: llmManager, bridgePort: config.port, queue: aiQueueWorker });
  startScheduler();
  setInterval(() => {
    try {
      const rows = coreDb
        .prepare(`SELECT DISTINCT local_user_id FROM peer_connections`)
        .all() as Array<{ local_user_id: string }>;
      for (const row of rows) {
        void refreshPeerHealth(coreDb, row.local_user_id);
      }
    } catch {
      /* peer table may not exist yet on very old cores */
    }
  }, 5 * 60 * 1000).unref?.();
  void pluginRuntime.emitHook("server:afterListen", {
    operatorTenantId,
    bus,
    operatorDb: db,
    host: getPluginHost(),
    app,
    broadcast,
  });
  void (async () => {
    try {
      const { resumeInterruptedChatTurns } = await import(
        "./services/chat-turn-state.js"
      );
      const result = await resumeInterruptedChatTurns({
        tenants: tenantDatabases(),
      });
      if (result.resumed || result.failedClosed) {
        console.log(
          `[chat-turn] boot resume resumed=${result.resumed} failedClosed=${result.failedClosed}`
        );
      }
    } catch (err) {
      console.warn(
        "[chat-turn] boot resume failed:",
        err instanceof Error ? err.message : err
      );
    }
  })();
});

function gracefulShutdown() {
  stopEventsRelay();
  operationRunWorker.stop();
  releasePoller.stop();
  githubProjectsSyncPoller.stop();
  workerPool.shutdown();
  stopScheduler();
  aiScheduler.stop();
  reflectionService.stop();
  aiQueueWorker.stop();
  llmManager.shutdown();
  embeddingManager.shutdown();
  void pluginRuntime.emitHook("server:shutdown", {
    operatorTenantId,
    bus,
    host: getPluginHost(),
  });
  closeAllTenantDbs();
  closeAllPluginSqlite();
  closeAllUserDbs();
  try {
    coreDb.close();
  } catch {
    /* ignore */
  }
  server.close();
}

process.on("SIGTERM", gracefulShutdown);
process.on("SIGINT", gracefulShutdown);
}
