# Recursive Self Improvement (RSI)

Marketing name: **Recursive Self Improvement (RSI)**. Internal: dogfood, bench-tuning, Reflection proposals.

## Purpose

Closed loop: benchmark / dogfood suites → mission scores and routing priors → Reflection proposals (memory, rules, skills) → human approve → better routing and agent behavior.

```mermaid
flowchart LR
  Bench[Dogfood_benchmarks]
  Score[Mission_scores]
  Tune[Bench_tuning]
  Refl[Reflection_proposals]
  Know[Memory_Skills_Rules]
  Bench --> Score --> Tune --> Refl --> Know
  Know --> Bench
```

## Key paths

- `dogfood-runner.ts`, `bench-tuning.ts`, `mission-score.ts`
- `rsi-autonomy.ts` (workspace policy, audit runs, rollback, capability gaps)
- Feature: [reflection.md](../features/reflection.md), [recursive-self-improvement.md](../features/recursive-self-improvement.md)

## Autonomy policy

RSI has a workspace policy stored in `ai_settings.rsi.autonomy`:

- `off`: no automatic runs.
- `propose` (default): run reflection and stage changes for approval.
- `auto`: run reflection and apply allowlisted changes, bounded by `maxApplyPerRun`.

Guardrails:

- `killSwitch` stops the loop immediately.
- `maxRunsPerDay` and `maxApplyPerRun` cap every cycle.
- Every run writes `ai_rsi_runs` with status, counts, summary, error, and applied changes.
- `rollbackRsiRun` restores the previous memory state for auto-applied changes.
- Capability gaps write `ai_rsi_capability_gaps`; when the GitHub App is configured and `fileCapabilityIssues` is on, the gap is filed as an `agent-reported` issue.

Current v1 auto applies **memory** changes only. Rules and skills remain staged until their activation path is enabled. The loop still requires the main LLM to be ready; a missing LLM produces an audited `error` run instead of a silent failure.

API: `GET/PATCH /api/ai/rsi/autonomy`, `GET /api/ai/rsi/runs`, `POST /api/ai/rsi/run`, `POST /api/ai/rsi/runs/:id/rollback`, `GET/POST /api/ai/rsi/capability-gaps`. UI lives with Reflection in the agent drawer.
