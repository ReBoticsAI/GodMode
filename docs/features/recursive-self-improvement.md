---
slug: recursive-self-improvement
title: "Recursive Self Improvement"
section: "Platform and agents"
location: "Directory → Digital You / Intelligence → Benchmarks · Reflection"
summary: "Benchmarks and dogfood feed routing priors and Reflection proposals. You approve memory, rules, and skills before they merge."
---
# Recursive Self Improvement

![recursive-self-improvement in GodMode](/features/recursive-self-improvement.png)


**Recursive Self Improvement (RSI)** is GodMode’s closed loop for getting better at running itself: run suites → score → update routing priors and draft knowledge → **you approve** → agents and Auto improve.

Architecture: `docs/architecture/rsi.md`. Naming: `docs/NAMING.md`.

## What it touches

| Piece | Role |
|-------|------|
| Benchmarks / dogfood | Mission suites against agents and CLI harnesses |
| Inference Router | Skill priors and roster ranking from scores |
| Reflection | Queued memory / rule / skill proposals |
| Memory, Skills, Rules | Approved knowledge that shapes later turns |

## Where to find it

- Directory → **Digital You** or **Intelligence** → Benchmarks
- Agent drawer → Context → Reflection ([[reflection]], [[memory]], [[skills]], [[rules]])
- Inference detail: [[godmode-inference]]

## Guardrail

Proposals do not silently merge. Approve or reject Reflection items before they become durable knowledge.
