/**
 * Agent-owned Linux desktop sandbox (Docker) with noVNC handoff.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomBytes } from "node:crypto";
import { computerStageAllowed } from "./computer-access.js";

const execFileAsync = promisify(execFile);

export type ComputerSessionMode = "agent" | "paused" | "human";

export type ComputerSession = {
  id: string;
  agentId: string;
  tenantId: string;
  title: string;
  mode: ComputerSessionMode;
  containerId: string | null;
  hostPort: number | null;
  novncUrl: string | null;
  screenshotDataUrl: string | null;
  createdAt: string;
  updatedAt: string;
};

export class ComputerSessionError extends Error {
  constructor(
    message: string,
    public status = 400
  ) {
    super(message);
    this.name = "ComputerSessionError";
  }
}

const sessions = new Map<string, ComputerSession>();

const DEFAULT_IMAGE =
  process.env.GODMODE_COMPUTER_IMAGE?.trim() ||
  "dorowu/ubuntu-desktop-lxde-vnc";

let dockerOkCache: { ok: boolean; at: number; detail: string } | null = null;

export async function probeDocker(): Promise<{ ok: boolean; detail: string }> {
  const now = Date.now();
  if (dockerOkCache && now - dockerOkCache.at < 15_000) {
    return { ok: dockerOkCache.ok, detail: dockerOkCache.detail };
  }
  try {
    await execFileAsync("docker", ["info"], {
      timeout: 8_000,
      windowsHide: true,
    });
    dockerOkCache = { ok: true, at: now, detail: "Docker is available" };
  } catch (err) {
    const detail =
      err instanceof Error
        ? err.message.slice(0, 200)
        : "Docker is not available";
    dockerOkCache = {
      ok: false,
      at: now,
      detail:
        "Docker Desktop (or a Linux Docker host) is required for Computer Use. " +
        detail,
    };
  }
  return { ok: dockerOkCache.ok, detail: dockerOkCache.detail };
}

export function listComputerSessions(filter?: {
  tenantId?: string;
  agentId?: string;
}): ComputerSession[] {
  return [...sessions.values()].filter((s) => {
    if (filter?.tenantId && s.tenantId !== filter.tenantId) return false;
    if (filter?.agentId && s.agentId !== filter.agentId) return false;
    return true;
  });
}

export function getComputerSession(id: string): ComputerSession | null {
  return sessions.get(id) ?? null;
}

function assertAgentMode(session: ComputerSession): void {
  if (session.mode === "human") {
    throw new ComputerSessionError(
      "Session is in human take-over. Resume before agent actions.",
      409
    );
  }
  if (session.mode === "paused") {
    throw new ComputerSessionError("Session is paused. Resume to continue.", 409);
  }
}

async function dockerRunDesktop(): Promise<{
  containerId: string;
  hostPort: number;
  novncUrl: string;
}> {
  const name = `godmode-computer-${randomBytes(4).toString("hex")}`;
  const { stdout } = await execFileAsync(
    "docker",
    [
      "run",
      "-d",
      "--rm",
      "--name",
      name,
      "-P",
      "-e",
      "HTTP_PASSWORD=",
      "-e",
      "VNC_PASSWORD=",
      DEFAULT_IMAGE,
    ],
    { timeout: 120_000, windowsHide: true }
  );
  const containerId = stdout.trim();
  if (!containerId) {
    throw new ComputerSessionError("Docker run returned no container id", 500);
  }
  // Wait for port publish
  let hostPort: number | null = null;
  for (let i = 0; i < 20; i++) {
    try {
      const { stdout: ports } = await execFileAsync(
        "docker",
        ["port", containerId, "80"],
        { timeout: 5_000, windowsHide: true }
      );
      const m = ports.match(/:(\d+)\s*$/m);
      if (m) {
        hostPort = Number(m[1]);
        break;
      }
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!hostPort) {
    try {
      await execFileAsync("docker", ["rm", "-f", containerId], {
        timeout: 10_000,
        windowsHide: true,
      });
    } catch {
      /* ignore */
    }
    throw new ComputerSessionError(
      "Could not map noVNC host port from the desktop container",
      500
    );
  }
  const host =
    process.env.GODMODE_COMPUTER_NOVNC_HOST?.trim() || "127.0.0.1";
  return {
    containerId,
    hostPort,
    novncUrl: `http://${host}:${hostPort}/`,
  };
}

