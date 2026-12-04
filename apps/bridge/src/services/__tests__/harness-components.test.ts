/**
 * Harness2 first-class components (#863).
 */
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import type { AppDatabase } from "../../db.js";
import {
  HARNESS_COMPONENT_IDS,
  getHarnessToolGuidance,
  listHarnessComponents,
  proposeHarnessEdit,
  readHarnessComponent,
} from "../harness-components.js";
import { assemblePrompt, getDefaultPromptFlowConfig } from "../prompt-assembler.js";
import type { AiAgent } from "../agents/types.js";
import { DEFAULT_SAMPLING, DEFAULT_THINKING } from "../agents/types.js";

function memoryDb(): AppDatabase {
  const db = new Database(":memory:") as unknown as AppDatabase;
  db.exec(`
    CREATE TABLE ai_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    INSERT INTO ai_settings (key, value) VALUES ('tenantKind', 'personal');
    CREATE TABLE ai_agents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      icon TEXT,
      backend TEXT NOT NULL DEFAULT 'local',
      enabled INTEGER NOT NULL DEFAULT 1,
      is_template INTEGER NOT NULL DEFAULT 0,
      system_prompt TEXT NOT NULL DEFAULT '',
      sampling_json TEXT,
      thinking_json TEXT,
      tool_allow_json TEXT,
      auto_approve_json TEXT,
      model_path TEXT,
      adapter_ids_json TEXT,
      config_json TEXT,
      parent_id TEXT,
      team TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE ai_rules (
      id TEXT PRIMARY KEY,
      agent_id TEXT,
      description TEXT,
      body TEXT,
      always_apply INTEGER DEFAULT 1,
      globs_json TEXT,
      departments_json TEXT,
      priority INTEGER DEFAULT 0,
      enabled INTEGER DEFAULT 1,
      status TEXT DEFAULT 'active'
    );
    CREATE TABLE ai_agent_rule_state (
      agent_id TEXT NOT NULL,
      rule_id TEXT NOT NULL,
      enabled INTEGER DEFAULT 1,
      status TEXT DEFAULT 'active',
      priority_override INTEGER,
      updated_at TEXT,
      PRIMARY KEY (agent_id, rule_id)
    );
    CREATE TABLE ai_skills (
      id TEXT PRIMARY KEY,
      agent_id TEXT,
      name TEXT,
      description TEXT,
      body TEXT,
      tools_json TEXT,
      departments_json TEXT,
      status TEXT DEFAULT 'active'
    );
    CREATE TABLE ai_agent_skill_state (
      agent_id TEXT NOT NULL,
      skill_id TEXT NOT NULL,
      enabled INTEGER DEFAULT 1,
      status TEXT DEFAULT 'active',
      last_used_at TEXT,
      updated_at TEXT,
      PRIMARY KEY (agent_id, skill_id)
    );
    CREATE TABLE ai_memories (
      id TEXT PRIMARY KEY,
      text TEXT NOT NULL,
      category TEXT,
      scope TEXT DEFAULT 'global',
      chat_id TEXT,
      agent_id TEXT,
      enabled INTEGER DEFAULT 1,
      status TEXT DEFAULT 'active',
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE ai_workflows (
      id TEXT PRIMARY KEY,
      agent_id TEXT,
      name TEXT NOT NULL,
      config_json TEXT NOT NULL,
      enabled INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE ai_reflection_proposals (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      target_id TEXT,
      action TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE ai_prompt_flow (
      id TEXT PRIMARY KEY,
      config_json TEXT NOT NULL
    );
  `);
  db.prepare(
    `INSERT INTO ai_agents (id, name, system_prompt, config_json)
     VALUES ('intelligence', 'Intelligence', 'BASE_PROMPT_MARKER', '{}')`
  ).run();
  return db;
}

