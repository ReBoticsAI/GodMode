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
- Feature: [reflection.md](../features/reflection.md), [recursive-self-improvement.md](../features/recursive-self-improvement.md)
