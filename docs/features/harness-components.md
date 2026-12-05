---
slug: harness-components
title: "Harness components"
location: "Directory → agent drawer → Context → Knowledge → Harness"
summary: "Eight Harness2-inspired editable surfaces for Intelligence: prompt, guardrails, memory, skills, tool guidance, scripts, subagents, plugins."
---

# Harness components

Part of epic [#862](https://github.com/ReBoticsAI/GodMode/issues/862) / [#863](https://github.com/ReBoticsAI/GodMode/issues/863).

Intelligence (and later other agents) expose eight editable harness components. The model stays frozen. You improve behavior by editing these surfaces with evidence and approvals.

| Id | Surface |
|----|---------|
| `system_prompt` | Agent system prompt |
| `guardrails` | Rules + confirm/auto policy |
| `memory` | Durable memories |
| `skills` | Skills index / `use_skill` |
| `tool_guidance` | Free-form notes under capabilities |
| `scripts` | Playbook skills + workflows |
| `subagents` | Peer agents / delegate tools |
| `middleware_plugins` | Plugin pipeline |

## How to use

- Knowledge → **Harness** lists the map with deep-links into Rules, Skills, Memory, Tools, Reflection.
- Agent tools: `list_harness_components`, `read_harness_component`, `propose_harness_edit`.
- HTTP: `GET /api/ai/agents/:id/harness-components` (+ `/:componentId`, `POST …/propose`).

`system_prompt` and `tool_guidance` apply directly. Rules, skills, memory, and scripts stage Reflection proposals. In the self-improvement loop, an allowlisted component that passes the coverage probe is applied automatically and recorded in the same `ai_rsi_runs` audit feed with `kind='harness'`. Subagents and plugins keep their existing create/scaffold tools.

Platform early/late harness blocks and model harness profiles remain code-owned (see [[harness-profiles]], [[model-harness-profiles]]).

Follow-ons: Propose / Probe / Compose (#864), INDEX + EXPERIENCE (#865), Chat build-that UX (#866).
