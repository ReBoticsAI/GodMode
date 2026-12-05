/**
 * Harness2-inspired editable harness components (#862 / #863).
 * Catalog + list/read/propose over existing Knowledge / agent / plugin surfaces.
 * Does not port Harness2 as a runtime dependency.
 */
import type { AppDatabase } from "../db.js";
import { getCloudDb } from "../core-db.js";
import { listInstalledPlugins } from "../plugins/plugin-install.js";
import { getAgent, listAgents, updateAgent } from "./agents/agents-db.js";
import { listWorkflows } from "./ai-workflows.js";
import {
  createReflectionProposal,
  type ReflectionProposalKind,
} from "./reflection-proposals.js";
import { HARNESS_VERSION } from "./harness-prompt.js";

export const HARNESS_TOOL_GUIDANCE_CONFIG_KEY = "harnessToolGuidance";

export const HARNESS_COMPONENT_IDS = [
  "system_prompt",
  "guardrails",
  "memory",
  "skills",
  "tool_guidance",
  "scripts",
  "subagents",
  "middleware_plugins",
] as const;

export type HarnessComponentId = (typeof HARNESS_COMPONENT_IDS)[number];

export type HarnessComponentStorage =
  | "agent_system_prompt"
  | "knowledge_rule"
  | "memory"
  | "knowledge_skill"
  | "agent_config_tool_guidance"
  | "skills_and_workflows"
  | "agents_runtime"
  | "plugin_pipeline";

export type HarnessEditPath =
  | "direct_confirm"
  | "reflection_proposal"
  | "existing_tools";

export interface HarnessComponentSummary {
  id: HarnessComponentId;
  label: string;
  description: string;
  storage: HarnessComponentStorage;
  editable: boolean;
  editPath: HarnessEditPath;
  knowledgeSubTab: "rules" | "skills" | "memory" | "tools" | "reflection" | null;
  loadedBy: string;
  pathOrKey: string;
  codeOwnedNote?: string;
  readSummary: string;
}

export interface HarnessComponentDetail extends HarnessComponentSummary {
  content: string;
  items?: Array<{ id: string; label: string; detail?: string }>;
}

export interface ProposeHarnessEditInput {
  agentId: string;
  componentId: HarnessComponentId;
  /** Full replacement text for system_prompt / tool_guidance / memory / rule / skill bodies. */
  content?: string;
  title?: string;
  description?: string;
  targetId?: string;
}

export interface ProposeHarnessEditResult {
  ok: boolean;
  componentId: HarnessComponentId;
  editPath: HarnessEditPath;
  proposalId?: string;
  applied?: boolean;
  targetId?: string;
  next?: string;
  error?: string;
}

function isHarnessComponentId(value: string): value is HarnessComponentId {
  return (HARNESS_COMPONENT_IDS as readonly string[]).includes(value);
}

export function getHarnessToolGuidance(
  agent: { config?: Record<string, unknown> } | null | undefined
): string {
  const raw = agent?.config?.[HARNESS_TOOL_GUIDANCE_CONFIG_KEY];
  return typeof raw === "string" ? raw.trim() : "";
}

export function setHarnessToolGuidance(
  db: AppDatabase,
  agentId: string,
  guidance: string
): boolean {
  const agent = getAgent(db, agentId);
  if (!agent) return false;
  const nextConfig = {
    ...agent.config,
    [HARNESS_TOOL_GUIDANCE_CONFIG_KEY]: guidance.trim(),
  };
  return updateAgent(db, agentId, { config: nextConfig }) != null;
}

function countRows(
  db: AppDatabase,
  sql: string,
  params: unknown[] = []
): number {
  try {
    const row = db.prepare(sql).get(...params) as { n: number } | undefined;
    return Number(row?.n ?? 0);
  } catch {
    return 0;
  }
}

