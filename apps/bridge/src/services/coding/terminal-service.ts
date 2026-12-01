import path from "node:path";
import { spawn } from "node:child_process";
import { resolveCodingRoot, resolveRepoPath } from "./fs-tools.js";
import {
  assertSandboxReadyForTerminal,
  buildBubblewrapArgs,
  codingTerminalEgressHosts,
  codingTerminalNetPolicy,
  requiresTerminalSandbox,
  scrubTerminalEnv,
} from "./terminal-sandbox.js";
import { startTerminalEgressProxy } from "./terminal-egress-proxy.js";
import { acquireTerminalSlot } from "./coding-quota.js";
import { assertBenchTerminalCommandAllowed } from "../inference-router/bench-workspace.js";

const DEFAULT_TIMEOUT_MS = 120_000;
const MAX_OUTPUT_BYTES = 512 * 1024;

export interface RunTerminalOpts {
  command: string;
  cwd?: string;
  timeoutMs?: number;
  abortSignal?: AbortSignal;
  tenantId?: string | null;
  root?: string;
  /** Stream stdout/stderr chunks live (SSE terminal_output). */
  onOutput?: (chunk: { stream: "stdout" | "stderr"; text: string }) => void;
}

export interface RunTerminalResult {
  command: string;
  cwd: string;
  exitCode: number | null;
  signal: string | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  sandboxed?: boolean;
  netMode?: string;
}

function budget(text: string): string {
  const buf = Buffer.from(text, "utf8");
  if (buf.length <= MAX_OUTPUT_BYTES) return text;
  return buf.subarray(0, MAX_OUTPUT_BYTES).toString("utf8") + "\n…[truncated]";
}

export async function runTerminal(
  opts: RunTerminalOpts
): Promise<RunTerminalResult> {
  const command = String(opts.command ?? "").trim();
  if (!command) throw new Error("command required");
  const rootOpts = { tenantId: opts.tenantId, root: opts.root };
  const cwdRel = opts.cwd?.trim() || ".";
  const cwd = resolveRepoPath(cwdRel, rootOpts);
  assertBenchTerminalCommandAllowed(cwd, command);
  const codingRoot = resolveCodingRoot(rootOpts);
  const timeoutMs = Math.min(
    Math.max(Number(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS), 1000),
    600_000
  );

  const sandboxed = requiresTerminalSandbox();
  if (sandboxed) {
    assertSandboxReadyForTerminal();
  }

  const netMode = codingTerminalNetPolicy();
  let proxy: Awaited<ReturnType<typeof startTerminalEgressProxy>> | null = null;
  if (sandboxed && netMode === "allowlist") {
    proxy = await startTerminalEgressProxy({
      codingRoot,
      allowlist: codingTerminalEgressHosts(),
    });
  }

  const releaseSlot = acquireTerminalSlot(opts.tenantId);

  try {
    return await new Promise<RunTerminalResult>((resolve, reject) => {
      let proc;
      if (sandboxed) {
        const bwrapArgs = buildBubblewrapArgs({
          codingRoot,
          cwd,
          command,
          net: netMode,
          proxyUrl: proxy?.jailProxyUrl,
          jailSocketPath: proxy?.jailSocketPath,
          hostEgressDir: proxy?.hostEgressDir,
        });
        proc = spawn("bwrap", bwrapArgs, {
          cwd: codingRoot,
          shell: false,
          windowsHide: true,
          env: scrubTerminalEnv(),
          stdio: ["ignore", "pipe", "pipe"],
        });
      } else {
        const shell = process.platform === "win32";
        proc = spawn(command, [], {
          cwd,
          shell,
          windowsHide: true,
          env: scrubTerminalEnv(),
          stdio: ["ignore", "pipe", "pipe"],
        });
      }

      let stdout = "";
      let stderr = "";
      let timedOut = false;
      let settled = false;

      const finishError = (err: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        opts.abortSignal?.removeEventListener("abort", onAbort);
        reject(err);
      };

      for (const stream of [proc.stdin, proc.stdout, proc.stderr]) {
        stream?.on("error", finishError);
      }

      const onAbort = () => {
        timedOut = true;
        try {
          proc.kill("SIGTERM");
        } catch {
          /* ignore */
        }
      };
      opts.abortSignal?.addEventListener("abort", onAbort);

      const timer = setTimeout(() => {
        timedOut = true;
        try {
          proc.kill("SIGTERM");
        } catch {
          /* ignore */
        }
      }, timeoutMs);

      proc.stdout?.on("data", (chunk) => {
        const text = String(chunk);
        stdout += text;
        opts.onOutput?.({ stream: "stdout", text });
      });
      proc.stderr?.on("data", (chunk) => {
        const text = String(chunk);
        stderr += text;
        opts.onOutput?.({ stream: "stderr", text });
      });

      proc.on("error", finishError);

      proc.on("close", (code, signal) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        opts.abortSignal?.removeEventListener("abort", onAbort);
        resolve({
          command,
          cwd: path.relative(codingRoot, cwd).replace(/\\/g, "/") || ".",
          exitCode: code,
          signal: signal ?? null,
          stdout: budget(stdout),
          stderr: budget(stderr),
          timedOut,
          sandboxed,
          netMode: sandboxed ? netMode : undefined,
        });
      });
    });
  } finally {
    releaseSlot();
    if (proxy) {
      try {
        await proxy.close();
      } catch {
        /* ignore */
      }
    }
  }
}