export async function createComputerSession(opts: {
  agentId: string;
  tenantId: string;
  title?: string;
}): Promise<ComputerSession> {
  if (!computerStageAllowed()) {
    throw new ComputerSessionError("Computer Use is not allowed here", 403);
  }
  const docker = await probeDocker();
  if (!docker.ok) {
    throw new ComputerSessionError(docker.detail, 503);
  }
  const launched = await dockerRunDesktop();
  const now = new Date().toISOString();
  const session: ComputerSession = {
    id: `comp_${randomBytes(8).toString("hex")}`,
    agentId: opts.agentId,
    tenantId: opts.tenantId,
    title: opts.title?.trim() || "Agent desktop",
    mode: "agent",
    containerId: launched.containerId,
    hostPort: launched.hostPort,
    novncUrl: launched.novncUrl,
    screenshotDataUrl: null,
    createdAt: now,
    updatedAt: now,
  };
  sessions.set(session.id, session);
  return session;
}

export async function closeComputerSession(id: string): Promise<void> {
  const session = sessions.get(id);
  if (!session) return;
  if (session.containerId) {
    try {
      await execFileAsync("docker", ["rm", "-f", session.containerId], {
        timeout: 30_000,
        windowsHide: true,
      });
    } catch {
      /* already gone */
    }
  }
  sessions.delete(id);
}

export function setComputerSessionMode(
  id: string,
  mode: ComputerSessionMode
): ComputerSession {
  const session = sessions.get(id);
  if (!session) throw new ComputerSessionError("Session not found", 404);
  session.mode = mode;
  session.updatedAt = new Date().toISOString();
  return session;
}

async function dockerExec(
  containerId: string,
  args: string[]
): Promise<{ stdout: string; stderr: string }> {
  return execFileAsync("docker", ["exec", containerId, ...args], {
    timeout: 30_000,
    windowsHide: true,
    maxBuffer: 8 * 1024 * 1024,
  });
}

export async function computerScreenshot(
  id: string
): Promise<{ dataUrl: string }> {
  const session = sessions.get(id);
  if (!session?.containerId) {
    throw new ComputerSessionError("Session not found", 404);
  }
  assertAgentMode(session);
  // Prefer import (ImageMagick); fall back to a tiny placeholder on failure.
  try {
    const { stdout } = await dockerExec(session.containerId, [
      "bash",
      "-lc",
      "import -window root /tmp/gm-screen.png && base64 -w0 /tmp/gm-screen.png",
    ]);
    const dataUrl = `data:image/png;base64,${stdout.trim()}`;
    session.screenshotDataUrl = dataUrl;
    session.updatedAt = new Date().toISOString();
    return { dataUrl };
  } catch {
    throw new ComputerSessionError(
      "Screenshot failed inside the desktop container",
      500
    );
  }
}

export async function computerClick(
  id: string,
  x: number,
  y: number,
  button: "left" | "right" | "middle" = "left"
): Promise<void> {
  const session = sessions.get(id);
  if (!session?.containerId) {
    throw new ComputerSessionError("Session not found", 404);
  }
  assertAgentMode(session);
  const btn = button === "right" ? 3 : button === "middle" ? 2 : 1;
  await dockerExec(session.containerId, [
    "bash",
    "-lc",
    `xdotool mousemove ${Math.round(x)} ${Math.round(y)} click ${btn}`,
  ]);
  session.updatedAt = new Date().toISOString();
}

export async function computerType(id: string, text: string): Promise<void> {
  const session = sessions.get(id);
  if (!session?.containerId) {
    throw new ComputerSessionError("Session not found", 404);
  }
  assertAgentMode(session);
  const escaped = text.replace(/'/g, `'\\''`);
  await dockerExec(session.containerId, [
    "bash",
    "-lc",
    `xdotool type --delay 12 -- '${escaped}'`,
  ]);
  session.updatedAt = new Date().toISOString();
}

export async function computerKey(id: string, key: string): Promise<void> {
  const session = sessions.get(id);
  if (!session?.containerId) {
    throw new ComputerSessionError("Session not found", 404);
  }
  assertAgentMode(session);
  const safe = key.replace(/[^A-Za-z0-9+_]/g, "");
  if (!safe) throw new ComputerSessionError("Invalid key", 400);
  await dockerExec(session.containerId, [
    "bash",
    "-lc",
    `xdotool key ${safe}`,
  ]);
  session.updatedAt = new Date().toISOString();
}

export async function computerScroll(
  id: string,
  direction: "up" | "down",
  amount = 3
): Promise<void> {
  const session = sessions.get(id);
  if (!session?.containerId) {
    throw new ComputerSessionError("Session not found", 404);
  }
  assertAgentMode(session);
  const btn = direction === "up" ? 4 : 5;
  const n = Math.min(20, Math.max(1, Math.round(amount)));
  await dockerExec(session.containerId, [
    "bash",
    "-lc",
    `for i in $(seq 1 ${n}); do xdotool click ${btn}; done`,
  ]);
  session.updatedAt = new Date().toISOString();
}

/** @internal test helper */
export function clearComputerSessionsForTests(): void {
  sessions.clear();
}