function summarize(
  db: AppDatabase,
  agentId: string,
  tenantId?: string | null
): Record<HarnessComponentId, string> {
  const agent = getAgent(db, agentId);
  // Prefer lightweight counts so catalog listing does not trigger Knowledge import.
  const ruleCount = countRows(
    db,
    `SELECT COUNT(*) AS n FROM ai_rules
     WHERE agent_id = ? OR agent_id = 'intelligence' OR agent_id IS NULL`,
    [agentId]
  );
  const skillCount = countRows(
    db,
    `SELECT COUNT(*) AS n FROM ai_skills
     WHERE agent_id = ? OR agent_id = 'intelligence' OR agent_id IS NULL`,
    [agentId]
  );
  const workflowCount = countRows(
    db,
    `SELECT COUNT(*) AS n FROM ai_workflows
     WHERE agent_id IS NULL OR agent_id = ?`,
    [agentId]
  );
  const memoryCount = countRows(
    db,
    `SELECT COUNT(*) AS n FROM ai_memories
     WHERE enabled = 1 AND status = 'active'
       AND (agent_id = ? OR agent_id IS NULL OR agent_id = '')`,
    [agentId]
  );
  const subagents = listAgents(db).filter(
    (a) => a.id !== agentId && a.enabled && !a.isTemplate
  );
  let pluginCount = 0;
  if (tenantId) {
    try {
      pluginCount = listInstalledPlugins(getCloudDb(), tenantId).length;
    } catch {
      pluginCount = 0;
    }
  }
  const guidance = getHarnessToolGuidance(agent);
  const promptChars = (agent?.systemPrompt ?? "").trim().length;
  return {
    system_prompt: promptChars
      ? `${promptChars} chars in agent system_prompt`
      : "Empty agent system_prompt (falls back to settings default)",
    guardrails: `${ruleCount} rule(s); confirm/auto policy still enforced`,
    memory: `${memoryCount} active memor(ies)`,
    skills: `${skillCount} skill(s)`,
    tool_guidance: guidance
      ? `${guidance.length} chars of harness tool guidance`
      : "No harness tool guidance set",
    scripts: `${skillCount} skill(s), ${workflowCount} workflow(s)`,
    subagents: `${subagents.length} enabled peer agent(s)`,
    middleware_plugins: tenantId
      ? `${pluginCount} installed plugin(s)`
      : "Plugin count needs tenant scope",
  };
}

const CATALOG: Array<
  Omit<HarnessComponentSummary, "readSummary"> & { id: HarnessComponentId }
> = [
  {
    id: "system_prompt",
    label: "System prompt",
    description:
      "Agent identity and standing instructions loaded as the prompt base section.",
    storage: "agent_system_prompt",
    editable: true,
    editPath: "direct_confirm",
    knowledgeSubTab: null,
    loadedBy: "assemblePrompt base section (ai_agents.system_prompt)",
    pathOrKey: "ai_agents.system_prompt",
    codeOwnedNote:
      "Platform early/late harness blocks in harness-prompt.ts remain code-owned.",
  },
  {
    id: "guardrails",
    label: "Guardrails / approval",
    description:
      "File-backed rules plus confirm/auto tool policy. Proposals go through Reflection.",
    storage: "knowledge_rule",
    editable: true,
    editPath: "reflection_proposal",
    knowledgeSubTab: "rules",
    loadedBy: "assemblePrompt rules section + confirm-policy",
    pathOrKey: "ai_rules / ai_agent_rule_state",
  },
  {
    id: "memory",
    label: "Memory",
    description: "Durable facts retrieved into the memory prompt section.",
    storage: "memory",
    editable: true,
    editPath: "reflection_proposal",
    knowledgeSubTab: "memory",
    loadedBy: "assemblePrompt memory section (recency or semantic RAG)",
    pathOrKey: "ai_memories",
  },
  {
    id: "skills",
    label: "Skills",
    description: "Reusable playbooks listed in the skills index and opened via use_skill.",
    storage: "knowledge_skill",
    editable: true,
    editPath: "reflection_proposal",
    knowledgeSubTab: "skills",
    loadedBy: "assemblePrompt skills section + use_skill",
    pathOrKey: "ai_skills / ai_agent_skill_state",
  },
  {
    id: "tool_guidance",
    label: "Tool guidance",
    description:
      "Free-form harness notes appended under capabilities so tool use can improve without silent drift.",
    storage: "agent_config_tool_guidance",
    editable: true,
    editPath: "direct_confirm",
    knowledgeSubTab: "tools",
    loadedBy: "assemblePrompt capabilities section (harnessToolGuidance)",
    pathOrKey: `ai_agents.config.${HARNESS_TOOL_GUIDANCE_CONFIG_KEY}`,
    codeOwnedNote:
      "Capability index rebuild and model harness profiles stay host-owned.",
  },
  {
    id: "scripts",
    label: "Scripts / playbooks",
    description:
      "Coding and shell playbooks expressed as skills and workflows (no separate scripts table).",
    storage: "skills_and_workflows",
    editable: true,
    editPath: "reflection_proposal",
    knowledgeSubTab: "skills",
    loadedBy: "skills + ai_workflows + coding tools",
    pathOrKey: "ai_skills + ai_workflows",
  },
  {
    id: "subagents",
    label: "Subagents",
    description: "Peer agents reachable via list_subagents / delegate_to_subagent.",
    storage: "agents_runtime",
    editable: false,
    editPath: "existing_tools",
    knowledgeSubTab: null,
    loadedBy: "runtime (not a prompt file)",
    pathOrKey: "ai_agents + delegate_to_subagent",
  },
  {
    id: "middleware_plugins",
    label: "Middleware / plugins",
    description:
      "Plugin pipeline and Marketplace packs. Expand via scaffold_plugin → build_plugin → install_plugin.",
    storage: "plugin_pipeline",
    editable: false,
    editPath: "existing_tools",
    knowledgeSubTab: "tools",
    loadedBy: "plugin runtime after install_plugin",
    pathOrKey: "tenant_plugins + plugins/",
  },
];

