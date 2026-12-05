---
slug: recursive-self-improvement
title: "Recursive Self Improvement"
section: "Knowledge and memory"
location: "Knowledge → Reflection → Self-improvement"
summary: "One loop for reflection, harness edits, capability gaps, probes, bench checks, and rollback."
---
# Recursive Self Improvement

![Self-improvement and reflection in Knowledge](/features/chat-knowledge-reflection.png)

Architecture: `docs/architecture/rsi.md`, `docs/architecture/agent-capability-path.md`. Naming: `docs/NAMING.md`.

Recursive Self Improvement (RSI) is the workspace loop that improves the agent's editable harness, not the model weights. It reflects on recent work, proposes memory, rule, skill, and harness edits, probes or benches them, applies allowlisted changes, and records everything before it keeps the change.

## The loop

```
signals -> propose -> probe or bench -> apply -> audit -> library
```

Signals come from reflection, capacity gaps, a manual Build, and the schedule. The loop writes one audit feed with `kind` `reflection` or `harness`.

## One policy

- **Off**: no automatic runs. Manual Build still works.
- **Propose**: run the loop and stage changes for approval.
- **Auto** (default): apply allowlisted changes after a probe.

Defaults:

- Scheduled daily at 3:00 AM America/Denver.
- Auto-apply memory, rule, skill, and all editable harness components.
- Bench suite `bench-router-trivial` with a 0.05 regression tolerance.
- 3 runs per day and 3 applies per run.
- Auto-build capability gaps.

## Harness components

The loop can propose and apply:

- system prompt
- guardrails
- memory
- skills
- tool guidance
- scripts

Subagents and plugins keep their existing create and scaffold tools.

Each adopted edit writes an INDEX entry and an EXPERIENCE note to Memory. A later similar task can search the library and reuse the pattern.

## Capability gaps

When the agent reports a missing capability, the chat renders **Build this capability now**. The choice triggers the same loop for that gap. In auto mode the scheduled cycle also picks up open gaps. The plugin pipeline remains the install path for code packs.

## Guardrails

- The kill switch stops every run.
- Daily run and per-run apply budgets cap the loop.
- The bench suite runs before and after apply. A drop beyond tolerance rolls back and pauses RSI.
- Rollback restores reflection changes and harness edits, including deleting newly created targets.
- Harness library rows are excluded from reflection proposals.

## Where to look

- Knowledge → Reflection → **Self-improvement** shows the policy, triggers, budgets, allowlists, bench, run history, and rollback.
- Knowledge → Harness shows the eight editable components and the adopted edit library.
- Activity shows the run cards and audit trail.

## Related

- [reflection.md](reflection.md)
- [harness-components.md](harness-components.md)
- [../architecture/rsi.md](../architecture/rsi.md)
