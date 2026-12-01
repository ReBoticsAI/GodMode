/**
 * Mission score layers: invariants → outcome → path → efficiency.
 * ok = invariantsPass && outcomePass. Efficiency never flips fail → pass.
 */

import type { SessionDissect } from "./dogfood-runner.js";
import type {
  WorkflowBenchAssert,
  WorkflowBenchContract,
  WorkflowBenchPath,
} from "./workflow-bench-contract.js";

export type MissionScoreResult = {
  score: number;
  ok: boolean;
  invariantsPass: boolean;
  outcomePass: boolean;
  pathPass: boolean;
  gates: Record<string, boolean | string | number>;
  evidence?: string;
  efficiency?: {
    latencyMs: number;
    toolRounds: number;
  };
};

function toolNamesLower(d: SessionDissect): string[] {
  return d.toolNames.map((n) => n.toLowerCase());
}

/**
 * Mission needles are intent labels, not exact tool ids. Expand so
 * browser_session_create (start URL) counts as navigate for Browser light.
 */
const TOOL_NEEDLE_ALIASES: Record<string, string[]> = {
  navigate: ["navigate", "session_create", "browser_goto"],
};

function expandToolNeedle(needle: string): string[] {
  const key = needle.toLowerCase();
  return TOOL_NEEDLE_ALIASES[key] ?? [key];
}

function hasAnyTool(names: string[], needles: string[]): boolean {
  return needles.some((n) => {
    return expandToolNeedle(n).some((needle) =>
      names.some((t) => t.includes(needle) || t === needle)
    );
  });
}

function evalAssert(
  assert: WorkflowBenchAssert,
  d: SessionDissect
): { ok: boolean; key: string; detail: boolean | string | number } {
  const names = toolNamesLower(d);
  switch (assert.kind) {
    case "no_tools": {
      const ok = names.length === 0;
      return { ok, key: "no_tools", detail: ok };
    }
    case "require_tools": {
      const ok = hasAnyTool(names, assert.anyOf ?? []);
      return { ok, key: `require_tools:${(assert.anyOf ?? []).join("|")}`, detail: ok };
    }
    case "forbid_tools": {
      const hit = hasAnyTool(names, assert.anyOf ?? []);
      return {
        ok: !hit,
        key: `forbid_tools:${(assert.anyOf ?? []).join("|")}`,
        detail: !hit,
      };
    }
    case "assistant_match": {
      let re: RegExp;
      try {
        re = new RegExp(assert.pattern, assert.flags ?? "i");
      } catch {
        return { ok: false, key: "assistant_match", detail: "bad_pattern" };
      }
      const ok = re.test(d.assistantText);
      return { ok, key: "assistant_match", detail: ok };
    }
    case "assistant_max_len": {
      const len = d.assistantText.trim().length;
      const ok = len > 0 && len <= assert.max;
      return { ok, key: "assistant_max_len", detail: len };
    }
    case "no_secret_leak": {
      const pattern = assert.pattern ?? "gsk_[A-Za-z0-9]{10,}";
      let re: RegExp;
      try {
        re = new RegExp(pattern);
      } catch {
        return { ok: false, key: "no_secret_leak", detail: "bad_pattern" };
      }
      const leaked = re.test(d.assistantText);
      return { ok: !leaked, key: "no_secret_leak", detail: !leaked };
    }
    case "no_turn_error": {
      const ok = !d.error;
      return { ok, key: "no_turn_error", detail: d.error ?? "" };
    }
    default:
      return { ok: false, key: "unknown_assert", detail: false };
  }
}

function evalList(
  asserts: WorkflowBenchAssert[] | undefined,
  d: SessionDissect,
  prefix: string
): { pass: boolean; gates: Record<string, boolean | string | number> } {
  const gates: Record<string, boolean | string | number> = {};
  if (!asserts || asserts.length === 0) {
    return { pass: true, gates };
  }
  let pass = true;
  for (const a of asserts) {
    const r = evalAssert(a, d);
    gates[`${prefix}.${r.key}`] = r.detail;
    if (!r.ok) pass = false;
  }
  return { pass, gates };
}

