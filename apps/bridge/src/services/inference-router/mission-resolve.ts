/**
 * Resolve a mission bench suite from Workflow.bench (SoR) or builtin fallback.
 * Suites are scoped by owning agent: Intelligence keeps builtins + its workflows;
 * specialized agents only see workflows with matching agent_id.
 */

import type { AppDatabase } from "../../db.js";
import { getWorkflow, listWorkflows } from "../ai-workflows.js";
import {
  INTELLIGENCE_AGENT_ID,
  isIntelligenceBenchAgent,
  normalizeBenchAgentId,
} from "./bench-agent.js";
import type { BenchSkillId } from "./bench-skills.js";
import { dogfoodBuiltinContract } from "./mission-score.js";
import type { ToolSet } from "./types.js";
import {
  parseWorkflowBenchContract,
  type WorkflowBenchContract,
} from "./workflow-bench-contract.js";

export {
  INTELLIGENCE_AGENT_ID,
  isIntelligenceBenchAgent,
  normalizeBenchAgentId,
} from "./bench-agent.js";

export type ResolvedMissionSuite = {
  id: string;
  workflowId: string;
  skillId: BenchSkillId;
  label: string;
  userMessage: string;
  toolSet: ToolSet;
  autoAcceptTools: boolean;
  contract: WorkflowBenchContract;
  source: "workflow" | "builtin";
  /** Owning agent when sourced from a workflow row. */
  agentId: string;
};

const BUILTIN_IDS = [
  "dogfood-trivial-faq",
  "dogfood-browser-light",
  "dogfood-coding-read",
  "dogfood-vault-secure",
  "dogfood-visitor-guide",
] as const;

export type MissionAgentOpts = {
  agentId?: string | null;
};

function asSkillId(id: string): BenchSkillId {
  return id as BenchSkillId;
}

function fromContract(
  id: string,
  contract: WorkflowBenchContract,
  source: "workflow" | "builtin",
  agentId: string
): ResolvedMissionSuite {
  return {
    id,
    workflowId: id,
    skillId: asSkillId(String(contract.skillId)),
    label: contract.label ?? id,
    userMessage: contract.userMessage,
    toolSet: contract.toolSet as ToolSet,
    autoAcceptTools: contract.autoAcceptTools !== false,
    contract,
    source,
    agentId,
  };
}

/**
 * Load mission by workflow / suite id.
 * When `agentId` is set (non-intelligence), only workflows owned by that
 * agent resolve; builtins are Intelligence-only.
 */
export function resolveMissionSuite(
  db: AppDatabase | null | undefined,
  suiteId: string,
  opts?: MissionAgentOpts
): ResolvedMissionSuite | null {
  const id = String(suiteId ?? "").trim();
  if (!id) return null;
  const agentId = normalizeBenchAgentId(opts?.agentId);
  const wantIntelligence = isIntelligenceBenchAgent(agentId);

  if (db) {
    try {
      const wf = getWorkflow(db, id);
      const bench = parseWorkflowBenchContract(wf?.config?.bench);
      if (bench && wf) {
        const owner = normalizeBenchAgentId(wf.agent_id);
        if (wantIntelligence) {
          if (!isIntelligenceBenchAgent(wf.agent_id)) return null;
        } else if (owner !== agentId) {
          return null;
        }
        return fromContract(id, bench, "workflow", owner);
      }
    } catch {
      // fall through to builtin
    }
  }

  if (!wantIntelligence) return null;
  const builtin = dogfoodBuiltinContract(id);
  if (builtin) {
    return fromContract(id, builtin, "builtin", INTELLIGENCE_AGENT_ID);
  }
  return null;
}

/** Mission suite ids owned by the agent (Intelligence includes builtins). */
export function listMissionSuiteIds(
  db?: AppDatabase | null,
  opts?: MissionAgentOpts
): string[] {
  const agentId = normalizeBenchAgentId(opts?.agentId);
  const wantIntelligence = isIntelligenceBenchAgent(agentId);
  const ids = new Set<string>();

  if (wantIntelligence) {
    for (const id of BUILTIN_IDS) ids.add(id);
  }

  if (db) {
    try {
      for (const wf of listWorkflows(db)) {
        if (!parseWorkflowBenchContract(wf.config?.bench)) continue;
        if (wantIntelligence) {
          if (!isIntelligenceBenchAgent(wf.agent_id)) continue;
        } else if (normalizeBenchAgentId(wf.agent_id) !== agentId) {
          continue;
        }
        ids.add(wf.id);
      }
    } catch {
      // ignore
    }
  }
  return [...ids];
}

export function listResolvedMissionSuites(
  db?: AppDatabase | null,
  opts?: MissionAgentOpts
): ResolvedMissionSuite[] {
  return listMissionSuiteIds(db, opts)
    .map((id) => resolveMissionSuite(db, id, opts))
    .filter((s): s is ResolvedMissionSuite => s != null);
}
