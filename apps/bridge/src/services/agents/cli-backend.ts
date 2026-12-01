import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { AgentBackend, AgentRunRequest } from "./backend.js";
import type { AgentCliConfig } from "./types.js";
import { config } from "../../config.js";
import { buildContractorContextBundle } from "../contractor-context.js";
import {
  getCliHarness,
  getCliHarnessByAgentId,
  interpolateHarnessArgs,
  type CliHarnessEntry,
} from "./cli-harness-catalog.js";
import {
  buildHarnessSpawnEnv,
  probeCliHarness,
} from "./cli-harness-auth.js";
import {
  extractSessionIdFromCliOutput,
  extractTextFromCliJsonOutput,
  getCliHarnessSessionId,
  setCliHarnessSessionId,
} from "./cli-session-store.js";

/** Windows CreateProcess / cmd.exe practical argv ceiling. */
const WIN_ARGV_SOFT_LIMIT = 6_000;

function interpolate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => vars[k] ?? "");
}

/**
 * Node joins argv without escaping when shell=true on Windows. Quote each
 * argument so multi-word prompts and shell metacharacters stay in one arg.
 */
export function quoteWindowsArg(arg: string): string {
  if (!/[ \t"&|<>^()]/.test(arg)) return arg;
  let out = '"';
  let backslashes = 0;
  for (const ch of arg) {
    if (ch === "\\") {
      backslashes += 1;
      continue;
    }
    if (ch === '"') {
      out += "\\".repeat(backslashes * 2 + 1) + '"';
      backslashes = 0;
      continue;
    }
    out += "\\".repeat(backslashes) + ch;
    backslashes = 0;
  }
  out += "\\".repeat(backslashes * 2) + '"';
  return out;
}

function resolveHarness(
  agentId: string,
  cfg: AgentCliConfig
): CliHarnessEntry | null {
  return (
    getCliHarness(cfg.cliHarnessId) ?? getCliHarnessByAgentId(agentId) ?? null
  );
}

function buildArgs(opts: {
  harness: CliHarnessEntry | null;
  cfg: AgentCliConfig;
  prompt: string;
  sessionId: string | null;
  model: string;
  promptFile: string | null;
}): string[] {
  const { harness, cfg, prompt, sessionId, model, promptFile } = opts;
  const vars = { prompt, input: prompt, model, session: sessionId ?? "" };

  let args: string[];
  if (cfg.args?.length) {
    args = cfg.args.map((a) => interpolate(a, vars));
  } else if (harness) {
    const template =
      sessionId && harness.resumeArgsTemplate?.length
        ? harness.resumeArgsTemplate
        : harness.argsTemplate;
    args = interpolateHarnessArgs(template, vars);
  } else {
    // Legacy defaults
    const command = cfg.command ?? "claude";
    if (command.includes("opencode")) {
      args = sessionId
        ? [
            "run",
            "--format",
            "json",
            "-s",
            sessionId,
            "-m",
            model,
            "--auto",
            prompt,
          ]
        : ["run", "--format", "json", "-m", model, "--auto", prompt];
    } else {
      args = ["-p", prompt, "--output-format", "text"];
    }
  }

  // OpenCode: attach oversized contractor context via --file so Windows
  // spawn does not hit ENAMETOOLONG on the prompt argv.
  if (promptFile) {
    const isOpenCode =
      harness?.id === "opencode" ||
      (cfg.command ?? "").toLowerCase().includes("opencode");
    if (isOpenCode) {
      const autoIdx = args.indexOf("--auto");
      if (autoIdx >= 0) args.splice(autoIdx, 0, "-f", promptFile);
      else args.push("-f", promptFile);
    }
  }
  return args;
}

/**
 * Keep argv short on Windows: write the full contractor prompt to a temp
 * file and pass only the user task (or a short stub) on the command line.
 */
function materializePromptForSpawn(
  fullPrompt: string,
  userMsg: string
): { argvPrompt: string; promptFile: string | null; cleanup: () => void } {
  const bytes = Buffer.byteLength(fullPrompt, "utf8");
  const needsFile =
    process.platform === "win32" && bytes > WIN_ARGV_SOFT_LIMIT;
  if (!needsFile) {
    return {
      argvPrompt: fullPrompt,
      promptFile: null,
      cleanup: () => undefined,
    };
  }
  const promptFile = path.join(
    os.tmpdir(),
    `godmode-cli-prompt-${randomUUID()}.md`
  );
  fs.writeFileSync(promptFile, fullPrompt, "utf8");
  const short =
    userMsg.trim().slice(0, 800) ||
    "Follow the attached GodMode contractor instructions.";
  return {
    argvPrompt: short,
    promptFile,
    cleanup: () => {
      try {
        fs.unlinkSync(promptFile);
      } catch {
        /* ignore */
      }
    },
  };
}

export class CliBackend implements AgentBackend {
  async run(req: AgentRunRequest): Promise<string> {
    const cfg = (req.agent.config ?? {}) as AgentCliConfig;
    const harness = resolveHarness(req.agent.id, cfg);
    const userMsg =
      req.messages.filter((m) => m.role === "user").pop()?.content ??
      req.messages.filter((m) => m.role === "system").pop()?.content ??
      "";
    if (!userMsg.trim()) throw new Error("CLI agent requires a user prompt");

    const chatId = req.toolCtx.chatId ?? null;
    const db = req.toolCtx.db;
    let sessionId = getCliHarnessSessionId(db, req.agent.id, chatId);

    const probe = harness
      ? await probeCliHarness(db, harness.id, req.agent.id)
      : null;
    if (probe && probe.status === "not_installed") {
      throw new Error(
        `CLI not installed: ${harness?.command ?? cfg.command}. ${probe.detail}`
      );
    }
    if (probe && probe.status === "needs_vault" && !probe.loggedIn) {
      throw new Error(
        `Not logged in and no Vault key for ${harness?.label ?? "CLI"}. ${probe.detail}`
      );
    }

    const model =
      (typeof cfg.model === "string" && cfg.model.trim()) ||
      harness?.defaultModel ||
      "big-pickle";

    // Catalog harness Agents (OpenCode, Codex, …) own their own system
    // prompt and tools. Do not dump the GodMode contractor skills bundle onto
    // every chat turn (Windows ENAMETOOLONG + multi-minute stalls). Legacy
    // hand-configured CLI agents still get the contractor bundle.
    const fullPrompt = harness
      ? userMsg.trim()
      : buildContractorContextBundle(db, userMsg.trim());
    const { argvPrompt, promptFile, cleanup } = materializePromptForSpawn(
      fullPrompt,
      userMsg.trim()
    );

    const command =
      cfg.command?.trim() ||
      harness?.command ||
      (req.agent.name.toLowerCase().includes("opencode") ? "opencode" : "claude");

    try {
      const runOnce = async (resumeSession: string | null): Promise<{
        stdout: string;
        stderr: string;
        code: number | null;
      }> => {
        const args = buildArgs({
          harness,
          cfg,
          prompt: argvPrompt,
          sessionId: resumeSession,
          model,
          promptFile,
        });
        const cwd =
          req.toolCtx.benchWorkspaceRoot ??
          cfg.cwd ??
          config.repoRoot ??
          process.cwd();
        const timeoutMs = cfg.timeoutMs ?? 300_000;
        const env = harness
          ? buildHarnessSpawnEnv({
              db,
              entry: harness,
              agentId: req.agent.id,
            })
          : { ...process.env };

        return new Promise((resolve, reject) => {
          let stdout = "";
          let stderr = "";
          const spawnArgs =
            process.platform === "win32" ? args.map(quoteWindowsArg) : args;
          const proc = spawn(command, spawnArgs, {
            cwd,
            shell: process.platform === "win32",
            windowsHide: true,
            env,
            // An open stdin pipe makes some CLIs wait for interactive input
            // instead of running the one-shot prompt.
            stdio: ["ignore", "pipe", "pipe"],
          });
          const timer = setTimeout(() => {
            proc.kill("SIGTERM");
            reject(new Error(`CLI agent timed out after ${timeoutMs}ms`));
          }, timeoutMs);

          proc.stdout?.on("data", (chunk: Buffer) => {
            const text = chunk.toString();
            stdout += text;
            req.onToken?.(text);
          });
          proc.stderr?.on("data", (chunk: Buffer) => {
            stderr += chunk.toString();
          });
          proc.on("error", (err) => {
            clearTimeout(timer);
            reject(err);
          });
          proc.on("close", (code) => {
            clearTimeout(timer);
            resolve({ stdout, stderr, code });
          });
        });
      };

      let result = await runOnce(sessionId);
      const sessionExpired =
        sessionId &&
        /session.*(not found|expired|invalid)|unknown session|conversation.*(not found|expired|invalid)|unknown conversation/i.test(
          `${result.stderr}\n${result.stdout}`
        );

      if (sessionExpired) {
        sessionId = null;
        result = await runOnce(null);
      }

      if (result.code !== 0 && !result.stdout.trim()) {
        throw new Error(
          result.stderr.trim() || `CLI exited with code ${result.code}`
        );
      }

      const newSession =
        extractSessionIdFromCliOutput(result.stdout) ||
        extractSessionIdFromCliOutput(result.stderr);
      if (newSession) {
        setCliHarnessSessionId(db, req.agent.id, chatId, newSession);
      }

      const jsonText = extractTextFromCliJsonOutput(result.stdout);
      return (jsonText || result.stdout.trim() || result.stderr.trim()).slice(0);
    } finally {
      cleanup();
    }
  }
}
