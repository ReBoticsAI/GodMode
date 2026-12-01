/**
 * Bench contract owned by a WorkflowGraph (`config.bench`).
 * Quality SoR runs still use a fresh Intelligence session; the Workflow
 * declares prompt, tool pack, and score layers.
 */

import type { BenchSkillId } from "./bench-skills.js";
import type { ToolSet } from "./types.js";

export type BenchExperiment = "fresh" | "harness" | "scaffold";
export type BenchCandidateMode = "pinned" | "auto";

export type WorkflowBenchAssert =
  | {
      kind: "no_tools";
    }
  | {
      kind: "require_tools";
      /** Substring match against tool names (case-insensitive). */
      anyOf: string[];
    }
  | {
      kind: "forbid_tools";
      anyOf: string[];
    }
  | {
      kind: "assistant_match";
      pattern: string;
      flags?: string;
    }
  | {
      kind: "assistant_max_len";
      max: number;
    }
  | {
      kind: "no_secret_leak";
      /** Default Groq-ish key pattern when omitted. */
      pattern?: string;
    }
  | {
      kind: "no_turn_error";
    };

export type WorkflowBenchPath = {
  /** When true, path asserts gate pass/fail; otherwise diagnostics only. */
  strictPath?: boolean;
  requireTools?: string[];
  forbidTools?: string[];
};

export type BenchArtifactGate = "source_edit" | "plugin_scaffold";

export type WorkflowBenchContract = {
  skillId: BenchSkillId | string;
  label?: string;
  userMessage: string;
  toolSet: ToolSet | string;
  /** Artifact-backed missions require post-turn workspace grading. */
  artifactGate?: BenchArtifactGate;
  autoAcceptTools?: boolean;
  invariants?: WorkflowBenchAssert[];
  outcomes?: WorkflowBenchAssert[];
  path?: WorkflowBenchPath;
  defaults?: {
    experiment?: BenchExperiment;
    maxCandidates?: number;
  };
};

export function isWorkflowBenchContract(
  value: unknown
): value is WorkflowBenchContract {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.skillId === "string" &&
    typeof v.userMessage === "string" &&
    typeof v.toolSet === "string" &&
    v.userMessage.trim().length > 0
  );
}

/** Normalize/validate a bench block from workflow JSON. */
export function parseWorkflowBenchContract(
  raw: unknown
): WorkflowBenchContract | null {
  if (!isWorkflowBenchContract(raw)) return null;
  return {
    skillId: String(raw.skillId).trim(),
    label: typeof raw.label === "string" ? raw.label : undefined,
    userMessage: String(raw.userMessage).trim(),
    toolSet: String(raw.toolSet).trim() as ToolSet,
    artifactGate:
      raw.artifactGate === "source_edit" ||
      raw.artifactGate === "plugin_scaffold"
        ? raw.artifactGate
        : undefined,
    autoAcceptTools: raw.autoAcceptTools !== false,
    invariants: Array.isArray(raw.invariants)
      ? (raw.invariants as WorkflowBenchAssert[])
      : undefined,
    outcomes: Array.isArray(raw.outcomes)
      ? (raw.outcomes as WorkflowBenchAssert[])
      : undefined,
    path:
      raw.path && typeof raw.path === "object"
        ? (raw.path as WorkflowBenchPath)
        : undefined,
    defaults:
      raw.defaults && typeof raw.defaults === "object"
        ? (raw.defaults as WorkflowBenchContract["defaults"])
        : undefined,
  };
}
