import { randomUUID } from "node:crypto";
import type { AppDatabase } from "../db.js";
import {
  approveReflectionProposal,
  listReflectionProposals,
  type ReflectionProposal,
} from "./reflection-proposals.js";
import {
  runReflection,
  type ReflectionRunDeps,
  type ReflectionRunResult,
} from "./reflection-runner.js";
import { indexMemory } from "./embeddings/memory-embeddings.js";
import type { EmbeddingClient } from "./embeddings/embedding-client.js";
import {
  getTenantDb,
  pinTenantDb,
  unpinTenantDb,
} from "../tenant-registry.js";
import { githubAppConfigured } from "./github-app.js";
import { createCoreGithubIssue } from "./github-app-issues.js";
import { updateAgent } from "./agents/agents-db.js";
import { setHarnessToolGuidance } from "./harness-components.js";
import { deleteRuleFile } from "./ai-rules.js";
import { deleteSkillFile } from "./ai-skills.js";

export type RsiAutonomyMode = "off" | "propose" | "auto";
export type RsiApplyKind = "memory" | "rule" | "skill";
export type RsiHarnessComponent =
  | "system_prompt"
  | "guardrails"
  | "memory"
  | "skills"
  | "tool_guidance"
  | "scripts";

export const RSI_HARNESS_COMPONENTS: RsiHarnessComponent[] = [
  "system_prompt",
  "guardrails",
  "memory",
  "skills",
  "tool_guidance",
  "scripts",
];

export interface RsiSchedule {
  enabled: boolean;
  cron: string;
  timezone: string;
}

export interface RsiAutonomyConfig {
  mode: RsiAutonomyMode;
  killSwitch: boolean;
  maxRunsPerDay: number;
  maxApplyPerRun: number;
  allowKinds: RsiApplyKind[];
  /** Editable harness components the loop may auto-apply after a probe. */
  allowHarnessComponents: RsiHarnessComponent[];
  /** Pick up open capability gaps during a scheduled or manual cycle. */
  autoBuildGaps: boolean;
  /** Catalog model id for reflection. null means Auto. */
  modelId: string | null;
  benchSuiteId: string | null;
  /** Score drop that triggers automatic rollback and pause. */
  benchRegressionTolerance: number;
  fileCapabilityIssues: boolean;
  schedule: RsiSchedule;
  lastRunAt: string | null;
}

export interface RsiRunRow {
  id: string;
  kind: string;
  mode: string;
  source: string | null;
  trigger: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  proposal_count: number;
  applied_count: number;
  summary_json: string;
  error: string | null;
  rolled_back_at: string | null;
}

export interface RsiAppliedChange {
  type:
    | "memory_activation"
    | "proposal_memory"
    | "rule_activation"
    | "skill_activation"
    | "proposal_rule"
    | "proposal_skill"
    | "harness_edit"
    | "harness_proposal";
  memoryId?: string;
  targetId?: string;
  proposalId?: string;
  componentId?: RsiHarnessComponent;
  after?: string;
  before: {
    status?: string;
    enabled?: number;
    text?: string;
    category?: string | null;
    description?: string;
    body?: string;
    name?: string;
    alwaysApply?: number;
    globsJson?: string | null;
    departmentsJson?: string | null;
    priority?: number;
    toolsJson?: string | null;
    systemPrompt?: string;
    toolGuidance?: string;
  };
  deleteOnRollback?: boolean;
}

export interface RsiRunDeps {
  db: AppDatabase;
  llm?: ReflectionRunDeps["llm"];
  tenantId?: string | null;
  bus?: ReflectionRunDeps["bus"];
  embedder?: EmbeddingClient | null;
  agentId?: string;
  userId?: string | null;
  isAdmin?: boolean;
  /** Test seam. Defaults to runReflection. */
  reflectionRunner?: typeof runReflection;
}

const CONFIG_KEY = "rsi.autonomy";
const DEFAULT_CONFIG: RsiAutonomyConfig = {
  mode: "auto",
  killSwitch: false,
  maxRunsPerDay: 3,
  maxApplyPerRun: 3,
  allowKinds: ["memory", "rule", "skill"],
  allowHarnessComponents: [...RSI_HARNESS_COMPONENTS],
  autoBuildGaps: true,
  modelId: null,
  benchSuiteId: "bench-router-trivial",
  benchRegressionTolerance: 0.05,
  fileCapabilityIssues: false,
  schedule: {
    enabled: true,
    cron: "0 3 * * *",
    timezone: "America/Denver",
  },
  lastRunAt: null,
};

function nowSql(db: AppDatabase): string {
  return (db.prepare(`SELECT datetime('now') AS t`).get() as { t: string }).t;
}

