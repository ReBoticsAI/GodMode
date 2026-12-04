/**
 * Harness2 Propose -> Probe -> Compose loop (#864).
 *
 * A bounded, deterministic first slice. The agent proposes candidate harness
 * edits, the smoke probe measures how much of the blocked task the candidate
 * covers in the assembled prompt, and compose adopts the best supported edit
 * through the existing harness edit paths. Every decision is recorded on the
 * RSI run row.
 */
import { randomUUID } from "node:crypto";
import type { AppDatabase } from "../db.js";
import type { AiAgent } from "./agents/types.js";
import { getAgent } from "./agents/agents-db.js";
import {
  HARNESS_COMPONENT_IDS,
  HARNESS_TOOL_GUIDANCE_CONFIG_KEY,
  getHarnessToolGuidance,
  proposeHarnessEdit,
  type HarnessComponentId,
} from "./harness-components.js";
import {
  assemblePrompt,
  getDefaultPromptFlowConfig,
} from "./prompt-assembler.js";
import {
  ensureRsiSchema,
  getRsiRun,
  type RsiRunRow,
} from "./rsi-autonomy.js";

export type HarnessLoopCandidateInput = {
  componentId: HarnessComponentId;
  content: string;
  title?: string;
  description?: string;
  targetId?: string;
};

export type HarnessLoopCandidate = HarnessLoopCandidateInput & {
  status: "proposed" | "probed" | "adopted" | "awaiting_approval" | "kept";
  probe?: HarnessLoopProbe;
};

export type HarnessLoopProbe = {
  referenceScore: number;
  candidateScore: number;
  delta: number;
  ok: boolean;
  detail: string;
};

export type HarnessLoopProbeRunner = (input: {
  task: string;
  candidate: HarnessLoopCandidateInput;
  agentId: string;
}) => HarnessLoopProbe | Promise<HarnessLoopProbe>;

export type HarnessLoopComposition = {
  selectedIndex: number | null;
  decision: "adopted" | "awaiting_approval" | "kept" | "error";
  reason: string;
  proposalId?: string;
  applied?: boolean;
  next?: string;
};

export type RunHarnessLoopInput = {
  agentId?: string;
  task: string;
  gapId?: string;
  candidates: HarnessLoopCandidateInput[];
  maxProbes?: number;
};

export type RunHarnessLoopResult = {
  status: HarnessLoopComposition["decision"];
  run: RsiRunRow;
  candidates: HarnessLoopCandidate[];
  composition: HarnessLoopComposition;
};

const MAX_CANDIDATES = 3;
const DEFAULT_MAX_PROBES = 3;
const MIN_PROBES = 1;
const MAX_PROBES = 6;

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "before",
  "after",
  "when",
  "then",
  "that",
  "this",
  "from",
  "into",
  "your",
  "have",
  "will",
  "should",
  "must",
  "need",
  "please",
]);

function taskTerms(task: string): string[] {
  return [
    ...new Set(
      task
        .toLowerCase()
        .split(/[^a-z0-9_]+/)
        .map((word) => word.trim())
        .filter((word) => word.length > 3 && !STOP_WORDS.has(word))
    ),
  ];
}

function coverage(task: string, text: string): number {
  const terms = taskTerms(task);
  if (!terms.length) return 0;
  const lower = text.toLowerCase();
  return terms.filter((term) => lower.includes(term)).length / terms.length;
}

function isEditableComponent(
  componentId: HarnessComponentId
): boolean {
  return componentId !== "subagents" && componentId !== "middleware_plugins";
}

/**
 * Deterministic smoke probe. It applies the candidate to a shadow harness and
 * measures how much of the blocked task vocabulary the assembled prompt now
 * covers. No provider call, so probes are bounded and repeatable.
 */
