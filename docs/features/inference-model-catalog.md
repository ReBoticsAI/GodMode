---
slug: inference-model-catalog
title: "Inference model catalog"
section: "Platform and agents"
location: "Directory → Admin → GodMode Inference → Models"
summary: "Probe proves which models Admin keys can see. models.dev enriches context, pricing, and capabilities. Official docs stay linked in Wiki."
---
# Inference model catalog

Architecture: `docs/architecture/inference-router.md`, `docs/architecture/harness-profiles.md`. Naming: `docs/NAMING.md`.

Admin → GodMode Inference → **Models** tracks every model returned by a live Probe, enriched from [models.dev](https://models.dev/).

## Precedence

1. **Probe** (`GET …/models` with the Admin supply key): availability truth for ids the provider lists. Rows exist after a successful Probe (or a persisted snapshot from one).
2. **models.dev** (`https://models.dev/api.json`, cached 24h): context / max output, $/M pricing, tool / reasoning / structured flags, release date, provider doc URL. Also unions in `$0` / `$0` models that Probe omitted (Z.AI free Flash ids are a known case).
3. **Official provider docs** (`docsUrl` on the free-provider registry): linked from the Models table and this Wiki. Not scraped into GodMode as a second database.

Probe context length wins when the provider returns it. Free badges prefer the Probe pricing signal. When Probe leaves free unknown, models.dev `$0` / `$0` list prices mark free (and any positive price marks paid). Seed free-tier catalogs are only a fallback for hosts whose list prices stay non-zero on free credit tiers (for example Groq).

## Columns

| Column | Source |
| --- | --- |
| Provider / Model | Probe |
| Free | Probe free signal, else models.dev `$0` pricing; docs-only free rows use source `models_dev` |
| Context / Max out | Probe context, else models.dev limits |
| Tools / Reasoning | models.dev, with Probe capability heuristics as fallback for tools |
| $/M in / out | models.dev |
| RPM / TPM rem | Last Probe rate-limit response headers (account-level) |
| Source | `probe` or `both` |
| Probed | Last successful Probe timestamp |

## How to refresh

1. **Probe** or **Probe connected**: hits provider APIs, upserts Cloud SQLite snapshots, re-enriches from the models.dev cache.
2. **Sync catalog**: force-refreshes models.dev and re-enriches the last Probe snapshots without calling providers.

## Provider docs (Wave A)

Verify limits and pricing on the provider site. Use Probe to confirm the model id still appears for your Admin key.

| Provider | Official docs |
| --- | --- |
| OpenRouter | https://openrouter.ai/docs/models |
| Groq | https://console.groq.com/docs/models |
| Google AI / Gemini | https://ai.google.dev/gemini-api/docs/models |
| OpenCode | https://opencode.ai/docs/console/api/ (one key; Probe unions Models + Go catalogs) |
| Cerebras | https://inference-docs.cerebras.ai/models/overview |
| SambaNova | https://docs.sambanova.ai/cloud/docs/get-started/supported-models |
| Mistral | https://docs.mistral.ai/getting-started/models/ |
| NVIDIA NIM | https://docs.api.nvidia.com/nim/reference/llm-apis |
| Cloudflare Workers AI | https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/ (Admin key format `accountId:apiToken`) |
| Cohere | https://docs.cohere.com/docs/models |
| HuggingFace Router | https://huggingface.co/docs/api-inference/en/index |
| Ollama Cloud | https://docs.ollama.com/cloud |
| Together | https://docs.together.ai/docs/serverless-models |
| Fireworks | https://docs.fireworks.ai/models/overview |
| DeepSeek | https://api-docs.deepseek.com/quick_start/pricing |
| Z.AI | https://docs.z.ai/guides/overview/pricing |
| Qwen / DashScope | https://www.alibabacloud.com/help/en/model-studio/models |

## Agent notes

- Prefer Probe + Sync over inventing model ids or prices.
- Do not treat models.dev prices as invoices; they are catalog estimates.
- Per-turn agent request logging is separate (not this catalog).
