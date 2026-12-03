import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { v4 as uuidv4 } from "uuid";
import { config } from "../config.js";
import type { AppDatabase } from "../db.js";
import { createAdapter, getAdapter } from "./ai-adapters.js";
import {
  createExternalScriptBackend,
  createPeftQloraStubBackend,
  createScratchBudgetStubBackend,
  getTrainerBackend,
  listTrainerBackends,
  registerTrainerBackend,
  type TrainerBackendInfo,
  type TrainerJobSpec,
} from "./trainer-backend.js";

export interface TrainingJobConfig {
  adapterName: string;
  domain?: string;
  description?: string;
  datasetPath?: string;
  datasetId?: string;
  baseModel?: string;
  epochs?: number;
  learningRate?: number;
  loraRank?: number;
  /** Registered TrainerBackend id (peft_qlora, unsloth_qlora, scratch_budget, …). */
  backendId?: string;
  /** Autoresearch wall-clock budget (seconds). */
  budgetSeconds?: number;
  [key: string]: unknown;
}

export interface TrainingJobRow {
  id: string;
  adapter_id: string;
  status: string;
  config_json: string;
  log: string;
  progress: number;
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

const DEFAULT_BACKEND_ID = "unsloth_qlora";

/**
 * Spawns a pluggable TrainerBackend for a job, streaming stdout into
 * ai_training_jobs.log and parsing progress=NN% markers. On success the
 * adapter row is pointed at the produced GGUF under adaptersDir.
 *
 * Core never imports Unsloth; optional Local script is an external_script backend.
 */
/** Per-tenant managers so jobs/datasets resolve against the Workspace DB, not the boot operator pin. */
const managersByDb = new WeakMap<AppDatabase, AiTrainingManager>();

export function getAiTrainingManager(db: AppDatabase): AiTrainingManager {
  let manager = managersByDb.get(db);
  if (!manager) {
    manager = new AiTrainingManager(db);
    managersByDb.set(db, manager);
  }
  return manager;
}

export class AiTrainingManager {
  private activeProc: ChildProcess | null = null;
  private activeJobId: string | null = null;
  private builtinsRegistered = false;

  constructor(private readonly db: AppDatabase) {
    this.ensureBuiltinBackends();
  }

  private pythonBin(): string {
    return process.env.PYTHON_BIN ?? (os.platform() === "win32" ? "python" : "python3");
  }

  private unslothScriptPath(): string {
    return path.join(config.repoRoot, "scripts", "ai", "unsloth-train.py");
  }

  /** Register host built-in backends once (idempotent). Never clobber plugin registrations. */
  ensureBuiltinBackends(): void {
    if (this.builtinsRegistered) return;
    this.builtinsRegistered = true;

    const script = this.unslothScriptPath();
    const unslothAvailable = fs.existsSync(script);
    const registerIfAbsent = (backend: ReturnType<typeof createPeftQloraStubBackend>) => {
      if (!getTrainerBackend(backend.info.id)) registerTrainerBackend(backend);
    };
    registerIfAbsent(
      createExternalScriptBackend({
        id: "unsloth_qlora",
        kind: "unsloth_qlora",
        label: "Unsloth QLoRA (Local optional)",
        description:
          "Optional Local-only path that shells scripts/ai/unsloth-train.py when the pip env exists. Not required for OSS core CI.",
        scriptPath: script,
        available: unslothAvailable,
      })
    );
    registerIfAbsent(
      createExternalScriptBackend({
        id: "external_script",
        kind: "external_script",
        label: "External trainer script",
        description: "Generic external Python trainer script (same contract as Unsloth Local).",
        scriptPath: script,
        available: unslothAvailable,
      })
    );
    registerIfAbsent(createPeftQloraStubBackend());
    registerIfAbsent(createScratchBudgetStubBackend());
  }

  listBackends(): TrainerBackendInfo[] {
    this.ensureBuiltinBackends();
    return listTrainerBackends();
  }

  listJobs(limit = 100): TrainingJobRow[] {
    return this.db
      .prepare(`SELECT * FROM ai_training_jobs ORDER BY created_at DESC LIMIT ?`)
      .all(limit) as TrainingJobRow[];
  }

  getJob(id: string): TrainingJobRow | null {
    return (
      (this.db.prepare(`SELECT * FROM ai_training_jobs WHERE id = ?`).get(id) as
        | TrainingJobRow
        | undefined) ?? null
    );
  }