describe("harness-components (#863)", () => {
  it("lists all eight components for an agent", () => {
    const db = memoryDb();
    const components = listHarnessComponents(db, "intelligence");
    expect(components.map((c) => c.id)).toEqual([...HARNESS_COMPONENT_IDS]);
    expect(components).toHaveLength(8);
    expect(components.every((c) => c.readSummary.length > 0)).toBe(true);
  });

  it("applies system_prompt and tool_guidance into the next assembled prompt", () => {
    const db = memoryDb();
    const promptEdit = proposeHarnessEdit(db, {
      agentId: "intelligence",
      componentId: "system_prompt",
      content: "SYSTEM_PROMPT_UPDATED_MARKER",
    });
    expect(promptEdit.ok).toBe(true);
    expect(promptEdit.applied).toBe(true);

    const guidanceEdit = proposeHarnessEdit(db, {
      agentId: "intelligence",
      componentId: "tool_guidance",
      content: "Prefer list_harness_components before inventing tools.",
    });
    expect(guidanceEdit.ok).toBe(true);

    const agentRow = db
      .prepare(`SELECT system_prompt, config_json FROM ai_agents WHERE id = ?`)
      .get("intelligence") as { system_prompt: string; config_json: string };
    expect(agentRow.system_prompt).toContain("SYSTEM_PROMPT_UPDATED_MARKER");
    const agent: AiAgent = {
      id: "intelligence",
      name: "Intelligence",
      description: null,
      icon: null,
      backend: "local",
      enabled: true,
      isTemplate: false,
      systemPrompt: agentRow.system_prompt,
      sampling: DEFAULT_SAMPLING,
      thinking: DEFAULT_THINKING,
      toolAllow: null,
      autoApprove: [],
      modelPath: null,
      adapterIds: [],
      config: JSON.parse(agentRow.config_json) as Record<string, unknown>,
      parentId: null,
      team: null,
      createdAt: "",
      updatedAt: "",
    };
    expect(getHarnessToolGuidance(agent)).toContain("list_harness_components");

    const flow = getDefaultPromptFlowConfig();
    for (const sec of flow.sections) {
      sec.enabled = ["base", "capabilities", "final"].includes(sec.id);
    }
    const { systemPrompt } = assemblePrompt(db, {
      basePrompt: agent.systemPrompt,
      flowConfig: flow,
      agent,
      capabilitiesOverride: "CAPABILITIES_BASE",
    });
    expect(systemPrompt).toContain("SYSTEM_PROMPT_UPDATED_MARKER");
    expect(systemPrompt).toContain("Harness tool guidance");
    expect(systemPrompt).toContain("list_harness_components");
  });

  it("stages guardrail edits as Reflection proposals", () => {
    const db = memoryDb();
    const result = proposeHarnessEdit(db, {
      agentId: "intelligence",
      componentId: "guardrails",
      title: "No silent installs",
      content: "Never install plugins without confirmation.",
    });
    expect(result.ok).toBe(true);
    expect(result.proposalId).toBeTruthy();
    const row = db
      .prepare(`SELECT kind, status FROM ai_reflection_proposals WHERE id = ?`)
      .get(result.proposalId!) as { kind: string; status: string };
    expect(row.kind).toBe("rule");
    expect(row.status).toBe("pending");
  });

  it("reads system_prompt content", () => {
    const db = memoryDb();
    const detail = readHarnessComponent(db, "intelligence", "system_prompt");
    expect(detail?.content).toContain("BASE_PROMPT_MARKER");
  });

  it("reads every harness component", () => {
    const db = memoryDb();
    for (const id of HARNESS_COMPONENT_IDS) {
      const detail = readHarnessComponent(db, "intelligence", id);
      expect(detail?.id).toBe(id);
      expect(typeof detail?.content).toBe("string");
      expect(detail?.readSummary.length).toBeGreaterThan(0);
    }
  });

  it("stages memory, skills, and scripts as Reflection proposals", () => {
    const db = memoryDb();
    for (const id of ["memory", "skills", "scripts"] as const) {
      const result = proposeHarnessEdit(db, {
        agentId: "intelligence",
        componentId: id,
        content: `${id} body`,
      });
      expect(result.ok).toBe(true);
      expect(result.proposalId).toBeTruthy();
    }
    const rows = db
      .prepare(`SELECT kind FROM ai_reflection_proposals ORDER BY created_at`)
      .all() as Array<{ kind: string }>;
    expect(rows.map((row) => row.kind)).toEqual(["memory", "skill", "skill"]);
  });

  it("routes subagents and middleware to the existing tools", () => {
    const db = memoryDb();
    for (const id of ["subagents", "middleware_plugins"] as const) {
      const result = proposeHarnessEdit(db, {
        agentId: "intelligence",
        componentId: id,
      });
      expect(result.ok).toBe(true);
      expect(result.editPath).toBe("existing_tools");
      expect(result.next).toMatch(/Use /);
    }
  });
});
