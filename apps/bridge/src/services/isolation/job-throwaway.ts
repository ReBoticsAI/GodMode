/**
 * Disposable job throwaway client (#780).
 * One throwaway per toolful burst under (or toward) the per-user box.
 * Bridge never mounts docker.sock; supervisor mode talks to the host sidekick.
 */
import { randomUUID } from "node:crypto";
import { config } from "../../config.js";
import { assertBuildSupervisorUrl } from "../coding/ephemeral-build.js";
import {
  assertUserBoxRegistryEnabled,
  getUserBox,
  provisionUserBox,
} from "./user-box-registry.js";
import type {
  JobThrowawayKind,
  JobThrowawayLimits,
  JobThrowawayMode,
  JobThrowawayRecord,
  JobThrowawayRequest,
  JobThrowawayStatus,
} from "./types.js";

/** Allowlisted shell argv heads for throwaway jobs (strong container interim). */
export const ALLOWED_JOB_ARGV_HEADS = [
  "node",
  "npm",
  "npx",
  "true",
  "echo",
] as const;

const DEFAULT_LIMITS: JobThrowawayLimits = {
  memoryMb: 1024,
  cpus: 1,
  pids: 256,
  timeoutMs: 10 * 60 * 1000,
};

const openJobsByUserId = new Map<string, JobThrowawayRecord>();
const jobsById = new Map<string, JobThrowawayRecord>();

export function jobThrowawayMode(): JobThrowawayMode {
  return config.jobThrowawayMode;
}

export function resetJobThrowawaysForTests(): void {
  openJobsByUserId.clear();
  jobsById.clear();
}

export function listOpenJobThrowaways(): JobThrowawayRecord[] {
  return [...openJobsByUserId.values()].sort((a, b) =>
    a.userId.localeCompare(b.userId)
  );
}

export function getJobThrowaway(jobId: string): JobThrowawayRecord | null {
  const id = String(jobId ?? "").trim();
  if (!id) return null;
  return jobsById.get(id) ?? null;
}