export function listHarnessComponents(
  db: AppDatabase,
  agentId: string,
  opts: { tenantId?: string | null } = {}
): HarnessComponentSummary[] {
  const summaries = summarize(db, agentId, opts.tenantId);
  return CATALOG.map((row) => ({
    ...row,
    readSummary: summaries[row.id],
  }));
}

export function readHarnessComponent(
  db: AppDatabase,
  agentId: string,
  componentId: string,
  opts: { tenantId?: string | null } = {}
): HarnessComponentDetail | null {
  if (!isHarnessComponentId(componentId)) return null;
  const summary = listHarnessComponents(db, agentId, opts).find(
    (c) => c.id === componentId
  );
  if (!summary) return null;

  const agent = getAgent(db, agentId);
  if (!agent && componentId === "system_prompt") return null;

  switch (componentId) {
    case "system_prompt":
      return {
        ...summary,
        content: agent?.systemPrompt ?? "",
      };
    case "guardrails": {
      let rules: Array<{ id: string; description: string; status: string }> = [];
      try {
        rules = db
          .prepare(
            `SELECT r.id,
                    COALESCE(r.description, r.id) AS description,
                    COALESCE(s.status, r.status, 'active') AS status
             FROM ai_rules r
             LEFT JOIN ai_agent_rule_state s
               ON s.rule_id = r.id AND s.agent_id = ?
             WHERE r.agent_id = ? OR r.agent_id = 'intelligence' OR r.agent_id IS NULL
             ORDER BY r.id
             LIMIT 80`
          )
          .all(agentId, agentId) as Array<{
          id: string;
          description: string;
          status: string;
        }>;
      } catch {
        rules = [];
      }
      return {
        ...summary,
        content: rules
          .map((r) => `- ${r.description || r.id} (${r.id}, status=${r.status})`)
          .join("\n"),
        items: rules.map((r) => ({
          id: r.id,
          label: r.description || r.id,
          detail: r.status,
        })),
      };
    }
    case "memory": {
      let rows: Array<{ id: string; text: string; category: string | null }> = [];
      try {
        rows = db
          .prepare(
            `SELECT id, text, category FROM ai_memories
             WHERE enabled = 1 AND status = 'active'
               AND (agent_id = ? OR agent_id IS NULL OR agent_id = '')
             ORDER BY updated_at DESC LIMIT 40`
          )
          .all(agentId) as Array<{
          id: string;
          text: string;
          category: string | null;
        }>;
      } catch {
        rows = [];
      }
      return {
        ...summary,
        content: rows.map((m) => `- ${m.text}`).join("\n"),
        items: rows.map((m) => ({
          id: m.id,
          label: m.text.slice(0, 80),
          detail: m.category ?? undefined,
        })),
      };
    }
    case "skills": {
      let skills: Array<{ id: string; name: string; description: string | null }> =
        [];
      try {
        skills = db
          .prepare(
            `SELECT id, name, description FROM ai_skills
             WHERE agent_id = ? OR agent_id = 'intelligence' OR agent_id IS NULL
             ORDER BY name
             LIMIT 80`
          )
          .all(agentId) as Array<{
          id: string;
          name: string;
          description: string | null;
        }>;
      } catch {
        skills = [];
      }
      return {
        ...summary,
        content: skills.map((s) => `- ${s.name} (${s.id})`).join("\n"),
        items: skills.map((s) => ({
          id: s.id,
          label: s.name,
          detail: s.description ?? undefined,
        })),
      };
    }
    case "tool_guidance":
      return {
        ...summary,
        content: getHarnessToolGuidance(agent),
      };
    case "scripts": {
      let skills: Array<{ id: string; name: string }> = [];
      try {
        skills = db
          .prepare(
            `SELECT id, name FROM ai_skills
             WHERE agent_id = ? OR agent_id = 'intelligence' OR agent_id IS NULL
             ORDER BY name
             LIMIT 80`
          )
          .all(agentId) as Array<{ id: string; name: string }>;
      } catch {
        skills = [];
      }
      let workflows: Array<{ id: string; name: string }> = [];
      try {
        workflows = listWorkflows(db)
          .filter((w) => w.agent_id == null || w.agent_id === agentId)
          .map((w) => ({ id: w.id, name: w.name }));
      } catch {
        workflows = [];
      }
      const lines = [
        "## Skills (playbooks)",
        ...skills.map((s) => `- ${s.name} (${s.id})`),
        "",
        "## Workflows",
        ...workflows.map((w) => `- ${w.name} (${w.id})`),
      ];
      return {
        ...summary,
        content: lines.join("\n"),
        items: [
          ...skills.map((s) => ({
            id: s.id,
            label: `skill:${s.name}`,
          })),
          ...workflows.map((w) => ({
            id: w.id,
            label: `workflow:${w.name}`,
          })),
        ],
      };
    }
    case "subagents": {
      const peers = listAgents(db).filter(
        (a) => a.id !== agentId && a.enabled && !a.isTemplate
      );
      return {
        ...summary,
        content: peers
          .map((a) => `- ${a.name} (${a.id}, ${a.backend})`)
          .join("\n"),
        items: peers.map((a) => ({
          id: a.id,
          label: a.name,
          detail: a.description ?? undefined,
        })),
      };
    }
    case "middleware_plugins": {
      let installed: Array<{
        plugin_id: string;
        version: string;
        state: string;
      }> = [];
      if (opts.tenantId != null) {
        try {
          installed = listInstalledPlugins(getCloudDb(), opts.tenantId);
        } catch {
          installed = [];
        }
      }
      return {
        ...summary,
        content: [
          `Platform harness version: ${HARNESS_VERSION}`,
          ...installed.map(
            (p) => `- ${p.plugin_id}@${p.version} (${p.state})`
          ),
        ].join("\n"),
        items: installed.map((p) => ({
          id: p.plugin_id,
          label: `${p.plugin_id}@${p.version}`,
          detail: p.state,
        })),
      };
    }
    default:
      return null;
  }
}