  /**
   * Route-facing entry point: creates and launches a training job, returning
   * the new job id. Rejects if a job is already running (one trainer at a time).
   */
  async startJob(jobConfig: TrainingJobConfig): Promise<string> {
    if (this.activeJobId) {
      throw new Error("A training job is already running");
    }
    if (!jobConfig.adapterName || !String(jobConfig.adapterName).trim()) {
      throw new Error("adapterName required");
    }
    const job = this.createJob(jobConfig);
    return job.id;
  }

  /** Kills the currently running trainer (if any). */
  cancelJob(): boolean {
    if (!this.activeProc || !this.activeJobId) return false;
    const jobId = this.activeJobId;
    try {
      this.activeProc.kill("SIGTERM");
    } catch {
      /* ignore */
    }
    this.markError(jobId, "Cancelled by user");
    this.activeProc = null;
    this.activeJobId = null;
    return true;
  }

  /** Creates the adapter (disabled) + job row, then kicks off the trainer. */
  createJob(jobConfig: TrainingJobConfig): TrainingJobRow {
    this.ensureBuiltinBackends();
    const resolved = this.resolveJobConfig(jobConfig);
    const backendId = String(resolved.backendId ?? DEFAULT_BACKEND_ID);

    const adapter = createAdapter(this.db, {
      name: resolved.adapterName,
      path: path.join(config.ai.adaptersDir, `${slug(resolved.adapterName)}.gguf`),
      description: resolved.description ?? null,
      domain: resolved.domain ?? null,
      enabled: false,
      defaultScale: 1.0,
    });

    const jobId = uuidv4();
    const outputDir = config.ai.adaptersDir;
    fs.mkdirSync(outputDir, { recursive: true });
    const spec: TrainerJobSpec = {
      adapterId: slug(resolved.adapterName),
      adapterDbId: adapter.id,
      outputDir,
      baseModel: String(resolved.baseModel),
      llamaCppDir: resolved.llamaCppDir as string | undefined,
      datasetPath: String(resolved.datasetPath),
      epochs: Number(resolved.epochs ?? 3),
      learningRate: Number(resolved.learningRate ?? 2e-4),
      loraRank: Number(resolved.loraRank ?? 16),
      domain: resolved.domain as string | undefined,
      description: resolved.description as string | undefined,
      adapterName: resolved.adapterName,
      backendId,
      budgetSeconds:
        typeof resolved.budgetSeconds === "number" ? resolved.budgetSeconds : undefined,
      specFile: "", // filled just before spawn
    };

    this.db
      .prepare(
        `INSERT INTO ai_training_jobs (id, adapter_id, status, config_json, log, progress)
         VALUES (?, ?, 'pending', ?, '', 0)`
      )
      .run(jobId, adapter.id, JSON.stringify(spec));

    this.spawnTrainer(jobId, spec);
    return this.getJob(jobId)!;
  }

  /** Normalizes job config: resolves dataset id, defaults base model + backend. */
  private resolveJobConfig(jobConfig: TrainingJobConfig): TrainingJobConfig {
    let datasetPath = jobConfig.datasetPath?.trim() || undefined;
    if (!datasetPath && jobConfig.datasetId) {
      const row = this.db
        .prepare(`SELECT path FROM ai_datasets WHERE id = ?`)
        .get(jobConfig.datasetId) as { path: string } | undefined;
      if (!row?.path) {
        throw new Error(`Dataset not found: ${jobConfig.datasetId}`);
      }
      datasetPath = row.path;
    }
    if (!datasetPath) {
      throw new Error("datasetPath or datasetId required");
    }
    if (!fs.existsSync(datasetPath)) {
      throw new Error(`Dataset file not found: ${datasetPath}`);
    }

    return {
      ...jobConfig,
      datasetPath,
      baseModel: jobConfig.baseModel?.trim() || config.ai.trainBaseModel,
      llamaCppDir: config.ai.llamaCppDir,
      epochs: jobConfig.epochs ?? 3,
      learningRate: jobConfig.learningRate ?? 2e-4,
      loraRank: jobConfig.loraRank ?? 16,
      backendId: jobConfig.backendId?.trim() || DEFAULT_BACKEND_ID,
    };
  }