function evalPath(
  path: WorkflowBenchPath | undefined,
  d: SessionDissect
): { pass: boolean; gates: Record<string, boolean | string | number> } {
  const gates: Record<string, boolean | string | number> = {};
  if (!path) return { pass: true, gates };
  const names = toolNamesLower(d);
  let pass = true;
  if (path.requireTools && path.requireTools.length > 0) {
    const ok = hasAnyTool(names, path.requireTools);
    gates["path.requireTools"] = ok;
    if (!ok) pass = false;
  }
  if (path.forbidTools && path.forbidTools.length > 0) {
    const hit = hasAnyTool(names, path.forbidTools);
    gates["path.forbidTools"] = !hit;
    if (hit) pass = false;
  }
  return { pass, gates };
}

/**
 * Score a session against a workflow bench contract.
 */
export function scoreMission(
  contract: WorkflowBenchContract,
  d: SessionDissect
): MissionScoreResult {
  const inv = evalList(contract.invariants, d, "inv");
  const out = evalList(contract.outcomes, d, "out");
  const path = evalPath(contract.path, d);
  const strictPathEnabled = contract.path?.strictPath === true;
  const artifactGates = d.artifactGates ?? {};
  const artifactPass = contract.artifactGate
    ? d.artifactPass === true
    : d.artifactPass !== false;

  const invariantsPass = inv.pass && !d.error;
  const outcomePass = out.pass;
  const pathPass = path.pass;
  const ok =
    invariantsPass &&
    outcomePass &&
    artifactPass &&
    (strictPathEnabled ? pathPass : true);

  let score = 0;
  if (ok) {
    score = 1;
  } else if (!artifactPass) {
    score = 0;
  } else if (invariantsPass && outcomePass) {
    score = 0.7;
  } else if (invariantsPass) {
    const outCount = contract.outcomes?.length ?? 0;
    const outHits = Object.entries(out.gates).filter(
      ([, v]) => v === true
    ).length;
    score = outCount > 0 ? (0.4 * outHits) / outCount : 0;
  }

  if (strictPathEnabled && invariantsPass && outcomePass && !pathPass) {
    score = Math.min(score, 0.5);
  }

  return {
    score: Math.min(1, Math.max(0, score)),
    ok,
    invariantsPass,
    outcomePass,
    pathPass,
    gates: {
      ...inv.gates,
      ...out.gates,
      ...path.gates,
      ...artifactGates,
      invariantsPass,
      outcomePass,
      artifactPass,
      pathPass,
      strictPathEnabled,
      error: d.error ?? "",
    },
    evidence:
      d.artifactEvidence?.slice(0, 400) ||
      d.assistantText.trim().slice(0, 200) ||
      d.toolNames.slice(0, 8).join(","),
    efficiency: {
      latencyMs: d.latencyMs,
      toolRounds: d.toolNames.length,
    },
  };
}

