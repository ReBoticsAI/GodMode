# Systems‑1 Prompt Router

Marketing name: **Systems‑1 Prompt Router**. Internal: Systems‑1 Auto router, `system-one`, toolSet packs, rosterFit.

See [NAMING.md](../NAMING.md). Feature: [godmode-inference.md](../features/godmode-inference.md).

## Purpose

Before the first LLM call, a local **EmbeddingGemma** pass labels the turn: `band`, `thinking`, `toolPolicy`, soft caps, **toolSet** pack, and **rosterFit** against enabled roster blurbs. Fail-open to heuristics if embeds are unavailable.

## Flow

```mermaid
flowchart LR
  Facts[Hard_facts]
  Gemma[EmbeddingGemma_S1]
  Pack[toolSet_pack]
  Fit[rosterFit]
  Select[InferenceRouter_select]
  Facts --> Gemma
  Gemma --> Pack
  Gemma --> Fit
  Pack --> Select
  Fit --> Select
```

## Key paths

- `apps/bridge/src/services/inference-router/system-one.ts`
- `tool-packs.ts`, `decision-knobs.ts`, `embed-enrich.ts`
- Fixtures: `inference-router/__tests__/router-fixtures.test.ts`
