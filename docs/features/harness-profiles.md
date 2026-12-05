---
slug: harness-profiles
title: "Harness profiles"
section: "Platform and agents"
summary: "Transport-aware model harness matrix (backend × provider × family)."
---
# Harness profiles

Architecture: `docs/architecture/harness-profiles.md`. Naming: `docs/NAMING.md`.

GodMode tunes the **system around the model** (prompts, tool mode, sampling, deferred tools), not the weights. Same idea as [NVIDIA + LangChain harness engineering](https://blogs.nvidia.com/blog/nemotron-langchain-agents-open-stack/).

Resolution: `profile = f(backend, provider?, modelFamily?)`. Model id alone is never enough. Cursor Claude and Anthropic API Claude must not share a profile.

## Matrix (growing)

| Backend | Provider | Family hint | Profile id |
|---------|----------|-------------|------------|
| local | — | Gemma 4 GGUF | `gemma-4` |
| local | — | other | `generic-local` |
| cursor / cursor_cloud | — | auto | `cursor-auto` |
| cursor / cursor_cloud | — | composer* | `cursor-composer` |
| cursor / cursor_cloud | — | grok* | `cursor-grok` |
| cursor / cursor_cloud | — | other | `cursor` |
| provider | openai | * | `openai` |
| provider | anthropic | * | `anthropic` |
| provider | openai_compatible (OpenRouter) | `deepseek/*` | `openrouter-deepseek` |
| provider | openai_compatible (OpenRouter) | `z-ai/*` | `openrouter-glm` |
| provider | openai_compatible (OpenRouter) | `nvidia/nemotron*` | `openrouter-nemotron` |
| provider | openai_compatible (OpenRouter) | `minimax/*` | `openrouter-minimax` |
| provider | openai_compatible (OpenRouter) | `moonshotai/*` | `openrouter-kimi` |
| provider | openai_compatible (OpenRouter) | other (MiMo, Hy3, Step, Ling, …) | `openrouter-generic` |
| provider | openai_compatible (Groq) | `llama-*` / `meta-llama/llama-*` | `groq-llama` |
| provider | openai_compatible (Groq) | `openai/gpt-oss*` | `groq-gpt-oss` |
| provider | openai_compatible (Groq) | `qwen/*` | `groq-qwen` |
| provider | openai_compatible (Groq) | `moonshotai/*` | `groq-kimi` |
| provider | openai_compatible (Groq) | `groq/compound*` | `groq-compound` |
| provider | openai_compatible (Groq) | other | `groq-generic` |
| provider | openai_compatible (Together) | `meta-llama/*` | `together-llama` |
| provider | openai_compatible (Together) | `openai/gpt-oss*` | `together-gpt-oss` |
| provider | openai_compatible (Together) | `deepseek-ai/*` | `together-deepseek` |
| provider | openai_compatible (Together) | `qwen/*` | `together-qwen` |
| provider | openai_compatible (Together) | `moonshotai/*` | `together-kimi` |
| provider | openai_compatible (Together) | `minimaxai/*` | `together-minimax` |
| provider | openai_compatible (Together) | `zai-org/*` | `together-glm` |
| provider | openai_compatible (Together) | `nvidia/nemotron*` | `together-nemotron` |
| provider | openai_compatible (Together) | `google/gemma*` | `together-gemma` |
| provider | openai_compatible (Together) | other | `together-generic` |
| provider | openai_compatible (Fireworks) | `*llama*` | `fireworks-llama` |
| provider | openai_compatible (Fireworks) | `*gpt-oss*` | `fireworks-gpt-oss` |
| provider | openai_compatible (Fireworks) | `*deepseek*` | `fireworks-deepseek` |
| provider | openai_compatible (Fireworks) | `*qwen*` | `fireworks-qwen` |
| provider | openai_compatible (Fireworks) | `*kimi*` | `fireworks-kimi` |
| provider | openai_compatible (Fireworks) | `*minimax*` | `fireworks-minimax` |
| provider | openai_compatible (Fireworks) | `*glm*` | `fireworks-glm` |
| provider | openai_compatible (Fireworks) | `*nemotron*` | `fireworks-nemotron` |
| provider | openai_compatible (Fireworks) | `*gemma*` | `fireworks-gemma` |
| provider | openai_compatible (Fireworks) | other | `fireworks-generic` |
| provider | openai_compatible (DeepSeek) | `deepseek-v4-flash` | `deepseek-flash` |
| provider | openai_compatible (DeepSeek) | `deepseek-v4-pro` | `deepseek-pro` |
| provider | openai_compatible (DeepSeek) | other | `deepseek-generic` |
| provider | openai_compatible (Google AI) | `*flash*` | `google-ai-flash` |
| provider | openai_compatible (Google AI) | `*pro*` | `google-ai-pro` |
| provider | openai_compatible (Google AI) | other | `google-ai-generic` |
| provider | openai_compatible (xAI) | `*grok*` | `xai-grok` |
| provider | openai_compatible (xAI) | other | `xai-generic` |
| provider | openai_compatible (Z.AI payg) | * | `zai-payg` |
| provider | openai_compatible (MiniMax payg) | * | `minimax-payg` |
| provider | openai_compatible (MiniMax Token Plan) | * | `minimax-token` |
| provider | openai_compatible (custom) | * | `custom-openai` |
| provider | openai_compatible (OpenCode Go) | * | `opencode-go` |
| provider | openai_compatible (DigitalOcean Inference) | * | `digitalocean-inference` |
| provider | openai_compatible (Snowflake Cortex) | * | `snowflake-cortex` |
| provider | openai_compatible (OpenCode Zen) | * | `opencode-zen` |
| provider | openai_compatible (Z.AI Coding Plan) | * | `zai-coding` |
| provider | openai_compatible (Kimi Code) | * | `kimi-code` |
| provider | openai_compatible (Poe) | * | `poe` |
| remote | — | * | `remote` |

OpenRouter is a **transport**. Profile = `f(openrouter transport, modelFamily)` from the slug prefix. Direct OpenAI/Anthropic Console profiles stay distinct from OpenRouter-routed models. Catalog top-10 on the Vault card is pinned to a 2026-08-03 usage snapshot; custom slugs are allowed.

Groq is also a **transport**. Profile = `f(groq transport, modelFamily)`. GPT-OSS on Groq uses `groq-gpt-oss`, not the OpenAI Platform `openai` profile. Production chat catalog snapshot 2026-08-03; custom model ids allowed.

Together is also a **transport**. Profile = `f(together transport, modelFamily)`. Distinct from Groq/OpenRouter and from local `gemma-4`. Serverless chat catalog snapshot 2026-08-03; custom model ids allowed.

Fireworks is also a **transport**. Profile = `f(fireworks transport, modelFamily)` from the model slug leaf under `accounts/fireworks/models/`. Distinct from Together/Groq/OpenRouter for the same weights. Serverless chat catalog snapshot 2026-08-03; custom model ids allowed.

DeepSeek Platform is also a **transport**. Profile = `f(deepseek transport, modelFamily)`. Distinct from Fireworks/Together/OpenRouter DeepSeek routes. Catalog uses V4 ids (`deepseek-v4-flash`, `deepseek-v4-pro`); custom model ids allowed.

Google AI Studio is also a **transport**. Profile = `f(google_ai transport, modelFamily)` from Gemini model ids (`*flash*` / `*pro*` / generic). Uses the OpenAI-compatible Gemini endpoint. Not Vertex and not Gemini Advanced consumer login. Catalog snapshot 2026-08-03; custom model ids allowed.

xAI console is also a **transport**. Profile = `f(xai transport, modelFamily)` (`*grok*` / generic). Distinct from Cursor Grok and from SuperGrok / X Premium OAuth (#230). Catalog snapshot 2026-08-03; custom model ids allowed.

Z.AI Platform payg is also a **transport**. Profile = `zai-payg`. Uses general `/api/paas/v4` (not Coding Plan). Distinct from `zai-coding` and Fireworks/Together GLM hosting.

MiniMax payg is also a **transport**. Profile = `minimax-payg`. Uses `https://api.minimax.io/v1`. Distinct from Fireworks/Together/OpenRouter MiniMax routes and from Token Plan (`minimax-token`). Catalog snapshot 2026-08-03; custom model ids allowed.

MiniMax Token Plan is a **subscription transport**. Profile = `minimax-token`. Same host as payg; distinguish via transport / secret id (`minimax-token-api-key`), not URL alone.

Custom OpenAI-compatible is also a **transport**. Profile = `custom-openai`. User-supplied base URL + key (escape hatch). Prefer named provider cards when available.

OpenCode Go is a **subscription transport**. Profile = `opencode-go`. Uses `https://opencode.ai/zen/go/v1`. Distinct from OpenCode Zen and from Cursor.

DigitalOcean Inference is a **subscription-style transport** (model access key). Profile = `digitalocean-inference`. Uses `https://inference.do-ai.run/v1`. Distinct from DigitalOcean account OAuth.

Snowflake Cortex is a **subscription-style transport** (PAT + account URL). Profile = `snowflake-cortex`. Base normalizes to `https://<account>.snowflakecomputing.com/api/v2/cortex/v1`. Distinct from Snowflake browser OAuth.

OpenCode Zen is also a **subscription-style transport** (API key after signup). Profile = `opencode-zen`. Uses `https://opencode.ai/zen/v1`. Detect Go (`…/zen/go`) before Zen so URL prefixes do not collide. Prefer chat/completions-compatible model ids.

Z.AI GLM Coding Plan is a **subscription transport**. Profile = `zai-coding`. Uses coding-only base URL (not general Z.AI payg). Distinct from Fireworks/Together GLM hosting.

Kimi Code is a **subscription transport**. Profile = `kimi-code`. Uses `https://api.kimi.com/coding/v1`. Distinct from Moonshot/Kimi Open Platform payg and from OpenRouter/Groq/Together/Fireworks Kimi hosting.

Poe is a **subscription transport**. Profile = `poe`. Uses `https://api.poe.com/v1` and spends the key owner's Poe subscription compute points.

Source of truth: `apps/bridge/src/services/model-profiles/index.ts`. Vault Connect cards must land or update a row when a provider ships (Part of #232 / epic #321).
