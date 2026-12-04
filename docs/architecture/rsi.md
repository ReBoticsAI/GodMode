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
- `maxRunsPerDay` and `maxApplyPerRun` cap every cycle; the budget counts completed, partial, and error runs.
- Every run writes `ai_rsi_runs` with status, counts, summary, error, and applied changes.
- `rollbackRsiRun` restores the previous memory, rule, or skill state for auto-applied changes.
- Capability gaps write `ai_rsi_capability_gaps`; when the GitHub App is configured and `fileCapabilityIssues` is on, the gap is filed as an `agent-reported` issue.

Bench step: set `benchSuiteId` to a suite such as `bench-router-trivial`. Auto mode runs the suite before reflection and again after applying changes, then records `beforeAvg`, `afterAvg`, and `delta`. A drop larger than `benchRegressionTolerance` (default 0.05) rolls back the applied changes and pauses RSI by setting the kill switch. A bench error is recorded in the run summary and does not corrupt the reflection step.

Scheduling: `schedule.enabled` with a cron and timezone schedules the loop through `ReflectionService.reload()`. Changing autonomy settings reloads the scheduler.

Current auto apply covers new pending memories, rules, and skills, plus memory, rule, and skill update proposals. Update proposals snapshot the previous content and restore it on rollback.

Inference fallback: when the local LLM server is not ready, reflection uses the same provider backend as chat with Auto routing. Non-admin workspaces use **User Inference · Auto**; admin/operator workspaces use **GodMode Inference · Auto**. This is reflected in the run audit as a normal run, and provider errors are recorded as run errors. A missing Auto route still produces an audited error. Cloud reflection is bounded to 120 seconds, and any `running` row older than five minutes is reconciled to an audited `Run interrupted` error on the next read or run.

Model selection: `modelId` stores a catalog model chosen from the same picker as chat. `null` keeps Auto and the local-first behavior. A pinned provider model uses the Intelligence model config even when a local model is running; a pinned local model must be the running local model or the run records a clear error. Selecting a model in the Reflection panel also updates the Intelligence chat model.

API: kernel `RsiAutonomy` (get/update, `run_cycle`), `RsiRun` (list/get, `rollback`), and `RsiCapabilityGap` (list/get/create). Legacy GET routes remain for compatibility; mutation routes are kernel actions. UI lives with Reflection in the agent drawer.
