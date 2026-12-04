---
slug: recursive-self-improvement
title: "Recursive Self Improvement"
section: "Knowledge and memory"
location: "Knowledge → Reflection → RSI autonomy"
summary: "Bench, reflect, apply allowlisted harness edits, and roll back on regression."
---
# Recursive Self Improvement

![RSI autonomy and reflection in Knowledge](/features/chat-knowledge-reflection.png)

Architecture: `docs/architecture/rsi.md`, `docs/architecture/agent-capability-path.md`. Naming: `docs/NAMING.md`.

Recursive Self Improvement (RSI) is the workspace loop that improves the agent's editable harness, not the model weights. It benches or dogfoods the agent, reflects on the results, applies allowlisted changes, and re-checks the bench before the change stays.

## The loop

```
bench or dogfood -> mission score -> Reflection proposals -> allowlisted apply -> re-bench
```

- **Off**: no automatic runs.
- **Propose**: run reflection and stage changes for approval. This is the default.
- **Auto**: apply allowlisted memory, rule, and skill changes within the budget.

Every run writes an `RsiRun` audit row with the mode, trigger, status, counts, summary, error, and applied changes. Capability gaps write the RSI gap ledger and can file an issue when the GitHub App is configured.

## Guardrails

- The kill switch stops the loop immediately.
- Daily run and per-run apply budgets cap the loop.
- The bench suite runs before reflection and again after applying changes. A drop beyond the regression tolerance rolls back the applied changes and pauses RSI.
- Rollback restores the previous memory, rule, or skill state.
- The reflection model uses the same catalog and picker as chat. Auto keeps the local-first behavior.

## Propose, probe, compose

The Harness2 loop handles a capability gap with a bounded set of candidates:

1. **Propose** one to three editable harness edits.
2. **Probe** each candidate against the blocked task with a deterministic smoke check.
3. **Compose** the best supported edit, then adopt it through the existing harness edit paths.

Adopted changes are written to the harness library as an INDEX entry and an EXPERIENCE note. A later similar task can search the library and reuse the pattern instead of reinventing it.

## Chat path

When the agent reports a missing capability, the chat renders **Build this capability now**. The choice runs the harness loop, adopts the supported edit, and opens Knowledge so the change is visible. The plugin pipeline remains the install path for code packs.

## Where to look

- Knowledge → Reflection shows the last runs, the policy, the kill switch, the bench suite, and the rollback control.
- Knowledge → Harness shows the eight editable components and the adopted edit library.
- Activity shows the run cards and audit trail.

## Related

- [reflection.md](reflection.md)
- [harness-components.md](harness-components.md)
- [../architecture/rsi.md](../architecture/rsi.md)
