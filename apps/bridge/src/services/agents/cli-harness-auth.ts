/**
 * Local-login probe + User Vault env inject for CLI harness agents.
 */
import { spawn } from "node:child_process";
import { accessSync, constants as fsConstants } from "node:fs";
import { delimiter } from "node:path";
import type { AppDatabase } from "../../db.js";
import {
  resolveCursorApiKey,
  probeCursorCliAuth,
  type CursorCliProbeResult,
} from "../cursor-subscription.js";
import { resolvePlatformVaultSecret, resolveSecretByName } from "./agents-db.js";
import {
  getCliHarness,
  type CliHarnessEntry,
  type CliHarnessId,
  type CliHarnessProbeStatus,
} from "./cli-harness-catalog.js";
import { resolveCursorAgentCommand } from "./cursor-backend.js";

const PROBE_TTL_OK_MS = 60_000;
const PROBE_TTL_NEG_MS = 30_000;
const PROBE_TIMEOUT_MS = 15_000;

export type HarnessProbeResult = {
  status: CliHarnessProbeStatus;
  ok: boolean;
  installed: boolean;
  loggedIn: boolean;
  detail: string;
  harnessId: CliHarnessId;
};

type CacheEntry = { at: number; ttlMs: number; result: HarnessProbeResult };

const probeCache = new Map<string, CacheEntry>();
const probeInFlight = new Map<string, Promise<HarnessProbeResult>>();

/** @internal */
export function clearCliHarnessProbeCachesForTests(): void {
  probeCache.clear();
  probeInFlight.clear();
}

function whichOnPath(command: string): string | null {
  if (!command.trim()) return null;
  if (command.includes("/") || command.includes("\\")) {
    try {
      accessSync(command, fsConstants.X_OK);
      return command;
    } catch {
      try {
        accessSync(command, fsConstants.F_OK);
        return command;
      } catch {
        return null;
      }
    }
  }
  const pathEnv = process.env.PATH ?? process.env.Path ?? "";
  const exts =
    process.platform === "win32"
      ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean)
      : [""];
  for (const dir of pathEnv.split(delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const candidate = `${dir}${dir.endsWith("/") || dir.endsWith("\\") ? "" : "/"}${command}${ext}`;
      try {
        accessSync(candidate, fsConstants.F_OK);
        return candidate;
      } catch {
        /* try next */
      }
    }
  }
  return null;
}

/**
 * Prefer an explicit override when it exists on PATH, else primary command,
 * else the first command alias that resolves. Cursor stays on cursor-agent.
 */
export function resolveCliHarnessCommand(
  entry: CliHarnessEntry,
  commandOverride?: string
): string {
  if (entry.id === "cursor") {
    return resolveCursorAgentCommand(commandOverride);
  }
  const override = commandOverride?.trim();
  if (override && whichOnPath(override)) return override;
  if (whichOnPath(entry.command)) return entry.command;
  for (const alias of entry.commandAliases ?? []) {
    if (whichOnPath(alias)) return alias;
  }
  return override || entry.command;
}

function spawnProbe(
  command: string,
  args: string[],
  timeoutMs = PROBE_TIMEOUT_MS
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    const proc = spawn(command, args, {
      shell: process.platform === "win32",
      env: { ...process.env },
      windowsHide: true,
    });
    const timer = setTimeout(() => {
      proc.kill("SIGTERM");
      resolve({ code: null, stdout, stderr: stderr || "probe timed out" });
    }, timeoutMs);
    proc.stdout?.on("data", (c: Buffer) => {
      stdout += c.toString();
    });
    proc.stderr?.on("data", (c: Buffer) => {
      stderr += c.toString();
    });
    proc.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: 127, stdout, stderr: err.message });
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

export function resolveHarnessVaultSecret(
  db: AppDatabase,
  entry: CliHarnessEntry,
  agentId?: string | null
): string | null {
  try {
    if (entry.id === "cursor") {
      return resolveCursorApiKey(db, agentId);
    }
    const byPlatform = resolvePlatformVaultSecret(db, {
      baseId: entry.vaultSecretId,
      name: entry.vaultSecretName,
      agentId,
    });
    if (byPlatform) return byPlatform;
    return resolveSecretByName(db, entry.vaultSecretName, agentId);
  } catch {
    return null;
  }
}

/**
 * Build child-process env: ambient process.env, plus Vault inject into
 * empty harness env keys (never overwrites a key already set in the Bridge process).
 */
export function buildHarnessSpawnEnv(opts: {
  db: AppDatabase;
  entry: CliHarnessEntry;
  agentId?: string | null;
}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  let secret: string | null = null;
  try {
    secret = resolveHarnessVaultSecret(opts.db, opts.entry, opts.agentId);
  } catch {
    secret = null;
  }
  if (!secret) return env;
  for (const key of opts.entry.envKeyNames) {
    if (!env[key]?.trim()) env[key] = secret;
  }
  return env;
}