export function defaultHarnessProbe(
  db: AppDatabase,
  agentId: string,
  task: string,
  candidate: HarnessLoopCandidateInput
): HarnessLoopProbe {
  const agent = getAgent(db, agentId);
  if (!agent) throw new Error("Agent not found");

  const flow = getDefaultPromptFlowConfig();
  for (const section of flow.sections) {
    section.enabled = ["base", "capabilities", "final"].includes(section.id);
  }

  const referencePrompt = assemblePrompt(db, {
    basePrompt: agent.systemPrompt,
    flowConfig: flow,
    agent,
    capabilitiesOverride: "CAPABILITIES_BASE",
  }).systemPrompt;

  const shadow: AiAgent = {
    ...agent,
    config: { ...agent.config },
  };
  let extra = "";
  if (candidate.componentId === "system_prompt") {
    shadow.systemPrompt = candidate.content;
  } else if (candidate.componentId === "tool_guidance") {
    shadow.config[HARNESS_TOOL_GUIDANCE_CONFIG_KEY] = candidate.content.trim();
  } else {
    extra = candidate.content;
  }

  const candidatePrompt = [
    assemblePrompt(db, {
      basePrompt: shadow.systemPrompt,
      flowConfig: flow,
      agent: shadow,
      capabilitiesOverride: "CAPABILITIES_BASE",
    }).systemPrompt,
    extra,
  ].join("\n");

  const referenceScore = coverage(task, referencePrompt);
  const candidateScore = coverage(task, candidatePrompt);
  const delta = candidateScore - referenceScore;
  return {
    referenceScore,
    candidateScore,
    delta,
    ok: delta > 0,
    detail: `Task term coverage ${referenceScore.toFixed(2)} -> ${candidateScore.toFixed(2)}`,
  };
}

function normalizeCandidates(
  candidates: HarnessLoopCandidateInput[]
): HarnessLoopCandidate[] {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    throw new Error("At least one candidate is required");
  }
  if (candidates.length > MAX_CANDIDATES) {
    throw new Error(`At most ${MAX_CANDIDATES} candidates are allowed`);
  }
  const known = new Set<string>(HARNESS_COMPONENT_IDS);
  return candidates.map((candidate, index) => {
    const componentId = String(candidate.componentId ?? "") as HarnessComponentId;
    if (!known.has(componentId)) {
      throw new Error(`Unknown harness component: ${candidate.componentId}`);
    }
    if (!isEditableComponent(componentId)) {
      throw new Error(
        `Component ${componentId} uses existing tools and cannot be a loop candidate`
      );
    }
    const content = String(candidate.content ?? "").trim();
    if (!content) {
      throw new Error(`Candidate ${index + 1} requires content`);
    }
    return {
      componentId,
      content,
      title: candidate.title?.trim() || undefined,
      description: candidate.description?.trim() || undefined,
      targetId: candidate.targetId?.trim() || undefined,
      status: "proposed",
    };
  });
}

function clampProbeBudget(raw: number | undefined, candidateCount: number): number {
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    return Math.min(DEFAULT_MAX_PROBES, candidateCount);
  }
  return Math.min(
    MAX_PROBES,
    Math.max(MIN_PROBES, Math.floor(value)),
    candidateCount
  );
}

function insertRun(
  db: AppDatabase,
  summary: Record<string, unknown>
): string {
  ensureRsiSchema(db);
  const id = randomUUID();
  db.prepare(
    `INSERT INTO ai_rsi_runs (id, mode, trigger, status, started_at, summary_json)
     VALUES (?, 'auto', 'harness-loop', 'running', datetime('now'), ?)`
  ).run(id, JSON.stringify(summary));
  return id;
}

function finishRun(
  db: AppDatabase,
  id: string,
  opts: {
    status: "ok" | "partial" | "error";
    summary: Record<string, unknown>;
    appliedCount: number;
    proposalCount: number;
    error?: string;
  }
): RsiRunRow {
  db.prepare(
    `UPDATE ai_rsi_runs
        SET status = ?, finished_at = datetime('now'),
            proposal_count = ?, applied_count = ?, summary_json = ?, error = ?
      WHERE id = ?`
  ).run(
    opts.status,
    opts.proposalCount,
    opts.appliedCount,
    JSON.stringify(opts.summary),
    opts.error ?? null,
    id
  );
  return getRsiRun(db, id)!;
}

