/**
 * Cloud compute isolation types for #780 / #781 under #777.
 * Product contract only. Backends (stub, Docker supervisor, later microVM) plug in behind flags.
 */

export type UserBoxMode = "off" | "registry";
export type JobThrowawayMode = "off" | "stub" | "supervisor";

export type UserBoxStatus =
  | "provisioning"
  | "running"
  | "idle"
  | "reclaiming"
  | "stopped"
  | "error";

export type JobThrowawayStatus =
  | "starting"
  | "running"
  | "succeeded"
  | "failed"
  | "killed"
  | "timed_out";

/** Mount policy metadata for a user box (actual mounts land with Phase 4 ops). */
export type UserBoxMountPolicy = {
  /** User plane sqlite path fragment: users/<userId>.sqlite */
  userShard: string;
  /** Workspace tenants granted to this user (tenants/<id>.sqlite). */
  workspaceShards: string[];
  /** Plugin data roots granted to this user. */
  pluginDataRoots: string[];
  /** Host sidekicks and docker.sock must never appear here. */
  forbiddenHostPaths: string[];
};

export type UserBoxRecord = {
  boxId: string;
  userId: string;
  status: UserBoxStatus;
  createdAt: string;
  updatedAt: string;
  lastHeartbeatAt: string;
  mountPolicy: UserBoxMountPolicy;
  /** Agents inherit the user box; ids are informational only. */
  agentIds: string[];
  error?: string;
};

export type JobThrowawayKind = "shell" | "noop";

export type JobThrowawayLimits = {
  memoryMb: number;
  cpus: number;
  pids: number;
  timeoutMs: number;
};

export type JobThrowawayRequest = {
  userId: string;
  /** Optional workspace for mount/artifact scoping. */
  tenantId?: string | null;
  kind: JobThrowawayKind;
  /** Allowlisted argv for kind=shell. Ignored for noop. */
  argv?: string[];
  /** Relative artifact input dir under the tenant/user handoff root. */
  artifactInRel?: string;
  /** Relative artifact output dir under the tenant/user handoff root. */
  artifactOutRel?: string;
  network?: "none" | "allowlist";
  limits?: Partial<JobThrowawayLimits>;
};

export type JobThrowawayRecord = {
  jobId: string;
  userId: string;
  tenantId: string | null;
  boxId: string | null;
  kind: JobThrowawayKind;
  status: JobThrowawayStatus;
  createdAt: string;
  updatedAt: string;
  limits: JobThrowawayLimits;
  argv: string[];
  exitCode?: number;
  stdout?: string;
  stderr?: string;
  durationMs?: number;
  backend: "stub" | "supervisor";
  error?: string;
};

export type IsolationStatusSnapshot = {
  userBoxMode: UserBoxMode;
  jobThrowawayMode: JobThrowawayMode;
  boxCount: number;
  openJobCount: number;
  boxes: UserBoxRecord[];
  openJobs: JobThrowawayRecord[];
  notes: string[];
};
