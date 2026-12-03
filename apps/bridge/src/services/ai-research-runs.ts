/**
 * Host SoR for Autoresearch (Train studio mode).
 * ResearchRun rows live on the Workspace DB next to ai_training_jobs.
 */
import { v4 as uuidv4 } from "uuid";
import type { AppDatabase } from "../db.js";

export interface ResearchRunRow {
  id: string;
  name: string;
  status: string;
  program_skill_id: string | null;
  sandbox_root: string | null;
  budget_seconds: number;
  metric_name: string;
  metric_direction: string;
  best_metric: number | null;
  linked_job_ids_json: string;
  artifact_paths_json: string;
  iterations_json: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
}

export interface CreateResearchRunInput {
  name: string;
  programSkillId?: string | null;
  sandboxRoot?: string | null;
  budgetSeconds?: number;
  metricName?: string;
  metricDirection?: "lower" | "higher";
  notes?: string | null;
}

export function ensureResearchRunsSchema(db: AppDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_research_runs (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      program_skill_id TEXT,
      sandbox_root TEXT,
      budget_seconds INTEGER NOT NULL DEFAULT 600,
      metric_name TEXT NOT NULL DEFAULT 'val_loss',
      metric_direction TEXT NOT NULL DEFAULT 'lower',
      best_metric REAL,
      linked_job_ids_json TEXT NOT NULL DEFAULT '[]',
      artifact_paths_json TEXT NOT NULL DEFAULT '[]',
      iterations_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      finished_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ai_research_runs_status_idx
      ON ai_research_runs(status, updated_at DESC);
  `);
}

export function listResearchRuns(db: AppDatabase, limit = 100): ResearchRunRow[] {
  ensureResearchRunsSchema(db);
  return db
    .prepare(`SELECT * FROM ai_research_runs ORDER BY updated_at DESC LIMIT ?`)
    .all(limit) as ResearchRunRow[];
}

export function getResearchRun(db: AppDatabase, id: string): ResearchRunRow | null {
  ensureResearchRunsSchema(db);
  return (
    (db.prepare(`SELECT * FROM ai_research_runs WHERE id = ?`).get(id) as
      | ResearchRunRow
      | undefined) ?? null
  );
}

export function createResearchRun(
  db: AppDatabase,
  input: CreateResearchRunInput
): ResearchRunRow {
  ensureResearchRunsSchema(db);
  const name = String(input.name ?? "").trim();
  if (!name) throw new Error("name required");
  const id = uuidv4();
  const budgetSeconds =
    typeof input.budgetSeconds === "number" && input.budgetSeconds > 0
      ? Math.floor(input.budgetSeconds)
      : 600;
  const metricName = (input.metricName?.trim() || "val_loss").slice(0, 64);
  const metricDirection = input.metricDirection === "higher" ? "higher" : "lower";

  db.prepare(
    `INSERT INTO ai_research_runs (
       id, name, status, program_skill_id, sandbox_root, budget_seconds,
       metric_name, metric_direction, notes
     ) VALUES (?, ?, 'draft', ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    name,
    input.programSkillId?.trim() || null,
    input.sandboxRoot?.trim() || null,
    budgetSeconds,
    metricName,
    metricDirection,
    input.notes?.trim() || null
  );

  return getResearchRun(db, id)!;
}

export function updateResearchRunStatus(
  db: AppDatabase,
  id: string,
  status: string,
  patch?: {
    bestMetric?: number | null;
    linkedJobIds?: string[];
    iterationsJson?: string;
    artifactPaths?: string[];
    finished?: boolean;
  }
): ResearchRunRow | null {
  ensureResearchRunsSchema(db);
  const current = getResearchRun(db, id);
  if (!current) return null;

  const linked =
    patch?.linkedJobIds != null
      ? JSON.stringify(patch.linkedJobIds)
      : current.linked_job_ids_json;
  const artifacts =
    patch?.artifactPaths != null
      ? JSON.stringify(patch.artifactPaths)
      : current.artifact_paths_json;
  const iterations = patch?.iterationsJson ?? current.iterations_json;
  const best =
    patch && "bestMetric" in patch ? patch.bestMetric : current.best_metric;
  const finishedAt = patch?.finished ? new Date().toISOString() : current.finished_at;

  db.prepare(
    `UPDATE ai_research_runs SET
       status = ?,
       best_metric = ?,
       linked_job_ids_json = ?,
       artifact_paths_json = ?,
       iterations_json = ?,
       updated_at = datetime('now'),
       finished_at = ?
     WHERE id = ?`
  ).run(status, best, linked, artifacts, iterations, finishedAt, id);

  return getResearchRun(db, id);
}