export async function runHarnessLoop(
  db: AppDatabase,
  input: RunHarnessLoopInput,
  deps: {
    probe?: HarnessLoopProbeRunner;
  } = {}
): Promise<RunHarnessLoopResult> {
  const agentId = input.agentId?.trim() || "intelligence";
  const task = String(input.task ?? "").trim();
  if (!task) throw new Error("task is required");
  const candidates = normalizeCandidates(input.candidates);
  const maxProbes = clampProbeBudget(input.maxProbes, candidates.length);
  const probeRunner: HarnessLoopProbeRunner =
    deps.probe ??
    (({ task: probeTask, candidate }) =>
      defaultHarnessProbe(db, agentId, probeTask, candidate));

  const summary: Record<string, unknown> = {
    kind: "harness_loop",
    agentId,
    task,
    gapId: input.gapId ?? null,
    budget: { maxCandidates: MAX_CANDIDATES, maxProbes },
    candidates,
    composition: null,
  };
  const runId = insertRun(db, summary);

  try {
    for (let index = 0; index < maxProbes; index += 1) {
      const candidate = candidates[index];
      try {
        const probe = await probeRunner({
          task,
          candidate,
          agentId,
        });
        candidate.probe = probe;
        candidate.status = probe.ok ? "probed" : "kept";
      } catch (err) {
        candidate.status = "kept";
        candidate.probe = {
          referenceScore: 0,
          candidateScore: 0,
          delta: 0,
          ok: false,
          detail: err instanceof Error ? err.message : String(err),
        };
      }
    }

    const supported = candidates
      .map((candidate, index) => ({ candidate, index }))
      .filter(({ candidate }) => candidate.probe?.ok)
      .sort(
        (a, b) =>
          (b.candidate.probe?.delta ?? 0) - (a.candidate.probe?.delta ?? 0) ||
          a.index - b.index
      );
    const winner = supported[0] ?? null;

    let composition: HarnessLoopComposition;
    let status: RunHarnessLoopResult["status"];
    let appliedCount = 0;
    let proposalCount = 0;

    if (!winner) {
      composition = {
        selectedIndex: null,
        decision: "kept",
        reason: "No candidate improved the task coverage over the reference.",
      };
      status = "kept";
    } else {
      const edit = proposeHarnessEdit(db, {
        agentId,
        componentId: winner.candidate.componentId,
        content: winner.candidate.content,
        title: winner.candidate.title,
        description: winner.candidate.description,
        targetId: winner.candidate.targetId,
      });
      if (!edit.ok) {
        composition = {
          selectedIndex: winner.index,
          decision: "error",
          reason: edit.error ?? "Harness edit failed",
        };
        status = "error";
      } else if (edit.applied) {
        winner.candidate.status = "adopted";
        appliedCount = 1;
        composition = {
          selectedIndex: winner.index,
          decision: "adopted",
          reason: `Applied ${winner.candidate.componentId} after a positive probe.`,
          applied: true,
          next: edit.next,
        };
        status = "adopted";
      } else {
        winner.candidate.status = "awaiting_approval";
        proposalCount = edit.proposalId ? 1 : 0;
        composition = {
          selectedIndex: winner.index,
          decision: "awaiting_approval",
          reason: `Staged ${winner.candidate.componentId} for approval after a positive probe.`,
          proposalId: edit.proposalId,
          next: edit.next,
        };
        status = "awaiting_approval";
      }
    }

    summary.candidates = candidates;
    summary.composition = composition;
    const run = finishRun(db, runId, {
      status:
        status === "adopted" || status === "kept"
          ? "ok"
          : status === "awaiting_approval"
            ? "partial"
            : "error",
      summary,
      appliedCount,
      proposalCount,
      error: status === "error" ? composition.reason : undefined,
    });
    return { status, run, candidates, composition };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    summary.candidates = candidates;
    summary.composition = {
      selectedIndex: null,
      decision: "error",
      reason: message,
    };
    const run = finishRun(db, runId, {
      status: "error",
      summary,
      appliedCount: 0,
      proposalCount: 0,
      error: message,
    });
    return {
      status: "error",
      run,
      candidates,
      composition: {
        selectedIndex: null,
        decision: "error",
        reason: message,
      },
    };
  }
}

/** Retry a task against the adopted harness. Returns the task coverage. */
export function retryHarnessTask(
  db: AppDatabase,
  agentId: string,
  task: string
): { ok: boolean; coverage: number; guidance: string } {
  const agent = getAgent(db, agentId);
  if (!agent) return { ok: false, coverage: 0, guidance: "" };
  const flow = getDefaultPromptFlowConfig();
  for (const section of flow.sections) {
    section.enabled = ["base", "capabilities", "final"].includes(section.id);
  }
  const prompt = assemblePrompt(db, {
    basePrompt: agent.systemPrompt,
    flowConfig: flow,
    agent,
    capabilitiesOverride: "CAPABILITIES_BASE",
  }).systemPrompt;
  const score = coverage(task, prompt);
  return {
    ok: score > 0,
    coverage: score,
    guidance: getHarnessToolGuidance(agent),
  };
}