export function assertJobThrowawayReady(): void {
  const mode = config.jobThrowawayMode;
  if (mode === "off") {
    throw new Error(
      "Disposable job throwaways are disabled (JOB_THROWAWAY_MODE is off). Fail closed."
    );
  }
  if (mode === "supervisor") {
    if (
      !config.codingBuildSupervisorUrl.trim() ||
      !config.codingBuildSupervisorToken
    ) {
      throw new Error(
        "JOB_THROWAWAY_MODE=supervisor requires CODING_BUILD_SUPERVISOR_URL and CODING_BUILD_SUPERVISOR_TOKEN (fail closed)."
      );
    }
    assertBuildSupervisorUrl(config.codingBuildSupervisorUrl);
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

function mergeLimits(partial?: Partial<JobThrowawayLimits>): JobThrowawayLimits {
  const timeoutMs = Math.min(
    Math.max(Number(partial?.timeoutMs ?? DEFAULT_LIMITS.timeoutMs), 1_000),
    30 * 60 * 1000
  );
  return {
    memoryMb: Math.min(
      Math.max(Number(partial?.memoryMb ?? DEFAULT_LIMITS.memoryMb), 64),
      8192
    ),
    cpus: Math.min(Math.max(Number(partial?.cpus ?? DEFAULT_LIMITS.cpus), 0.1), 4),
    pids: Math.min(Math.max(Number(partial?.pids ?? DEFAULT_LIMITS.pids), 16), 4096),
    timeoutMs,
  };
}

export function normalizeJobKind(kind: string): JobThrowawayKind {
  const raw = String(kind ?? "").trim().toLowerCase();
  if (raw === "shell" || raw === "noop") return raw;
  throw new Error(`Unsupported job kind: ${kind}. Allowed: noop, shell`);
}

export function normalizeJobArgv(
  kind: JobThrowawayKind,
  argv: string[] | undefined
): string[] {
  if (kind === "noop") return ["true"];
  const parts = (argv ?? []).map((p) => String(p).trim()).filter(Boolean);
  if (!parts.length) {
    throw new Error("shell jobs require a non-empty argv allowlist entry");
  }
  const head = parts[0]!;
  if (!(ALLOWED_JOB_ARGV_HEADS as readonly string[]).includes(head)) {
    throw new Error(
      `Job argv head not allowed: ${head}. Allowed: ${ALLOWED_JOB_ARGV_HEADS.join(", ")}`
    );
  }
  for (const part of parts) {
    if (/[;&|`$<>]/.test(part) || part.includes("\0")) {
      throw new Error(`Job argv contains forbidden shell metacharacters: ${part}`);
    }
  }
  return parts;
}

function isOpenStatus(status: JobThrowawayStatus): boolean {
  return status === "starting" || status === "running";
}

function storeJob(record: JobThrowawayRecord): JobThrowawayRecord {
  jobsById.set(record.jobId, record);
  if (isOpenStatus(record.status)) {
    openJobsByUserId.set(record.userId, record);
  } else {
    const open = openJobsByUserId.get(record.userId);
    if (open?.jobId === record.jobId) openJobsByUserId.delete(record.userId);
  }
  return record;
}

function resolveBoxId(userId: string): string | null {
  if (config.userBoxMode !== "registry") return null;
  assertUserBoxRegistryEnabled();
  const existing = getUserBox(userId);
  if (existing && existing.status !== "stopped" && existing.status !== "error") {
    return existing.boxId;
  }
  return provisionUserBox({ userId }).boxId;
}

function currentOr(record: JobThrowawayRecord): JobThrowawayRecord {
  return jobsById.get(record.jobId) ?? record;
}

async function runStubJob(
  record: JobThrowawayRecord
): Promise<JobThrowawayRecord> {
  const started = Date.now();
  const running: JobThrowawayRecord = {
    ...record,
    status: "running",
    updatedAt: nowIso(),
  };
  storeJob(running);
  const succeeded: JobThrowawayRecord = {
    ...running,
    status: "succeeded",
    exitCode: 0,
    stdout: `stub job ${running.jobId} ok`,
    stderr: "",
    durationMs: Date.now() - started,
    updatedAt: nowIso(),
  };
  return storeJob(succeeded);
}

async function runSupervisorJob(
  record: JobThrowawayRecord,
  req: JobThrowawayRequest,
  fetchImpl: typeof fetch
): Promise<JobThrowawayRecord> {
  const base = assertBuildSupervisorUrl(config.codingBuildSupervisorUrl);
  const url = new URL("v1/job", `${base.href.replace(/\/?$/, "/")}`);
  const running: JobThrowawayRecord = {
    ...record,
    status: "running",
    updatedAt: nowIso(),
  };
  storeJob(running);

  const res = await fetchImpl(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.codingBuildSupervisorToken}`,
    },
    body: JSON.stringify({
      userId: record.userId,
      tenantId: record.tenantId,
      kind: record.kind,
      argv: record.argv,
      artifactInRel: req.artifactInRel ?? "artifacts/in",
      artifactOutRel: req.artifactOutRel ?? "artifacts/out",
      network: req.network ?? "none",
      limits: record.limits,
    }),
  });
  // Respect kill during in-flight supervisor call.
  const latest = currentOr(running);
  if (latest.status === "killed") return latest;

  const text = await res.text();
  let body: Record<string, unknown> = {};
  try {
    body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    throw new Error(`Job supervisor returned non-JSON (HTTP ${res.status})`);
  }
  if (!res.ok) {
    const failed: JobThrowawayRecord = {
      ...running,
      status: "failed",
      error: String(
        body.error ?? `Job supervisor rejected request (HTTP ${res.status})`
      ),
      updatedAt: nowIso(),
    };
    return storeJob(failed);
  }

  const timedOut = Boolean(body.timedOut);
  const exitCode = Number(body.exitCode ?? 1);
  const status: JobThrowawayStatus = timedOut
    ? "timed_out"
    : exitCode === 0
      ? "succeeded"
      : "failed";
  const done: JobThrowawayRecord = {
    ...running,
    status,
    exitCode,
    stdout: String(body.stdout ?? ""),
    stderr: String(body.stderr ?? ""),
    durationMs: Number(body.durationMs ?? 0),
    updatedAt: nowIso(),
  };
  return storeJob(done);
}

/**
 * Start one disposable throwaway for a user burst.
 * Fails closed when mode is off, supervisor is misconfigured, or the user already has an open job.
 */
export async function startJobThrowaway(
  req: JobThrowawayRequest,
  opts?: { fetchImpl?: typeof fetch }
): Promise<JobThrowawayRecord> {
  assertJobThrowawayReady();
  const userId = String(req.userId ?? "").trim();
  if (!userId) throw new Error("userId is required for a job throwaway");

  const existing = openJobsByUserId.get(userId);
  if (existing && isOpenStatus(existing.status)) {
    throw new Error(
      `User ${userId} already has an open throwaway job ${existing.jobId} (one per burst)`
    );
  }

  const kind = normalizeJobKind(req.kind);
  const argv = normalizeJobArgv(kind, req.argv);
  const limits = mergeLimits(req.limits);
  const boxId = resolveBoxId(userId);
  const ts = nowIso();
  const backend = config.jobThrowawayMode === "supervisor" ? "supervisor" : "stub";
  const record: JobThrowawayRecord = {
    jobId: `job_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
    userId,
    tenantId: req.tenantId ? String(req.tenantId).trim() || null : null,
    boxId,
    kind,
    status: "starting",
    createdAt: ts,
    updatedAt: ts,
    limits,
    argv,
    backend,
  };
  storeJob(record);

  try {
    if (backend === "stub") {
      return await runStubJob(record);
    }
    return await runSupervisorJob(record, req, opts?.fetchImpl ?? fetch);
  } catch (err) {
    const failed: JobThrowawayRecord = {
      ...record,
      status: "failed",
      error: err instanceof Error ? err.message : String(err),
      updatedAt: nowIso(),
    };
    return storeJob(failed);
  }
}

export function killJobThrowaway(jobId: string): JobThrowawayRecord {
  assertJobThrowawayReady();
  const job = getJobThrowaway(jobId);
  if (!job) throw new Error(`Unknown job throwaway: ${jobId}`);
  if (!isOpenStatus(job.status)) return job;
  const killed: JobThrowawayRecord = {
    ...job,
    status: "killed",
    updatedAt: nowIso(),
    exitCode: 137,
  };
  return storeJob(killed);
}
