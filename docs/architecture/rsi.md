# Recursive Self Improvement (RSI)

Marketing name: **Recursive Self Improvement (RSI)**. Internal: reflection, harness loop, dogfood, bench-tuning.

## Purpose

One improvement loop for the agent's editable harness, not the model weights:

```mermaid
flowchart LR
  Signals[Reflection, gaps, manual Build, schedule]
  Loop[Improvement loop]
  Probe[Probe or bench]
  Apply[Apply allowlisted changes]
  Audit[ai_rsi_runs]
  Library[Memory library]
  Signals --> Loop --> Probe --> Apply --> Audit
  Apply --> Library
  Library --> Loop
```

The loop covers memory, rules, skills, and the editable harness components: system prompt, guardrails, tool guidance, scripts, and the knowledge surfaces behind memory and skills.

## Key paths

- `rsi-autonomy.ts`: policy, runs, capability gaps, reflection apply, rollback, gap processing.
- `harness-loop.ts`: harness candidate probe, adoption, and library writes.
- `reflection-runner.ts` and `reflection-proposals.ts`: reflection proposals and approval.
- `harness-components.ts`: eight component catalog and edit paths.
- Feature: [recursive-self-improvement.md](../features/recursive-self-improvement.md), [harness-components.md](../features/harness-components.md).

## One policy

RSI has one workspace policy in `ai_settings.rsi.autonomy`:

- `off`: no automatic runs. Manual Build still works.
- `propose`: run the loop and stage changes for approval.
- `auto` (default): run the loop and apply allowlisted changes after a probe. This is the default.

Defaults:

| Setting | Value |
|---------|-------|
| mode | `auto` |
| schedule | enabled, `0 3 * * *`, America/Denver |
| allow kinds | memory, rule, skill |
| allow harness components | system prompt, guardrails, memory, skills, tool guidance, scripts |
| auto-build gaps | on |
| bench suite | `bench-router-trivial` |
| max runs per day | 3 |
| max applies per run | 3 |
| regression tolerance | 0.05 |

## One audit feed

Every run writes `ai_rsi_runs` with:

- `kind`: `reflection` or `harness`
- `source`: `scheduled`, `manual`, `chat-build`, or `gap`
- `mode`, `trigger`, `status`, counts, summary, error, rollback time
- `summary.changes` for applied harness edits and staged proposal changes

The UI shows both kinds in one run list.

## Probe and apply

- Harness candidates use a deterministic task-coverage probe.
- Knowledge and routing changes use the bench suite before and after apply.
- In auto mode, an allowlisted candidate that passes is applied and recorded. A candidate that does not pass is kept or staged.
- If the post-apply bench drops beyond the tolerance, the loop rolls back the applied changes and turns on the kill switch.
- Adopted harness edits write INDEX and EXPERIENCE rows to Memory.

## Capability gaps

A missing tool or surface records a row in `ai_rsi_capability_gaps`. In auto mode the scheduled cycle picks up open gaps and runs the same harness loop. The chat **Build this capability now** choice triggers the loop immediately for that gap. The plugin pipeline remains the install path for code packs.

## Guardrails

- The kill switch stops every run, including manual harness builds.
- Daily run and per-run apply budgets cap both loops.
- Rollback restores reflection changes and harness edits, including deleting newly created targets.
- Harness library rows are excluded from reflection proposals.
- The reflection model uses the same catalog and picker as chat.

## Scheduling

`schedule.enabled` with a cron and timezone schedules the loop through `ReflectionService.reload()`. Changing policy reloads the scheduler.

## API

Kernel `RsiAutonomy` (get/update, `run_cycle`, `run_harness_loop`), `RsiRun` (list/get, `rollback`), and `RsiCapabilityGap` (list/get/create). Legacy GET routes remain for compatibility. UI lives in Knowledge with Reflection.