function stageReflection(
  db: AppDatabase,
  input: {
    agentId: string;
    kind: ReflectionProposalKind;
    targetId: string;
    payload: Record<string, unknown>;
  }
): string {
  return createReflectionProposal(db, {
    agentId: input.agentId,
    kind: input.kind,
    targetId: input.targetId,
    action: "update",
    payload: input.payload,
  });
}

export function proposeHarnessEdit(
  db: AppDatabase,
  input: ProposeHarnessEditInput
): ProposeHarnessEditResult {
  const component = CATALOG.find((c) => c.id === input.componentId);
  if (!component) {
    return {
      ok: false,
      componentId: input.componentId,
      editPath: "existing_tools",
      error: "Unknown harness component",
    };
  }

  const content = (input.content ?? "").trim();
  const title = (input.title ?? "").trim();

  switch (input.componentId) {
    case "system_prompt": {
      if (!content) {
        return {
          ok: false,
          componentId: input.componentId,
          editPath: component.editPath,
          error: "content is required for system_prompt",
        };
      }
      const updated = updateAgent(db, input.agentId, { systemPrompt: content });
      if (!updated) {
        return {
          ok: false,
          componentId: input.componentId,
          editPath: component.editPath,
          error: "Agent not found",
        };
      }
      return {
        ok: true,
        componentId: input.componentId,
        editPath: component.editPath,
        applied: true,
        targetId: input.agentId,
        next: "Next chat turn loads the updated system_prompt via assemblePrompt.",
      };
    }
    case "tool_guidance": {
      if (!setHarnessToolGuidance(db, input.agentId, content)) {
        return {
          ok: false,
          componentId: input.componentId,
          editPath: component.editPath,
          error: "Agent not found",
        };
      }
      return {
        ok: true,
        componentId: input.componentId,
        editPath: component.editPath,
        applied: true,
        targetId: input.agentId,
        next: "Next chat turn appends harness tool guidance under capabilities.",
      };
    }
    case "guardrails": {
      if (!content) {
        return {
          ok: false,
          componentId: input.componentId,
          editPath: component.editPath,
          error: "content (rule body) is required",
        };
      }
      const targetId =
        input.targetId?.trim() ||
        `harness.guardrails.${Date.now().toString(36)}`;
      const proposalId = stageReflection(db, {
        agentId: input.agentId,
        kind: "rule",
        targetId,
        payload: {
          name: title || "Harness guardrail",
          description:
            input.description?.trim() ||
            "Proposed via propose_harness_edit (guardrails)",
          body: content,
          alwaysApply: true,
          priority: 50,
        },
      });
      return {
        ok: true,
        componentId: input.componentId,
        editPath: component.editPath,
        proposalId,
        targetId,
        next: "Approve the Reflection proposal before the rule merges.",
      };
    }
    case "memory": {
      if (!content) {
        return {
          ok: false,
          componentId: input.componentId,
          editPath: component.editPath,
          error: "content (memory text) is required",
        };
      }
      const targetId =
        input.targetId?.trim() ||
        `harness.memory.${Date.now().toString(36)}`;
      const proposalId = stageReflection(db, {
        agentId: input.agentId,
        kind: "memory",
        targetId,
        payload: {
          text: content,
          category: "harness",
        },
      });
      return {
        ok: true,
        componentId: input.componentId,
        editPath: component.editPath,
        proposalId,
        targetId,
        next: "Approve the Reflection proposal before memory merges.",
      };
    }
    case "skills":
    case "scripts": {
      if (!content) {
        return {
          ok: false,
          componentId: input.componentId,
          editPath: component.editPath,
          error: "content (skill body) is required",
        };
      }
      const targetId =
        input.targetId?.trim() ||
        `harness.${input.componentId}.${Date.now().toString(36)}`;
      const proposalId = stageReflection(db, {
        agentId: input.agentId,
        kind: "skill",
        targetId,
        payload: {
          name:
            title ||
            (input.componentId === "scripts"
              ? "Harness script playbook"
              : "Harness skill"),
          description:
            input.description?.trim() ||
            `Proposed via propose_harness_edit (${input.componentId})`,
          body: content,
          tools: [],
        },
      });
      return {
        ok: true,
        componentId: input.componentId,
        editPath: component.editPath,
        proposalId,
        targetId,
        next: "Approve the Reflection proposal before the skill merges.",
      };
    }
    case "subagents":
      return {
        ok: true,
        componentId: input.componentId,
        editPath: component.editPath,
        next: "Use list_subagents, create_agent, or delegate_to_subagent. This catalog does not invent agents silently.",
      };
    case "middleware_plugins":
      return {
        ok: true,
        componentId: input.componentId,
        editPath: component.editPath,
        next: "Use use_skill('plugin-authoring') or run_workflow scaffold-domain-plugin, then scaffold_plugin → build_plugin → install_plugin. Never install from .worktrees/.",
      };
    default:
      return {
        ok: false,
        componentId: input.componentId,
        editPath: component.editPath,
        error: "Unsupported component",
      };
  }
}