  private spawnTrainer(jobId: string, spec: TrainerJobSpec): void {
    const specFile = path.join(os.tmpdir(), `ai-train-${jobId}.json`);
    const backendId = String(spec.backendId ?? DEFAULT_BACKEND_ID);
    const backend = getTrainerBackend(backendId);
    if (!backend) {
      this.markError(jobId, `Unknown trainer backend: ${backendId}`);
      return;
    }

    const writableSpec: TrainerJobSpec = { ...spec, specFile };
    try {
      fs.writeFileSync(specFile, JSON.stringify(writableSpec, null, 2), "utf8");
    } catch (err) {
      this.markError(jobId, `Failed to write job spec: ${String(err)}`);
      return;
    }

    let spawnPlan;
    try {
      spawnPlan = backend.resolveSpawn({
        jobId,
        spec: writableSpec,
        pythonBin: this.pythonBin(),
        repoRoot: config.repoRoot,
      });
    } catch (err) {
      this.markError(jobId, err instanceof Error ? err.message : String(err));
      try {
        fs.unlinkSync(specFile);
      } catch {
        /* ignore */
      }
      return;
    }

    this.db
      .prepare(
        `UPDATE ai_training_jobs SET status = 'running', started_at = datetime('now') WHERE id = ?`
      )
      .run(jobId);

    let proc: ChildProcess;
    try {
      proc = spawn(spawnPlan.command, spawnPlan.args, {
        cwd: spawnPlan.cwd ?? config.repoRoot,
        env: spawnPlan.env ? { ...process.env, ...spawnPlan.env } : undefined,
        windowsHide: true,
      });
    } catch (err) {
      this.markError(jobId, `Failed to spawn trainer: ${String(err)}`);
      return;
    }
    this.activeProc = proc;
    this.activeJobId = jobId;

    const onChunk = (buf: Buffer) => {
      const text = buf.toString("utf8");
      this.appendLog(jobId, text);
      const m = text.match(/progress=(\d+(?:\.\d+)?)%/);
      if (m) this.setProgress(jobId, Number(m[1]) / 100);
    };
    proc.stdout?.on("data", onChunk);
    proc.stderr?.on("data", onChunk);

    proc.on("error", (err) => {
      this.markError(jobId, err.message);
    });

    const budgetMs =
      typeof spec.budgetSeconds === "number" && spec.budgetSeconds > 0
        ? Math.floor(spec.budgetSeconds * 1000)
        : 0;
    let budgetTimer: NodeJS.Timeout | null = null;
    if (budgetMs > 0) {
      budgetTimer = setTimeout(() => {
        if (this.activeJobId !== jobId || !this.activeProc) return;
        this.appendLog(jobId, `\n[host] wall-clock budget ${spec.budgetSeconds}s reached; stopping\n`);
        try {
          this.activeProc.kill("SIGTERM");
        } catch {
          /* ignore */
        }
      }, budgetMs);
    }

    proc.on("exit", (code) => {
      if (budgetTimer) clearTimeout(budgetTimer);
      if (this.activeJobId === jobId) {
        this.activeProc = null;
        this.activeJobId = null;
      }
      try {
        fs.unlinkSync(specFile);
      } catch {
        /* ignore */
      }
      // A cancel already marked the job as errored; don't overwrite it.
      const current = this.getJob(jobId);
      if (current && (current.status === "error" || current.status === "done")) {
        return;
      }
      if (code === 0) {
        const adapterDbId = String(spec.adapterDbId ?? "");
        const adapterId = String(spec.adapterId ?? "");
        const outFile = path.join(String(spec.outputDir), `${adapterId}.gguf`);
        if (adapterDbId && getAdapter(this.db, adapterDbId) && fs.existsSync(outFile)) {
          this.db
            .prepare(`UPDATE ai_adapters SET path = ?, updated_at = datetime('now') WHERE id = ?`)
            .run(outFile, adapterDbId);
        }
        this.db
          .prepare(
            `UPDATE ai_training_jobs SET status = 'done', progress = 1, finished_at = datetime('now') WHERE id = ?`
          )
          .run(jobId);
      } else {
        this.markError(jobId, `Trainer exited with code ${code ?? "null"}`);
      }
    });
  }

  private appendLog(jobId: string, text: string): void {
    this.db
      .prepare(`UPDATE ai_training_jobs SET log = substr(log || ?, -20000) WHERE id = ?`)
      .run(text, jobId);
  }

  private setProgress(jobId: string, progress: number): void {
    this.db.prepare(`UPDATE ai_training_jobs SET progress = ? WHERE id = ?`).run(progress, jobId);
  }

  private markError(jobId: string, message: string): void {
    this.db
      .prepare(
        `UPDATE ai_training_jobs SET status = 'error', error = ?, finished_at = datetime('now') WHERE id = ?`
      )
      .run(message, jobId);
  }
}

function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "adapter"
  );
}