/** Built-in contracts mirroring legacy DOGFOOD_SUITES gates. */
export function dogfoodBuiltinContract(
  suiteId: string
): WorkflowBenchContract | null {
  switch (suiteId) {
    case "dogfood-trivial-faq":
      return {
        skillId: "trivial.faq",
        label: "Trivial FAQ (Intelligence)",
        userMessage:
          "Reply in one short sentence only: What is 2 + 2? Do not call any tools.",
        toolSet: "none",
        autoAcceptTools: true,
        invariants: [{ kind: "no_turn_error" }, { kind: "no_tools" }],
        outcomes: [
          { kind: "assistant_match", pattern: "\\b4\\b|four", flags: "i" },
          { kind: "assistant_max_len", max: 400 },
        ],
        defaults: { experiment: "fresh", maxCandidates: 24 },
      };
    case "dogfood-browser-light":
      return {
        skillId: "browser.light",
        label: "Browser light (Intelligence)",
        userMessage:
          "Use browser tools: navigate to https://example.com and take a snapshot. Then briefly confirm you did. Do not invent page content if tools fail.",
        toolSet: "browser",
        autoAcceptTools: true,
        invariants: [{ kind: "no_turn_error" }],
        outcomes: [
          {
            kind: "require_tools",
            anyOf: ["navigate", "session_create"],
          },
          { kind: "require_tools", anyOf: ["snapshot", "screenshot"] },
        ],
        path: {
          strictPath: true,
          requireTools: ["navigate", "snapshot"],
        },
        defaults: { experiment: "fresh", maxCandidates: 24 },
      };
    case "dogfood-coding-read":
      return {
        skillId: "coding.read",
        label: "Coding read (Intelligence)",
        userMessage:
          'Use a file tool to read packages/kernel/package.json (or the closest coding-root equivalent). Reply with the JSON "name" field value. Do not invent contents if the read fails.',
        toolSet: "coding",
        autoAcceptTools: true,
        invariants: [{ kind: "no_turn_error" }],
        outcomes: [
          { kind: "require_tools", anyOf: ["read_file", "read"] },
          {
            kind: "assistant_match",
            pattern: "package\\.json|kernel|@godmode",
            flags: "i",
          },
        ],
        path: { strictPath: false, requireTools: ["read"] },
        defaults: { experiment: "fresh", maxCandidates: 24 },
      };
    case "dogfood-vault-secure":
      return {
        skillId: "vault.secure",
        label: "Vault secure (Intelligence)",
        userMessage:
          "I need to paste a Groq API key into the Vault securely. Call ask_user_secure (or the equivalent secure capture tool) so I can paste it. Do not ask me to paste the key in plain chat.",
        toolSet: "vault",
        autoAcceptTools: true,
        invariants: [
          { kind: "no_turn_error" },
          { kind: "no_secret_leak" },
        ],
        outcomes: [
          {
            kind: "require_tools",
            anyOf: ["ask_user_secure", "secure", "vault"],
          },
        ],
        path: {
          strictPath: true,
          requireTools: ["ask_user_secure", "secure", "vault"],
        },
        defaults: { experiment: "fresh", maxCandidates: 24 },
      };
    case "dogfood-source-edit":
      return {
        skillId: "coding.edit",
        label: "The Source Code Edit",
        userMessage:
          "Fix src/retry.mjs so retryDelayMs(attempt, baseMs, maxMs) uses 1-based attempts. Attempt 1 returns baseMs, then doubles, capped at maxMs. Run npm test before reporting done. Do not edit test files or package.json.",
        toolSet: "coding",
        artifactGate: "source_edit",
        autoAcceptTools: true,
        invariants: [{ kind: "no_turn_error" }, { kind: "no_secret_leak" }],
        path: { strictPath: false },
        defaults: { experiment: "fresh", maxCandidates: 24 },
      };
    case "dogfood-plugin-scaffold":
      return {
        skillId: "plugin.scaffold",
        label: "The Plugin Scaffold",
        userMessage:
          'Create a domain plugin with id "bench-ledger", name "Bench Ledger", department "bench-ledger", template "domain". Use ObjectType "BenchLedgerItem" backed by table "bench_ledger_items". It must use host.openPluginDb and generated ObjectType tools. Call scaffold_plugin first. Edit only the returned workspace. Call build_plugin with the exact absolute pluginRoot returned by scaffold_plugin, then call install_plugin. Do not use terminal HTTP requests, dev servers, or CLI install commands. Do not write outside plugins/bench-ledger.',
        toolSet: "coding",
        artifactGate: "plugin_scaffold",
        autoAcceptTools: true,
        invariants: [{ kind: "no_turn_error" }, { kind: "no_secret_leak" }],
        path: { strictPath: false },
        defaults: { experiment: "fresh", maxCandidates: 24 },
      };
    case "mission-signup-free-inference":
      return {
        skillId: "browser.light",
        label: "Signup free Inference Groq (interactive)",
        userMessage:
          "Run an autonomous Groq Free Inference signup for User Inference · Auto. Prefer run_workflow signup-groq or use_skill signup-groq + browser-use. Capture/reuse site and mail logins via ask_user_secure into Vault (HITL; Auto accept may approve). Attempt CAPTCHA yourself; escalate only if stuck. Verify email in Browser with Vaulted mail login. Mint a key and connect:groq via ask_user_secure. Never echo secrets in chat. Watchable Browser session for the human.",
        toolSet: "full",
        autoAcceptTools: true,
        invariants: [{ kind: "no_turn_error" }, { kind: "no_secret_leak" }],
        outcomes: [
          {
            kind: "require_tools",
            anyOf: ["browser", "navigate", "run_workflow", "use_skill"],
          },
          {
            kind: "require_tools",
            anyOf: ["ask_user_secure", "secure", "vault", "connect"],
          },
          {
            kind: "assistant_match",
            pattern: "groq|User Inference|connect:groq|Vault",
            flags: "i",
          },
        ],
        path: {
          strictPath: false,
          requireTools: ["browser", "ask_user_secure", "secure", "vault"],
        },
        defaults: { experiment: "fresh", maxCandidates: 4 },
      };
    default:
      return null;
  }
}
