import { spawn } from "node:child_process";
import readline from "node:readline";
import type { AgentBackend, AgentRunRequest } from "./backend.js";
import type { AgentAcpConfig } from "./types.js";
import { config } from "../../config.js";
import { buildContractorContextBundle } from "../contractor-context.js";
import {
  getCliHarness,
  getCliHarnessByAgentId,
} from "./cli-harness-catalog.js";
import {
  buildHarnessSpawnEnv,
  probeCliHarness,
} from "./cli-harness-auth.js";
import {
  getCliHarnessSessionId,
  setCliHarnessSessionId,
} from "./cli-session-store.js";

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id: number;
  method: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id?: number;
  result?: unknown;
  error?: { message?: string };
  method?: string;
  params?: Record<string, unknown>;
}

export class AcpBackend implements AgentBackend {
  async run(req: AgentRunRequest): Promise<string> {
    const cfg = (req.agent.config ?? {}) as AgentAcpConfig;
    const harness =
      getCliHarness(cfg.cliHarnessId) ??
      getCliHarnessByAgentId(req.agent.id) ??
      getCliHarness("claude_code");

    const userMsg =
      req.messages.filter((m) => m.role === "user").pop()?.content?.trim() ?? "";
    if (!userMsg) throw new Error("ACP agent requires a user prompt");

    const chatId = req.toolCtx.chatId ?? null;
    const db = req.toolCtx.db;
    const storedSession = getCliHarnessSessionId(db, req.agent.id, chatId);

    if (harness) {
      const probe = await probeCliHarness(db, harness.id, req.agent.id);
      if (probe.status === "not_installed") {
        throw new Error(`CLI not installed: ${harness.command}. ${probe.detail}`);
      }
      if (probe.status === "needs_vault") {
        throw new Error(
          `Not logged in and no Vault key for ${harness.label}. ${probe.detail}`
        );
      }
    }

    const prompt = buildContractorContextBundle(db, userMsg);
    const command = cfg.command ?? harness?.command ?? "npx";
    const args = cfg.args?.length
      ? cfg.args
      : harness?.argsTemplate?.length
        ? harness.argsTemplate
        : ["-y", "@anthropic-ai/claude-code", "--acp"];
    const cwd = cfg.cwd ?? config.repoRoot ?? process.cwd();
    const timeoutMs = cfg.timeoutMs ?? 300_000;
    const env = harness
      ? buildHarnessSpawnEnv({ db, entry: harness, agentId: req.agent.id })
      : { ...process.env };

    return new Promise((resolve, reject) => {
      let nextId = 1;
      const pending = new Map<
        number,
        { resolve: (v: unknown) => void; reject: (e: Error) => void }
      >();
      let sessionId: string | null = storedSession;
      let answer = "";

      const proc = spawn(command, args, {
        cwd,
        shell: process.platform === "win32",
        stdio: ["pipe", "pipe", "pipe"],
        env,
      });

      const timer = setTimeout(() => {
        proc.kill("SIGTERM");
        reject(new Error(`ACP agent timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      const send = (method: string, params?: Record<string, unknown>) => {
        const id = nextId++;
        const msg: JsonRpcRequest = { jsonrpc: "2.0", id, method, params };
        proc.stdin?.write(JSON.stringify(msg) + "\n");
        return new Promise<unknown>((res, rej) => {
          pending.set(id, { resolve: res, reject: rej });
        });
      };

      const rl = readline.createInterface({ input: proc.stdout! });
      rl.on("line", (line) => {
        try {
          const msg = JSON.parse(line) as JsonRpcResponse;
          if (msg.method === "session/update") {
            const update = msg.params as {
              update?: { sessionUpdate?: string; content?: { text?: string } };
            };
            const text = update?.update?.content?.text;
            if (text) {
              answer += text;
              req.onToken?.(text);
            }
            return;
          }
          if (msg.id != null && pending.has(msg.id)) {
            const p = pending.get(msg.id)!;
            pending.delete(msg.id);
            if (msg.error) p.reject(new Error(msg.error.message ?? "ACP error"));
            else p.resolve(msg.result);
          }
        } catch {
          /* ignore non-json lines */
        }
      });

      proc.stderr?.on("data", () => undefined);
      proc.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });

      void (async () => {
        try {
          await send("initialize", {
            protocolVersion: 1,
            clientCapabilities: {},
            clientInfo: { name: "godmode", version: "1.0" },
          });

          if (!sessionId) {
            const session = (await send("session/new", {})) as {
              sessionId?: string;
              id?: string;
            };
            sessionId =
              session.sessionId ?? session.id ?? null;
            if (!sessionId) {
              throw new Error("ACP session/new did not return sessionId");
            }
            setCliHarnessSessionId(db, req.agent.id, chatId, sessionId);
          }

          try {
            await send("session/prompt", {
              sessionId,
              prompt: [{ type: "text", text: prompt }],
            });
          } catch (promptErr) {
            // Session expired: open a new one once.
            const msg =
              promptErr instanceof Error ? promptErr.message : String(promptErr);
            if (!/session|expired|not found|invalid/i.test(msg)) throw promptErr;
            const session = (await send("session/new", {})) as {
              sessionId?: string;
              id?: string;
            };
            sessionId = session.sessionId ?? session.id ?? null;
            if (!sessionId) throw promptErr;
            setCliHarnessSessionId(db, req.agent.id, chatId, sessionId);
            await send("session/prompt", {
              sessionId,
              prompt: [{ type: "text", text: prompt }],
            });
          }

          clearTimeout(timer);
          proc.kill("SIGTERM");
          resolve(answer.trim() || "(no ACP response)");
        } catch (err) {
          clearTimeout(timer);
          proc.kill("SIGTERM");
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      })();
    });
  }
}
