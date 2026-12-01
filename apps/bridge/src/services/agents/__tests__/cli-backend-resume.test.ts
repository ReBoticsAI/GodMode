import { EventEmitter } from "node:events";
import { setImmediate as setImmediateFn } from "node:timers";
import { afterEach, describe, expect, it, vi } from "vitest";
import Database from "better-sqlite3";
import type { AppDatabase } from "../../../db.js";
import type { AgentRunRequest } from "../backend.js";
import type { AiAgent } from "../types.js";

const spawnMock = vi.fn();

vi.mock("node:child_process", () => ({
  spawn: (...args: unknown[]) => spawnMock(...args),
}));

vi.mock("../../contractor-context.js", () => ({
  buildContractorContextBundle: (_db: unknown, task: string) => task,
}));

vi.mock("../cli-harness-auth.js", () => ({
  probeCliHarness: async () => ({
    status: "connected",
    ok: true,
    installed: true,
    loggedIn: true,
    detail: "ok",
    harnessId: "opencode",
  }),
  buildHarnessSpawnEnv: () => ({ ...process.env }),
}));

import { CliBackend, quoteWindowsArg } from "../cli-backend.js";
import {
  getCliHarnessSessionId,
  setCliHarnessSessionId,
} from "../cli-session-store.js";

function openDb(): AppDatabase {
  const db = new Database(":memory:") as unknown as AppDatabase;
  db.exec(`
    CREATE TABLE ai_settings (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at TEXT
    );
  `);
  return db;
}

function fakeProc(stdout: string, code = 0) {
  const proc = new EventEmitter() as EventEmitter & {
    stdout: EventEmitter;
    stderr: EventEmitter;
    kill: ReturnType<typeof vi.fn>;
    stdin: null;
  };
  proc.stdout = new EventEmitter();
  proc.stderr = new EventEmitter();
  proc.kill = vi.fn();
  proc.stdin = null;
  setImmediateFn(() => {
    proc.stdout.emit("data", Buffer.from(stdout));
    proc.emit("close", code);
  });
  return proc;
}

describe("CliBackend resume", () => {
  afterEach(() => {
    spawnMock.mockReset();
  });

  it("passes stored session on turn 2 and persists new session id", async () => {
    const db = openDb();
    setCliHarnessSessionId(db, "cli-opencode", "chat-1", "ses_old");

    spawnMock.mockImplementation((_cmd: string, args: string[]) => {
      expect(args).toContain("-s");
      expect(args).toContain("ses_old");
      return fakeProc(
        JSON.stringify({ sessionID: "ses_new", text: "done", type: "result" })
      );
    });

    const agent = {
      id: "cli-opencode",
      name: "OpenCode",
      backend: "cli",
      config: {
        cliHarnessId: "opencode",
        model: "opencode/big-pickle",
      },
    } as unknown as AiAgent;

    const backend = new CliBackend();
    const answer = await backend.run({
      agent,
      messages: [{ role: "user", content: "continue" }],
      toolCtx: { db, chatId: "chat-1" },
    } as AgentRunRequest);

    expect(answer).toContain("done");
    expect(getCliHarnessSessionId(db, "cli-opencode", "chat-1")).toBe("ses_new");
    expect(spawnMock).toHaveBeenCalledTimes(1);
  });

  it("runs CLI trials in the bench workspace override cwd", async () => {
    const db = openDb();
    const benchRoot = "C:\\bench\\trial-1\\workspace";
    spawnMock.mockImplementation(
      (
        _cmd: string,
        args: string[],
        opts: { cwd?: string; stdio?: string[] }
      ) => {
        expect(opts.cwd).toBe(benchRoot);
        expect(opts.stdio).toEqual(["ignore", "pipe", "pipe"]);
        expect(args).toContain(
          process.platform === "win32" ? quoteWindowsArg("fix the bug") : "fix the bug"
        );
        return fakeProc(
          JSON.stringify({ sessionID: "ses_bench", text: "done", type: "result" })
        );
      }
    );

    const agent = {
      id: "cli-opencode",
      name: "OpenCode",
      backend: "cli",
      config: {
        cliHarnessId: "opencode",
        model: "opencode/big-pickle",
        cwd: "C:\\live\\workspace",
      },
    } as unknown as AiAgent;

    const answer = await new CliBackend().run({
      agent,
      messages: [{ role: "user", content: "fix the bug" }],
      toolCtx: { db, chatId: "bench-chat", benchWorkspaceRoot: benchRoot },
    } as AgentRunRequest);

    expect(answer).toContain("done");
    expect(spawnMock).toHaveBeenCalledTimes(1);
  });
});
