/**
 * Per-user runtime box registry (#781).
 * Cloud default isolation unit once USER_BOX_MODE=registry.
 * In-process prototype; durable Cloud.sqlite / sidekick state is a later slice.
 */
import { randomUUID } from "node:crypto";
import { config } from "../../config.js";
import type {
  UserBoxMode,
  UserBoxMountPolicy,
  UserBoxRecord,
  UserBoxStatus,
} from "./types.js";

const boxesByUserId = new Map<string, UserBoxRecord>();

const FORBIDDEN_HOST_PATHS = [
  "/var/run/docker.sock",
  "//./pipe/docker_engine",
  "docker.sock",
] as const;

export function userBoxMode(): UserBoxMode {
  return config.userBoxMode;
}

export function assertUserBoxRegistryEnabled(): void {
  if (config.userBoxMode !== "registry") {
    throw new Error(
      "Per-user runtime boxes are disabled (USER_BOX_MODE is not registry). Fail closed."
    );
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

function defaultMountPolicy(userId: string, workspaceIds: string[]): UserBoxMountPolicy {
  return {
    userShard: `users/${userId}.sqlite`,
    workspaceShards: workspaceIds.map((id) => `tenants/${id}.sqlite`),
    pluginDataRoots: workspaceIds.map((id) => `plugin-data/${id}`),
    forbiddenHostPaths: [...FORBIDDEN_HOST_PATHS],
  };
}

export function resetUserBoxRegistryForTests(): void {
  boxesByUserId.clear();
}

export function listUserBoxes(): UserBoxRecord[] {
  return [...boxesByUserId.values()].sort((a, b) =>
    a.userId.localeCompare(b.userId)
  );
}

export function getUserBox(userId: string): UserBoxRecord | null {
  const id = String(userId ?? "").trim();
  if (!id) return null;
  return boxesByUserId.get(id) ?? null;
}

export function provisionUserBox(opts: {
  userId: string;
  workspaceIds?: string[];
  agentIds?: string[];
}): UserBoxRecord {
  assertUserBoxRegistryEnabled();
  const userId = String(opts.userId ?? "").trim();
  if (!userId) throw new Error("userId is required to provision a user box");

  const existing = boxesByUserId.get(userId);
  if (existing && existing.status !== "stopped" && existing.status !== "error") {
    return existing;
  }

  const ts = nowIso();
  const record: UserBoxRecord = {
    boxId: `ubox_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
    userId,
    status: "running",
    createdAt: ts,
    updatedAt: ts,
    lastHeartbeatAt: ts,
    mountPolicy: defaultMountPolicy(
      userId,
      (opts.workspaceIds ?? []).map((id) => String(id).trim()).filter(Boolean)
    ),
    agentIds: (opts.agentIds ?? []).map((id) => String(id).trim()).filter(Boolean),
  };
  boxesByUserId.set(userId, record);
  return record;
}

export function heartbeatUserBox(userId: string): UserBoxRecord {
  assertUserBoxRegistryEnabled();
  const box = getUserBox(userId);
  if (!box) {
    throw new Error(`No user box for userId=${userId}`);
  }
  if (box.status === "stopped" || box.status === "reclaiming") {
    throw new Error(`User box ${box.boxId} is ${box.status}`);
  }
  const ts = nowIso();
  const next: UserBoxRecord = {
    ...box,
    status: box.status === "idle" ? "running" : box.status,
    updatedAt: ts,
    lastHeartbeatAt: ts,
  };
  boxesByUserId.set(box.userId, next);
  return next;
}

export function setUserBoxStatus(
  userId: string,
  status: UserBoxStatus,
  error?: string
): UserBoxRecord {
  assertUserBoxRegistryEnabled();
  const box = getUserBox(userId);
  if (!box) throw new Error(`No user box for userId=${userId}`);
  const next: UserBoxRecord = {
    ...box,
    status,
    updatedAt: nowIso(),
    error: error ?? (status === "error" ? box.error : undefined),
  };
  boxesByUserId.set(box.userId, next);
  return next;
}

export function reclaimUserBox(userId: string): UserBoxRecord {
  assertUserBoxRegistryEnabled();
  const box = getUserBox(userId);
  if (!box) throw new Error(`No user box for userId=${userId}`);
  const reclaiming = setUserBoxStatus(userId, "reclaiming");
  const stopped: UserBoxRecord = {
    ...reclaiming,
    status: "stopped",
    updatedAt: nowIso(),
    agentIds: [],
  };
  boxesByUserId.set(userId, stopped);
  return stopped;
}

/** Agents inherit the user box; they do not get their own box. */
export function attachAgentsToUserBox(
  userId: string,
  agentIds: string[]
): UserBoxRecord {
  assertUserBoxRegistryEnabled();
  const box = getUserBox(userId);
  if (!box) throw new Error(`No user box for userId=${userId}`);
  const merged = new Set(box.agentIds);
  for (const id of agentIds) {
    const trimmed = String(id ?? "").trim();
    if (trimmed) merged.add(trimmed);
  }
  const next: UserBoxRecord = {
    ...box,
    agentIds: [...merged].sort(),
    updatedAt: nowIso(),
  };
  boxesByUserId.set(userId, next);
  return next;
}
