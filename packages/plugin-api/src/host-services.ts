import type { IRouter, Request } from "express";

/** Opaque tenant SQLite handle — plugins must not cast without bridge types. */
export type TenantDb = unknown;

/** Plugin-registered scheduler hooks (e.g. optimization card phases). */
export interface PluginSchedulerHost {
  finalizeCombinePhaseIfComplete: (...args: unknown[]) => unknown;
  finalizeOosPhaseIfComplete: (...args: unknown[]) => unknown;
  finalizeSweepPhaseIfComplete: (...args: unknown[]) => unknown;
  isCombinePhaseSubtask: (subtask: { title: string }) => boolean;
  isMultiBacktestSubtask: (subtask: { title: string }) => boolean;
  isOosPhaseSubtask: (subtask: { title: string }) => boolean;
  isSweepPhaseSubtask: (subtask: { title: string }) => boolean;
  recordCompletedCombineRun: (...args: unknown[]) => unknown;
  recordCompletedOosRun: (...args: unknown[]) => unknown;
  recordCompletedSweepRun: (...args: unknown[]) => unknown;
  syncCombineCursorFromRuns: (...args: unknown[]) => unknown;
  syncOosCursorFromRuns: (...args: unknown[]) => unknown;
  syncSweepCursorFromRuns: (...args: unknown[]) => unknown;
  tryDeterministicCombineKick: (...args: unknown[]) => Promise<unknown>;
  tryDeterministicOosKick: (...args: unknown[]) => Promise<unknown>;
  tryDeterministicSweepKick: (...args: unknown[]) => Promise<unknown>;
  /**
   * Optional plugin-owned SQLite for domain rows (e.g. backtest_runs).
   * When present, Core autonomous code must prefer this over the workspace tenant DB.
   */
  resolveTenantBusinessDb?(tenantId: string): TenantDb | null;
}

export interface SystemEventRow {
  type: string;
  payload_json: string | null;
}

export interface CardAwaitingHost {
  findCardsAwaitingRef(
    db: TenantDb,
    kind: string,
    refId: string
  ): Array<{ id: string }>;
  markCardAwaitingTerminal(
    db: TenantDb,
    cardId: string,
    payload: Record<string, unknown>
  ): void;
  appendCardComment(
    db: TenantDb,
    cardId: string,
    text: string,
    kind: string
  ): void;
}

export type HealthProbeFn = () => Promise<{ ok: boolean; detail?: string }>;
export type IpcEnqueueFn = (line: string, chartbookKey?: string) => string;

export interface PluginHostServices {
  getTenantDb(tenantId: string): TenantDb;
  getReqTenantDb(req: Request): TenantDb;
  /**
   * Open a plugin-private SQLite file for a tenant.
   * Path: `{dataDir}/plugin-data/{tenantId}/{pluginId}.sqlite`.
   * Not the workspace/core tenant DB. Use this for plugin domain data
   * (sessions, blueprints, caches) instead of writing into core tables.
   * Required for in-process Bridge plugins. Community child hosts may deny.
   */
  openPluginDb(pluginId: string, tenantId: string): TenantDb;
  createPluginRouter(): IRouter;
  /**
   * Mount a plugin HTTP route through Bridge route slots so install/reload
   * updates handlers without a process restart. Prefer `api.routes.mount` in
   * `register`; use this from `server:beforeListen` instead of raw `app.use`.
   */
  mountPluginRoute?(pluginId: string, path: string, router: IRouter): void;
  /**
   * Platform analytics / coarse plugin telemetry only.
   * Market ticks and bars belong in domain plugins (e.g. Sierra), not this store.
   */
  getTimeseriesStore(): {
    analyticsQuery(sql: string, opts?: { tenantId?: string | null }): Promise<unknown[]>;
    append(
      dataset: string,
      entity: string,
      row: Record<string, string | number | boolean | null>,
      opts?: { tenantId?: string | null }
    ): void;
    appendPlatformMetric?(
      dataset: string,
      entity: string,
      row: Record<string, string | number | boolean | null>,
      opts?: { tenantId?: string | null }
    ): void;
    appendBatch?(
      dataset: string,
      entity: string,
      rows: Array<Record<string, string | number | boolean | null>>,
      opts?: { tenantId?: string | null }
    ): void;
  };
  bootstrapTradingDepartment(db: TenantDb): void;
  /** Loopback Bridge HTTP (always allowed; not external egress). */
  bridgeFetch(path: string, init?: RequestInit): Promise<Response>;
  /**
   * Outbound http(s) for plugins (#290). Enforced against capability grants
   * when the host is bound per-plugin. Prefer this over raw `fetch`.
   */
  externalFetch?(url: string | URL, init?: RequestInit): Promise<Response>;
  emitPlatformEvent?(input: {
    type: string;
    actor: { kind: string; id?: string | null };
    payload?: Record<string, unknown>;
    /** Required Workspace id. */
    tenantId: string;
  }): void;

  /** Register a named health probe (plugins choose ids, e.g. "chart-ipc"). */
  registerHealthProbe?(id: string, fn: HealthProbeFn): void;
  pingHealthProbe?(id: string): Promise<{ ok: boolean; detail?: string }>;

  /**
   * Pluggable local-train backends (job-spec JSON in, progress=NN% stdout).
   * Train/LoRA studio plugin registers peft/unsloth/scratch implementations.
   * Core never imports Unsloth.
   */
  registerTrainerBackend?(backend: {
    info: {
      id: string;
      kind: string;
      label: string;
      description?: string;
      available: boolean;
      supportsBudget?: boolean;
      pluginId?: string;
    };
    resolveSpawn(req: {
      jobId: string;
      spec: Record<string, unknown>;
      pythonBin: string;
      repoRoot: string;
    }): {
      command: string;
      args: string[];
      cwd?: string;
      env?: NodeJS.ProcessEnv;
    };
  }): void;
  listTrainerBackends?(): Array<{
    id: string;
    kind: string;
    label: string;
    description?: string;
    available: boolean;
    supportsBudget?: boolean;
    pluginId?: string;
  }>;

  /** Register a named IPC line enqueue handler. */
  registerIpcEnqueue?(id: string, fn: IpcEnqueueFn): void;
  enqueueIpcLine?(id: string, line: string, chartbookKey?: string): string;

  /** Register a named scheduler host for autonomous card phases. */
  getPluginScheduler?(id: string): PluginSchedulerHost | null;
  registerPluginScheduler?(id: string, api: PluginSchedulerHost): void;

  /** Durable system event side-effects (e.g. backtest terminal → Kanban). */
  registerSystemEventHandler?(
    fn: (event: SystemEventRow) => void
  ): void;
  dispatchSystemEventHandlers?(event: SystemEventRow): void;
  cardAwaiting?: CardAwaitingHost;
  kickAutonomousRunner?(reason?: string): void;
  registerAutonomousRunnerKick?(fn: (reason?: string) => void): void;
}