function ensureColumn(
  db: AppDatabase,
  table: string,
  column: string,
  definition: string
): void {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{
    name: string;
  }>;
  if (columns.some((row) => row.name === column)) return;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

export function ensureRsiSchema(db: AppDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_rsi_runs (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL DEFAULT 'reflection',
      mode TEXT NOT NULL,
      source TEXT,
      trigger TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      finished_at TEXT,
      proposal_count INTEGER NOT NULL DEFAULT 0,
      applied_count INTEGER NOT NULL DEFAULT 0,
      summary_json TEXT NOT NULL DEFAULT '{}',
      error TEXT,
      rolled_back_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ai_rsi_runs_started_idx
      ON ai_rsi_runs(started_at DESC);
    CREATE TABLE IF NOT EXISTS ai_rsi_capability_gaps (
      id TEXT PRIMARY KEY,
      feature TEXT NOT NULL,
      action TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      issue_number INTEGER,
      issue_url TEXT,
      error TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ai_rsi_capability_gaps_created_idx
      ON ai_rsi_capability_gaps(created_at DESC);
  `);
  ensureColumn(db, "ai_rsi_runs", "kind", "TEXT NOT NULL DEFAULT 'reflection'");
  ensureColumn(db, "ai_rsi_runs", "source", "TEXT");
  ensureColumn(db, "ai_rsi_runs", "probe_json", "TEXT");
  db.prepare(
    `UPDATE ai_rsi_runs
        SET status = 'error', error = 'Run interrupted', finished_at = datetime('now')
      WHERE status = 'running' AND started_at < datetime('now', '-5 minutes')`
  ).run();
}

function mergeConfig(raw: Partial<RsiAutonomyConfig> | null): RsiAutonomyConfig {
  const base = DEFAULT_CONFIG;
  if (!raw) return { ...base, allowKinds: [...base.allowKinds] };
  const mode: RsiAutonomyMode =
    raw.mode === "auto" ? "auto" : raw.mode === "propose" ? "propose" : "off";
  const allowKinds = Array.isArray(raw.allowKinds)
    ? raw.allowKinds.filter(
        (kind): kind is RsiApplyKind =>
          kind === "memory" || kind === "rule" || kind === "skill"
      )
    : [...base.allowKinds];
  const allowHarnessComponents = Array.isArray(raw.allowHarnessComponents)
    ? raw.allowHarnessComponents.filter(
        (component): component is RsiHarnessComponent =>
          RSI_HARNESS_COMPONENTS.includes(component)
      )
    : [...base.allowHarnessComponents];
  return {
    mode,
    killSwitch: raw.killSwitch === true,
    maxRunsPerDay: clampInt(raw.maxRunsPerDay, 1, 24, base.maxRunsPerDay),
    maxApplyPerRun: clampInt(raw.maxApplyPerRun, 0, 20, base.maxApplyPerRun),
    allowKinds: allowKinds.length ? allowKinds : ["memory"],
    allowHarnessComponents,
    autoBuildGaps:
      raw.autoBuildGaps === undefined
        ? base.autoBuildGaps
        : raw.autoBuildGaps === true,
    benchSuiteId:
      typeof raw.benchSuiteId === "string" && raw.benchSuiteId.trim()
        ? raw.benchSuiteId.trim()
        : null,
    modelId:
      typeof raw.modelId === "string" && raw.modelId.trim()
        ? raw.modelId.trim()
        : null,
    benchRegressionTolerance: (() => {
      const value = Number(raw.benchRegressionTolerance);
      if (!Number.isFinite(value)) return 0.05;
      return Math.min(1, Math.max(0, value));
    })(),
    fileCapabilityIssues: raw.fileCapabilityIssues === true,
    schedule: {
      enabled: raw.schedule?.enabled === true,
      cron:
        typeof raw.schedule?.cron === "string" && raw.schedule.cron.trim()
          ? raw.schedule.cron.trim()
          : "0 3 * * *",
      timezone:
        typeof raw.schedule?.timezone === "string" && raw.schedule.timezone.trim()
          ? raw.schedule.timezone.trim()
          : "America/Denver",
    },
    lastRunAt: typeof raw.lastRunAt === "string" ? raw.lastRunAt : null,
  };
}

function clampInt(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(num)));
}

export function getRsiAutonomy(db: AppDatabase): RsiAutonomyConfig {
  ensureRsiSchema(db);
  const row = db
    .prepare(`SELECT value FROM ai_settings WHERE key = ?`)
    .get(CONFIG_KEY) as { value: string } | undefined;
  if (!row) return mergeConfig(null);
  try {
    return mergeConfig(JSON.parse(row.value) as Partial<RsiAutonomyConfig>);
  } catch {
    return mergeConfig(null);
  }
}

export function patchRsiAutonomy(
  db: AppDatabase,
  patch: Partial<RsiAutonomyConfig>
): RsiAutonomyConfig {
  const current = getRsiAutonomy(db);
  const next = mergeConfig({ ...current, ...patch });
  db.prepare(
    `INSERT INTO ai_settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(CONFIG_KEY, JSON.stringify(next));
  return next;
}

export function listRsiRuns(db: AppDatabase, limit = 20): RsiRunRow[] {
  ensureRsiSchema(db);
  return db
    .prepare(
      `SELECT * FROM ai_rsi_runs ORDER BY started_at DESC LIMIT ?`
    )
    .all(clampInt(limit, 1, 100, 20)) as RsiRunRow[];
}

export function getRsiRun(db: AppDatabase, id: string): RsiRunRow | null {
  ensureRsiSchema(db);
  return (
    (db.prepare(`SELECT * FROM ai_rsi_runs WHERE id = ?`).get(id) as
      | RsiRunRow
      | undefined) ?? null
  );
}

function runsInLastDay(db: AppDatabase): number {
  return (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM ai_rsi_runs
          WHERE started_at >= datetime('now', '-1 day')
            AND status IN ('ok', 'partial', 'error')`
      )
      .get() as { n: number }
  ).n;
}

export function rsiRunBudgetExceeded(db: AppDatabase): boolean {
  return runsInLastDay(db) >= getRsiAutonomy(db).maxRunsPerDay;
}

export function listOpenRsiCapabilityGaps(
  db: AppDatabase,
  limit = 3
): Array<{
  id: string;
  feature: string;
  action: string;
  detail: string;
}> {
  ensureRsiSchema(db);
  return db
    .prepare(
      `SELECT id, feature, action, detail FROM ai_rsi_capability_gaps
        WHERE status = 'draft'
        ORDER BY created_at ASC
        LIMIT ?`
    )
    .all(Math.min(10, Math.max(1, limit))) as Array<{
    id: string;
    feature: string;
    action: string;
    detail: string;
  }>;
}

export function setRsiCapabilityGapStatus(
  db: AppDatabase,
  id: string,
  status: string,
  error?: string
): void {
  ensureRsiSchema(db);
  db.prepare(
    `UPDATE ai_rsi_capability_gaps SET status = ?, error = ? WHERE id = ?`
  ).run(status, error ?? null, id);
}

function benchAverage(
  records: Array<{ score?: number; error?: string | null }>
): number | null {
  const usable = records.filter(
    (record) => !record.error && Number.isFinite(Number(record.score))
  );
  if (!usable.length) return null;
  const sum = usable.reduce((total, record) => total + Number(record.score), 0);
  return sum / usable.length;
}

function benchRunSummary(
  suiteId: string,
  ranAt: string,
  beforeAvg: number | null,
  afterAvg: number | null,
  records: Array<{
    rosterId: string;
    provider: string;
    model: string;
    score: number;
    ok: boolean;
    error?: string | null;
  }>
) {
  return {
    suiteId,
    ranAt,
    beforeAvg,
    afterAvg,
    delta:
      beforeAvg != null && afterAvg != null ? afterAvg - beforeAvg : null,
    records: records.map((record) => ({
      rosterId: record.rosterId,
      provider: record.provider,
      model: record.model,
      score: record.score,
      ok: record.ok,
      error: record.error ?? null,
    })),
  };
}

function skipRun(
  db: AppDatabase,
  mode: RsiAutonomyMode,
  trigger: string,
  reason: string,
  kind = "reflection",
  source: string | null = trigger
): { run: RsiRunRow; status: "skipped"; reason: string } {
  const id = randomUUID();
  const startedAt = nowSql(db);
  db.prepare(
    `INSERT INTO ai_rsi_runs
       (id, kind, mode, source, trigger, status, started_at, finished_at, summary_json)
     VALUES (?, ?, ?, ?, ?, 'skipped', ?, ?, ?)`
  ).run(
    id,
    kind,
    mode,
    source,
    trigger,
    startedAt,
    startedAt,
    JSON.stringify({ reason })
  );
  return { run: getRsiRun(db, id)!, status: "skipped", reason };
}

function beforePendingProposalIds(
  db: AppDatabase,
  agentId: string
): Set<string> {
  return new Set(
    listReflectionProposals(db, agentId, "pending").map((row) => row.id)
  );
}

function beforePendingMemoryIds(db: AppDatabase, agentId: string): Set<string> {
  const rows = db
    .prepare(
      `SELECT id FROM ai_memories WHERE agent_id = ? AND status = 'pending'`
    )
    .all(agentId) as Array<{ id: string }>;
  return new Set(rows.map((row) => row.id));
}

function beforePendingRuleIds(db: AppDatabase, agentId: string): Set<string> {
  const rows = db
    .prepare(`SELECT id FROM ai_rules WHERE agent_id = ? AND status = 'pending'`)
    .all(agentId) as Array<{ id: string }>;
  return new Set(rows.map((row) => row.id));
}

function beforePendingSkillIds(db: AppDatabase, agentId: string): Set<string> {
  const rows = db
    .prepare(`SELECT id FROM ai_skills WHERE agent_id = ? AND status = 'pending'`)
    .all(agentId) as Array<{ id: string }>;
  return new Set(rows.map((row) => row.id));
}

function applyMemoryActivations(
  db: AppDatabase,
  agentId: string,
  beforeIds: Set<string>,
  limit: number,
  embedder?: EmbeddingClient | null
): RsiAppliedChange[] {
  const rows = db
    .prepare(
      `SELECT id, text, status, enabled FROM ai_memories
        WHERE agent_id = ? AND status = 'pending' ORDER BY created_at ASC`
    )
    .all(agentId) as Array<{
    id: string;
    text: string;
    status: string;
    enabled: number;
  }>;
  const applied: RsiAppliedChange[] = [];
  for (const row of rows) {
    if (applied.length >= limit) break;
    if (beforeIds.has(row.id)) continue;
    db.prepare(
      `UPDATE ai_memories SET status = 'active', enabled = 1, updated_at = datetime('now')
        WHERE id = ? AND agent_id = ?`
    ).run(row.id, agentId);
    indexMemory(db, embedder, row.id, row.text);
    applied.push({
      type: "memory_activation",
      memoryId: row.id,
      targetId: row.id,
      before: { status: row.status, enabled: row.enabled },
    });
  }
  return applied;
}

function applyPendingKnowledge(
  db: AppDatabase,
  table: "ai_rules" | "ai_skills",
  agentId: string,
  beforeIds: Set<string>,
  type: "rule_activation" | "skill_activation",
  limit: number
): RsiAppliedChange[] {
  if (limit <= 0) return [];
  const rows = db
    .prepare(
      `SELECT id, status FROM ${table}
        WHERE agent_id = ? AND status = 'pending' ORDER BY created_at ASC`
    )
    .all(agentId) as Array<{ id: string; status: string }>;
  const applied: RsiAppliedChange[] = [];
  for (const row of rows) {
    if (applied.length >= limit) break;
    if (beforeIds.has(row.id)) continue;
    db.prepare(
      `UPDATE ${table} SET status = 'active', updated_at = datetime('now')
        WHERE id = ? AND agent_id = ?`
    ).run(row.id, agentId);
    applied.push({
      type,
      targetId: row.id,
      before: { status: row.status },
    });
  }
  return applied;
}

export function memorySnapshot(
  db: AppDatabase,
  id: string,
  agentId: string
): RsiAppliedChange["before"] | null {
  const row = db
    .prepare(
      `SELECT text, category, enabled, status FROM ai_memories
        WHERE id = ? AND agent_id = ?`
    )
    .get(id, agentId) as
    | { text: string; category: string | null; enabled: number; status: string }
    | undefined;
  if (!row) return null;
  return {
    text: row.text,
    category: row.category,
    enabled: row.enabled,
    status: row.status,
  };
}

export function ruleSnapshot(
  db: AppDatabase,
  id: string,
  agentId: string
): RsiAppliedChange["before"] | null {
  const row = db
    .prepare(
      `SELECT description, body, always_apply, globs_json, departments_json,
              priority, enabled, status
         FROM ai_rules WHERE id = ? AND agent_id = ?`
    )
    .get(id, agentId) as
    | {
        description: string;
        body: string;
        always_apply: number;
        globs_json: string | null;
        departments_json: string | null;
        priority: number;
        enabled: number;
        status: string;
      }
    | undefined;
  if (!row) return null;
  return {
    description: row.description,
    body: row.body,
    alwaysApply: row.always_apply,
    globsJson: row.globs_json,
    departmentsJson: row.departments_json,
    priority: row.priority,
    enabled: row.enabled,
    status: row.status,
  };
}

export function skillSnapshot(
  db: AppDatabase,
  id: string,
  agentId: string
): RsiAppliedChange["before"] | null {
  const row = db
    .prepare(
      `SELECT name, description, body, tools_json, departments_json,
              enabled, status
         FROM ai_skills WHERE id = ? AND agent_id = ?`
    )
    .get(id, agentId) as
    | {
        name: string;
        description: string | null;
        body: string;
        tools_json: string | null;
        departments_json: string | null;
        enabled: number;
        status: string;
      }
    | undefined;
  if (!row) return null;
  return {
    name: row.name,
    description: row.description ?? "",
    body: row.body,
    toolsJson: row.tools_json,
    departmentsJson: row.departments_json,
    enabled: row.enabled,
    status: row.status,
  };
}

function applyProposals(
  db: AppDatabase,
  agentId: string,
  candidates: ReflectionProposal[],
  allowKinds: RsiApplyKind[],
  limit: number
): RsiAppliedChange[] {
  const applied: RsiAppliedChange[] = [];
  for (const proposal of candidates) {
    if (applied.length >= limit) break;
    if (proposal.action !== "update" || !proposal.target_id) continue;

    if (proposal.kind === "memory" && allowKinds.includes("memory")) {
      const before = memorySnapshot(db, proposal.target_id, agentId);
      if (!before) continue;
      if (!approveReflectionProposal(db, proposal.id)) continue;
      applied.push({
        type: "proposal_memory",
        memoryId: proposal.target_id,
        proposalId: proposal.id,
        before,
      });
      continue;
    }

    if (proposal.kind === "rule" && allowKinds.includes("rule")) {
      const before = ruleSnapshot(db, proposal.target_id, agentId);
      if (!before) continue;
      if (!approveReflectionProposal(db, proposal.id)) continue;
      applied.push({
        type: "proposal_rule",
        targetId: proposal.target_id,
        proposalId: proposal.id,
        before,
      });
      continue;
    }

    if (proposal.kind === "skill" && allowKinds.includes("skill")) {
      const before = skillSnapshot(db, proposal.target_id, agentId);
      if (!before) continue;
      if (!approveReflectionProposal(db, proposal.id)) continue;
      applied.push({
        type: "proposal_skill",
        targetId: proposal.target_id,
        proposalId: proposal.id,
        before,
      });
    }
  }
  return applied;
}

/**
 * Long RSI awaits (bench, reflection) can overlap background tenant scans.
 * Under the tenant LRU cap those scans may evict this workspace DB, closing
 * the handle a run still holds. Pin it across each await.
 */
function pinForRun(deps: RsiRunDeps): () => void {
  const tenantId = deps.tenantId?.trim();
  if (!tenantId) return () => {};
  getTenantDb(tenantId);
  pinTenantDb(tenantId);
  return () => unpinTenantDb(tenantId);
}

export async function runRsiCycle(
  deps: RsiRunDeps,
  trigger = "manual"
): Promise<{
  status: "skipped" | "ok" | "partial" | "error";
  run: RsiRunRow;
  reflection?: ReflectionRunResult;
  applied: RsiAppliedChange[];
  reason?: string;
}> {
  const { db } = deps;
  ensureRsiSchema(db);
  const config = getRsiAutonomy(db);
  const agentId = deps.agentId?.trim() || "intelligence";
  if (config.mode === "off") {
    return { ...skipRun(db, config.mode, trigger, "RSI autonomy is off"), applied: [] };
  }
  if (config.killSwitch) {
    return {
      ...skipRun(db, config.mode, trigger, "RSI kill switch is on"),
      applied: [],
    };
  }
  if (runsInLastDay(db) >= config.maxRunsPerDay) {
    return {
      ...skipRun(db, config.mode, trigger, "RSI daily run budget reached"),
      applied: [],
    };
  }
  if (!deps.reflectionRunner && !deps.llm) {
    return {
      ...skipRun(db, config.mode, trigger, "LLM manager is unavailable"),
      applied: [],
    };
  }

  const id = randomUUID();
  const startedAt = nowSql(db);
  db.prepare(
    `INSERT INTO ai_rsi_runs
       (id, kind, mode, source, trigger, status, started_at)
     VALUES (?, 'reflection', ?, ?, ?, 'running', ?)`
  ).run(id, config.mode, trigger, trigger, startedAt);

  const beforeProposals = beforePendingProposalIds(db, agentId);
  const beforeMemories = beforePendingMemoryIds(db, agentId);
  const beforeRules = beforePendingRuleIds(db, agentId);
  const beforeSkills = beforePendingSkillIds(db, agentId);
  let benchResult: unknown = null;
  let benchBeforeAvg: number | null = null;
  if (config.benchSuiteId) {
    const release = pinForRun(deps);
    try {
      const { runBenchSuite } = await import(
        "./inference-router/bench-runner.js"
      );
      const result = await runBenchSuite({
        suiteId: config.benchSuiteId as never,
      });
      benchBeforeAvg = benchAverage(result.records);
      benchResult = benchRunSummary(
        result.suiteId,
        result.ranAt,
        benchBeforeAvg,
        benchBeforeAvg,
        result.records
      );
    } catch (err) {
      benchResult = { error: err instanceof Error ? err.message : String(err) };
    } finally {
      release();
    }
  }

  const runner = deps.reflectionRunner ?? runReflection;
  let reflection: ReflectionRunResult;
  const releaseReflection = pinForRun(deps);
  try {
    const reflectionPromise = runner(
      {
        db,
        llm: deps.llm!,
        tenantId: deps.tenantId,
        bus: deps.bus,
        embedder: deps.embedder ?? null,
        mode: "approval",
        force: true,
        cloudFallback: true,
        isAdmin: deps.isAdmin,
        userId: deps.userId,
        modelId: config.modelId,
      },
      agentId,
      "manual"
    );
    let timeout: ReturnType<typeof setTimeout> | null = null;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeout = setTimeout(
        () => reject(new Error("RSI reflection timed out after 120s")),
        120_000
      );
    });
    try {
      reflection = await Promise.race([reflectionPromise, timeoutPromise]);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const liveDb = deps.tenantId ? getTenantDb(deps.tenantId) : db;
    liveDb.prepare(
      `UPDATE ai_rsi_runs SET status = 'error', finished_at = datetime('now'), error = ? WHERE id = ?`
    ).run(message, id);
    return {
      status: "error",
      run: getRsiRun(liveDb, id)!,
      applied: [],
      reason: message,
    };
  } finally {
    releaseReflection();
  }

  // Reflection can take minutes on a cloud provider. The tenant registry may
  // close an idle DB during that await, so reacquire before writing results.
  const liveDb = deps.tenantId ? getTenantDb(deps.tenantId) : db;

  if (!reflection.ok) {
    liveDb.prepare(
      `UPDATE ai_rsi_runs SET status = 'error', finished_at = datetime('now'), error = ? WHERE id = ?`
    ).run(reflection.error ?? "Reflection failed", id);
    return {
      status: "error",
      run: getRsiRun(liveDb, id)!,
      reflection,
      applied: [],
      reason: reflection.error,
    };
  }

  const newProposals = listReflectionProposals(liveDb, agentId, "pending").filter(
    (proposal) => !beforeProposals.has(proposal.id)
  );
  let applied: RsiAppliedChange[] = [];
  if (config.mode === "auto") {
    applied = applyProposals(
      liveDb,
      agentId,
      newProposals,
      config.allowKinds,
      config.maxApplyPerRun
    );
    let remaining = Math.max(0, config.maxApplyPerRun - applied.length);
    if (config.allowKinds.includes("memory") && remaining > 0) {
      const added = applyMemoryActivations(
        liveDb,
        agentId,
        beforeMemories,
        remaining,
        deps.embedder ?? null
      );
      applied = applied.concat(added);
      remaining -= added.length;
    }
    if (config.allowKinds.includes("rule") && remaining > 0) {
      const added = applyPendingKnowledge(
        liveDb,
        "ai_rules",
        agentId,
        beforeRules,
        "rule_activation",
        remaining
      );
      applied = applied.concat(added);
      remaining -= added.length;
    }
    if (config.allowKinds.includes("skill") && remaining > 0) {
      applied = applied.concat(
        applyPendingKnowledge(
          liveDb,
          "ai_skills",
          agentId,
          beforeSkills,
          "skill_activation",
          remaining
        )
      );
    }
  }

  const gapsProcessed: Array<{ id: string; status: string }> = [];
  if (
    config.mode === "auto" &&
    config.autoBuildGaps &&
    config.allowHarnessComponents.length > 0
  ) {
    const openGaps = listOpenRsiCapabilityGaps(
      liveDb,
      Math.min(config.maxApplyPerRun, 3)
    );
    for (const gap of openGaps) {
      const task = `${gap.feature}: ${gap.action}.${gap.detail ? ` ${gap.detail}` : ""}`;
      const candidates = [
        {
          componentId: "tool_guidance" as const,
          content: `For ${gap.feature}: ${gap.action}.${gap.detail ? ` ${gap.detail}` : ""}`,
        },
      ];
      try {
        const { runHarnessLoop } = await import("./harness-loop.js");
        const result = await runHarnessLoop(liveDb, {
          agentId,
          task,
          gapId: gap.id,
          candidates,
          source: "gap",
        });
        gapsProcessed.push({ id: gap.id, status: result.status });
        setRsiCapabilityGapStatus(
          liveDb,
          gap.id,
          result.status === "adopted"
            ? "built"
            : result.status === "awaiting_approval"
              ? "proposed"
              : "kept"
        );
      } catch (err) {
        gapsProcessed.push({ id: gap.id, status: "error" });
        setRsiCapabilityGapStatus(
          liveDb,
          gap.id,
          "error",
          err instanceof Error ? err.message : String(err)
        );
      }
    }
  }

  let benchRegressionDelta: number | null = null;
  let benchRegressionTriggered = false;
  if (applied.length > 0 && config.benchSuiteId && benchBeforeAvg != null) {
    const release = pinForRun(deps);
    try {
      const { runBenchSuite } = await import(
        "./inference-router/bench-runner.js"
      );
      const result = await runBenchSuite({
        suiteId: config.benchSuiteId as never,
      });
      const afterAvg = benchAverage(result.records);
      benchResult = benchRunSummary(
        result.suiteId,
        result.ranAt,
        benchBeforeAvg,
        afterAvg,
        result.records
      );
      benchRegressionDelta =
        afterAvg != null ? afterAvg - benchBeforeAvg : null;
      benchRegressionTriggered =
        benchRegressionDelta != null &&
        benchRegressionDelta < -config.benchRegressionTolerance;
    } catch (err) {
      benchResult = {
        ...(typeof benchResult === "object" && benchResult != null
          ? benchResult
          : {}),
        postError: err instanceof Error ? err.message : String(err),
      };
    } finally {
      release();
    }
  }

  const pendingMemories = (
    liveDb
      .prepare(
        `SELECT COUNT(*) AS n FROM ai_memories WHERE agent_id = ? AND status = 'pending'`
      )
      .get(agentId) as { n: number }
  ).n;
  const pendingRules = (
    liveDb
      .prepare(
        `SELECT COUNT(*) AS n FROM ai_rules WHERE agent_id = ? AND status = 'pending'`
      )
      .get(agentId) as { n: number }
  ).n;
  const pendingSkills = (
    liveDb
      .prepare(
        `SELECT COUNT(*) AS n FROM ai_skills WHERE agent_id = ? AND status = 'pending'`
      )
      .get(agentId) as { n: number }
  ).n;

  const status = benchRegressionTriggered
    ? "error"
    : config.mode === "auto" && applied.length === 0 && newProposals.length > 0
      ? "partial"
      : "ok";
  const summary = {
    kind: "reflection",
    source: trigger,
    agentId,
    mode: config.mode,
    reflectionSummary: reflection.summary,
    pendingProposals: newProposals.map((proposal) => ({
      id: proposal.id,
      kind: proposal.kind,
      action: proposal.action,
      targetId: proposal.target_id,
    })),
    pendingMemories,
    pendingRules,
    pendingSkills,
    applied,
    gapsProcessed,
    bench: benchResult,
    benchRegression: {
      delta: benchRegressionDelta,
      tolerance: config.benchRegressionTolerance,
      rolledBack: benchRegressionTriggered,
      paused: benchRegressionTriggered,
    },
  };
  liveDb.prepare(
    `UPDATE ai_rsi_runs
        SET status = ?, finished_at = datetime('now'),
            proposal_count = ?, applied_count = ?, summary_json = ?
      WHERE id = ?`
  ).run(
    status,
    newProposals.length,
    applied.length,
    JSON.stringify(summary),
    id
  );
  patchRsiAutonomy(liveDb, { lastRunAt: startedAt });

  if (benchRegressionTriggered) {
    const reason = `Bench regressed by ${benchRegressionDelta?.toFixed(3)} (tolerance ${config.benchRegressionTolerance}); rolled back and paused RSI`;
    liveDb.prepare(`UPDATE ai_rsi_runs SET error = ? WHERE id = ?`).run(reason, id);
    rollbackRsiRun(liveDb, id);
    patchRsiAutonomy(liveDb, { killSwitch: true });
    return {
      status: "error",
      run: getRsiRun(liveDb, id)!,
      reflection,
      applied: [],
      reason,
    };
  }

  return {
    status,
    run: getRsiRun(liveDb, id)!,
    reflection,
    applied,
  };
}

export function rollbackRsiRun(
  db: AppDatabase,
  runId: string
): { ok: boolean; restored: number; errors: string[] } {
  ensureRsiSchema(db);
  const run = getRsiRun(db, runId);
  if (!run) return { ok: false, restored: 0, errors: ["RSI run not found"] };
  if (run.rolled_back_at) {
    return { ok: false, restored: 0, errors: ["RSI run already rolled back"] };
  }
  let summary: {
    applied?: RsiAppliedChange[];
    changes?: RsiAppliedChange[];
    agentId?: string;
  } = {};
  try {
    summary = JSON.parse(run.summary_json || "{}") as {
      applied?: RsiAppliedChange[];
      changes?: RsiAppliedChange[];
      agentId?: string;
    };
  } catch {
    return { ok: false, restored: 0, errors: ["RSI run summary is invalid"] };
  }
  const applied = summary.applied ?? summary.changes ?? [];
  if (applied.length === 0) {
    return {
      ok: false,
      restored: 0,
      errors: ["RSI run has no rollback changes"],
    };
  }
  const errors: string[] = [];
  let restored = 0;
  for (const change of [...applied].reverse()) {
    const targetId = change.targetId ?? change.memoryId ?? "";
    if (change.type === "harness_edit") {
      const agentId = summary.agentId ?? "intelligence";
      try {
        if (change.componentId === "system_prompt") {
          updateAgent(db, agentId, {
            systemPrompt: change.before.systemPrompt ?? "",
          });
        } else if (change.componentId === "tool_guidance") {
          setHarnessToolGuidance(
            db,
            agentId,
            change.before.toolGuidance ?? ""
          );
        }
        restored += 1;
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
      continue;
    }
    if (change.deleteOnRollback) {
      try {
        if (change.type === "proposal_rule") {
          deleteRuleFile(db, targetId);
        } else if (change.type === "proposal_skill") {
          deleteSkillFile(db, targetId);
        } else if (change.type === "proposal_memory") {
          db.prepare(`DELETE FROM ai_memories WHERE id = ?`).run(targetId);
        }
        restored += 1;
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
      continue;
    }
    if (change.type === "memory_activation") {
      try {
        db.prepare(
          `UPDATE ai_memories SET status = ?, enabled = ?, updated_at = datetime('now')
            WHERE id = ?`
        ).run(
          change.before.status ?? "pending",
          change.before.enabled ?? 1,
          targetId
        );
        restored += 1;
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
      continue;
    }
    if (
      change.type === "rule_activation" ||
      change.type === "skill_activation"
    ) {
      const table = change.type === "rule_activation" ? "ai_rules" : "ai_skills";
      try {
        db.prepare(
          `UPDATE ${table} SET status = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(change.before.status ?? "pending", targetId);
        restored += 1;
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
      continue;
    }
    if (change.type === "proposal_rule" || change.type === "proposal_skill") {
      const table = change.type === "proposal_rule" ? "ai_rules" : "ai_skills";
      try {
        if (change.type === "proposal_rule") {
          db.prepare(
            `UPDATE ai_rules SET description = ?, body = ?, always_apply = ?,
                    globs_json = ?, departments_json = ?, priority = ?,
                    enabled = ?, status = ?, updated_at = datetime('now')
              WHERE id = ?`
          ).run(
            change.before.description ?? "",
            change.before.body ?? "",
            change.before.alwaysApply ?? 0,
            change.before.globsJson ?? null,
            change.before.departmentsJson ?? null,
            change.before.priority ?? 50,
            change.before.enabled ?? 1,
            change.before.status ?? "active",
            targetId
          );
        } else {
          db.prepare(
            `UPDATE ai_skills SET name = ?, description = ?, body = ?,
                    tools_json = ?, departments_json = ?, enabled = ?,
                    status = ?, updated_at = datetime('now')
              WHERE id = ?`
          ).run(
            change.before.name ?? targetId,
            change.before.description ?? "",
            change.before.body ?? "",
            change.before.toolsJson ?? null,
            change.before.departmentsJson ?? null,
            change.before.enabled ?? 1,
            change.before.status ?? "active",
            targetId
          );
        }
        restored += 1;
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
      continue;
    }
    if (change.type === "proposal_memory") {
      try {
        db.prepare(
          `UPDATE ai_memories SET text = ?, category = ?, enabled = ?, status = ?,
                  updated_at = datetime('now')
            WHERE id = ?`
        ).run(
          change.before.text ?? "",
          change.before.category ?? null,
          change.before.enabled ?? 1,
          change.before.status ?? "active",
          targetId
        );
        restored += 1;
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }
  }
  db.prepare(
    `UPDATE ai_rsi_runs SET status = 'rolled_back', rolled_back_at = datetime('now') WHERE id = ?`
  ).run(runId);
  return { ok: errors.length === 0, restored, errors };
}

export function listRsiCapabilityGaps(db: AppDatabase, limit = 50) {
  ensureRsiSchema(db);
  return db
    .prepare(
      `SELECT * FROM ai_rsi_capability_gaps ORDER BY created_at DESC LIMIT ?`
    )
    .all(clampInt(limit, 1, 200, 50));
}

export async function recordRsiCapabilityGap(
  db: AppDatabase,
  input: { feature: string; action: string; detail?: string }
): Promise<{
  id: string;
  status: string;
  issueNumber?: number;
  issueUrl?: string;
  error?: string;
}> {
  ensureRsiSchema(db);
  const config = getRsiAutonomy(db);
  const id = randomUUID();
  db.prepare(
    `INSERT INTO ai_rsi_capability_gaps (id, feature, action, detail, status)
     VALUES (?, ?, ?, ?, 'draft')`
  ).run(id, input.feature.trim(), input.action.trim(), input.detail ?? "");
  if (!config.fileCapabilityIssues || !githubAppConfigured()) {
    return { id, status: "draft" };
  }
  try {
    const issue = await createCoreGithubIssue({
      title: `[Agent capability] ${input.feature}: ${input.action}`,
      body: [
        "## Capability gap",
        "",
        `Feature: ${input.feature}`,
        `Action: ${input.action}`,
        "",
        input.detail || "(no detail provided)",
        "",
        "Reported by the RSI capability loop.",
      ].join("\n"),
      labels: ["agent-reported"],
    });
    db.prepare(
      `UPDATE ai_rsi_capability_gaps
          SET status = 'filed', issue_number = ?, issue_url = ?
        WHERE id = ?`
    ).run(issue.number, issue.htmlUrl, id);
    return {
      id,
      status: "filed",
      issueNumber: issue.number,
      issueUrl: issue.htmlUrl,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    db.prepare(
      `UPDATE ai_rsi_capability_gaps SET status = 'error', error = ? WHERE id = ?`
    ).run(message, id);
    return { id, status: "error", error: message };
  }
}
