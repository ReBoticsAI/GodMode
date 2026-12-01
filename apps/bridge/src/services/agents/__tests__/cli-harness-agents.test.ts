import Database from "better-sqlite3";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppDatabase } from "../../../db.js";

vi.mock("../../sqlite-universe-registry.js", () => ({
  ensureAgentUniverseFile: () => ({
    relativePath: "actors/agents/test.sqlite",
    absolutePath: "/tmp/test.sqlite",
  }),
}));

import { createAgent, getAgent } from "../agents-db.js";
import {
  ensureAgentFromTemplate,
  seedCliHarnessAgents,
} from "../cli-harness-agents.js";

function openDb(): AppDatabase {
  const db = new Database(":memory:") as unknown as AppDatabase;
  db.exec(`
    CREATE TABLE ai_agents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      icon TEXT,
      backend TEXT NOT NULL DEFAULT 'local',
      enabled INTEGER NOT NULL DEFAULT 1,
      is_template INTEGER NOT NULL DEFAULT 0,
      system_prompt TEXT NOT NULL DEFAULT '',
      sampling_json TEXT NOT NULL DEFAULT '{}',
      thinking_json TEXT NOT NULL DEFAULT '{}',
      tool_allow_json TEXT,
      auto_approve_json TEXT NOT NULL DEFAULT '[]',
      model_path TEXT,
      adapter_ids_json TEXT,
      config_json TEXT NOT NULL DEFAULT '{}',
      parent_id TEXT,
      team TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
  `);
  return db;
}

describe("cli-harness-agents seed", () => {
  let db: AppDatabase;

  beforeEach(() => {
    db = openDb();
    createAgent(db, {
      id: "intelligence",
      name: "Intelligence",
      backend: "local",
      description: "base",
    });
  });

  it("seeds five Directory agents idempotently", () => {
    const first = seedCliHarnessAgents(db);
    expect(first.created.sort()).toEqual([
      "cli-claude",
      "cli-codex",
      "cli-cursor",
      "cli-gemini",
      "cli-opencode",
    ]);
    expect(getAgent(db, "cli-opencode")?.name).toBe("OpenCode");
    expect(getAgent(db, "cli-opencode")?.backend).toBe("cli");
    expect(getAgent(db, "cli-opencode")?.config.cliHarnessId).toBe("opencode");
    expect(getAgent(db, "cli-opencode")?.config.model).toBe("opencode/big-pickle");
    expect(getAgent(db, "cli-claude")?.backend).toBe("acp");
    expect(getAgent(db, "cli-cursor")?.backend).toBe("cursor");
    expect(getAgent(db, "cli-gemini")?.name).toBe("Antigravity");
    expect(getAgent(db, "cli-gemini")?.config.cliHarnessId).toBe("antigravity_cli");
    expect(getAgent(db, "cli-gemini")?.config.command).toBe("agy");

    const second = seedCliHarnessAgents(db);
    expect(second.created).toEqual([]);
    expect(second.updated).toHaveLength(5);
  });

  it("ensureAgentFromTemplate updates existing config", () => {
    ensureAgentFromTemplate(db, {
      id: "cli-opencode",
      name: "OpenCode",
      backend: "cli",
      config: { cliHarnessId: "opencode", model: "old" },
    });
    ensureAgentFromTemplate(db, {
      id: "cli-opencode",
      name: "OpenCode",
      backend: "cli",
      config: { cliHarnessId: "opencode", model: "opencode/big-pickle" },
    });
    expect(getAgent(db, "cli-opencode")?.config.model).toBe("opencode/big-pickle");
  });
});