async function probeHarnessOnce(
  db: AppDatabase,
  entry: CliHarnessEntry,
  agentId?: string | null
): Promise<HarnessProbeResult> {
  if (entry.id === "cursor") {
    const cli: CursorCliProbeResult = await probeCursorCliAuth();
    const vault = resolveCursorApiKey(db, agentId);
    const installed = Boolean(whichOnPath(resolveCursorAgentCommand()) || cli.ok);
    if (cli.ok) {
      return {
        harnessId: entry.id,
        status: "connected",
        ok: true,
        installed: true,
        loggedIn: true,
        detail: cli.detail || "cursor-agent logged in",
      };
    }
    if (vault) {
      return {
        harnessId: entry.id,
        status: "connected",
        ok: true,
        installed,
        loggedIn: true,
        detail: "Vault CURSOR_API_KEY present",
      };
    }
    if (!installed) {
      return {
        harnessId: entry.id,
        status: "not_installed",
        ok: false,
        installed: false,
        loggedIn: false,
        detail: "cursor-agent not found on PATH",
      };
    }
    return {
      harnessId: entry.id,
      status: "needs_vault",
      ok: false,
      installed: true,
      loggedIn: false,
      detail: cli.detail || "Not logged in and no Vault key",
    };
  }

  const binary = resolveCliHarnessCommand(entry);
  const onPath =
    entry.command === "npx"
      ? whichOnPath("npx") || whichOnPath("npm")
      : Boolean(whichOnPath(binary));

  if (!onPath && entry.command !== "npx") {
    const tried = [entry.command, ...(entry.commandAliases ?? [])].join(" / ");
    return {
      harnessId: entry.id,
      status: "not_installed",
      ok: false,
      installed: false,
      loggedIn: false,
      detail: `${tried} not found on PATH`,
    };
  }

  const probeCmd = entry.command === "npx" ? "npx" : binary;
  const result = await spawnProbe(probeCmd, entry.probeArgs);
  const installed =
    result.code === 0 ||
    (result.code !== 127 && !/not found|ENOENT/i.test(result.stderr));

  if (!installed && result.code === 127) {
    return {
      harnessId: entry.id,
      status: "not_installed",
      ok: false,
      installed: false,
      loggedIn: false,
      detail: result.stderr.trim() || `${entry.command} not installed`,
    };
  }

  // Version probes do not prove login; treat Vault or ambient env as auth.
  const vault = resolveHarnessVaultSecret(db, entry, agentId);
  const ambient = entry.envKeyNames.some((k) => Boolean(process.env[k]?.trim()));
  if (vault || ambient) {
    return {
      harnessId: entry.id,
      status: "connected",
      ok: true,
      installed: true,
      loggedIn: true,
      detail: vault ? `Vault ${entry.vaultSecretName} present` : "Local env key present",
    };
  }

  // Binary works but no key: still usable if CLI has its own login store.
  if (result.code === 0) {
    return {
      harnessId: entry.id,
      status: "connected",
      ok: true,
      installed: true,
      loggedIn: true,
      detail: `${entry.command} installed (local login assumed; add Vault key if turns fail)`,
    };
  }

  return {
    harnessId: entry.id,
    status: "needs_vault",
    ok: false,
    installed: true,
    loggedIn: false,
    detail:
      result.stderr.trim().slice(0, 400) ||
      "CLI present but not authenticated; Connect Vault or run CLI login",
  };
}

export async function probeCliHarness(
  db: AppDatabase,
  harnessId: string,
  agentId?: string | null
): Promise<HarnessProbeResult> {
  const entry = getCliHarness(harnessId);
  if (!entry) {
    return {
      harnessId: (harnessId || "opencode") as CliHarnessId,
      status: "unknown",
      ok: false,
      installed: false,
      loggedIn: false,
      detail: `Unknown harness: ${harnessId}`,
    };
  }
  const cacheKey = `${entry.id}:${agentId ?? ""}`;
  const cached = probeCache.get(cacheKey);
  if (cached && Date.now() - cached.at < cached.ttlMs) {
    return cached.result;
  }
  const inflight = probeInFlight.get(cacheKey);
  if (inflight) return inflight;

  const promise = probeHarnessOnce(db, entry, agentId).then((result) => {
    probeCache.set(cacheKey, {
      at: Date.now(),
      ttlMs: result.ok ? PROBE_TTL_OK_MS : PROBE_TTL_NEG_MS,
      result,
    });
    probeInFlight.delete(cacheKey);
    return result;
  });
  probeInFlight.set(cacheKey, promise);
  return promise;
}

export function peekCachedCliHarnessProbe(
  harnessId: string,
  agentId?: string | null
): HarnessProbeResult | null {
  const cached = probeCache.get(`${harnessId}:${agentId ?? ""}`);
  if (!cached) return null;
  if (Date.now() - cached.at >= cached.ttlMs) return null;
  return cached.result;
}
