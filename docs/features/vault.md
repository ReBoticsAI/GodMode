---
slug: vault
title: "Vault"
section: "Productivity"
location: "Directory → Vault"
summary: "One vault for cloud seats, subscriptions, connections, wallets, marketplace, and secrets. Agent secrets stay in agent context. Storage lives in Settings → Storage."
---
# Vault

![Vault screen in GodMode](/features/vault.png)

Architecture: `docs/architecture/auth-tenancy.md`, `docs/architecture/inference-router.md`. Naming: `docs/NAMING.md`.

Vault is the single user-facing home for account and personal connects, wallets and accounts, marketplace payouts, and free-form secrets. An agent's scoped secret tab in the drawer opens that agent's private secrets. Cloud seats, LLM subscriptions, API keys, and Exa use the account scope (`owner_kind=platform`) on the account User DB and are shared across that account's workspaces. GitHub Connect and personal free-form secrets use the user scope (`owner_kind=user`). Agent secrets use `owner_kind=agent` in workspace context. Database usage and workspace export live under Settings → Storage.

## Scopes

| Scope | Storage | Contents |
|-------|---------|----------|
| Account (`platform`) | User DB | GodMode Cloud seats, LLM subscriptions, API keys, Exa / search, free-form account secrets |
| User (`user`) | User DB for GitHub Connect, workspace DB for free-form secrets | GitHub Connect, personal secrets |
| Agent (`agent`) | Workspace DB | Secrets and Wallets & Accounts for one agent (no Inference UI) |

There is no owner Select picker. The user-facing Vault surface shows the account and user scopes that belong to the signed-in account. Agent secrets open only from an agent's scoped context.

### Resolve order (LLM / Exa)

When an agent runs:

1. That agent's scoped secrets (if a matching secret exists)
2. Workspace platform override (optional project-specific key on the active workspace DB)
3. Account scope on the User DB (shared across that user's workspaces)

User-scope credentials (`owner_kind=user`) are never used as LLM or Exa fallback. Env vars (for example `OPENAI_API_KEY`) still win when set. Chat model picker behavior is unchanged. Inference Connect cards (Subscriptions, API Keys, Search) use the account scope.

Doctrine: do **not** pool consumer subscription tokens across different Cloud users. Same-user multi-workspace sharing through the account scope is intentional. Keys are not stored in the host control-plane `Cloud.sqlite`.

## Vault tabs (`/vault`)

### GodMode Cloud

GodMode Cloud seat billing (Stripe Customer Portal). Shown only on SaaS hosts.

Provider LLM subscriptions (for example Cursor) stay under Inference → Advanced subscriptions. They are not GodMode Cloud seats.

### Inference

Deep link: `/vault?tab=inference&sub=godmode|supported|subscriptions|api-keys|search`.

#### Supported

Supported BYOK keys for DeepSeek, Z.AI, and Qwen feed User Inference · Auto. Free-tier keys under Advanced API keys also feed that pool. GodMode Inference · Auto is separate onboarding supply and is never pooled with personal keys.

#### Advanced subscriptions

Use your plan (billed by the provider):

| Provider | Secret id | Harness profile | Docs |
|----------|-----------|-----------------|------|
| Cursor | `cursor-api-key` | `cursor-*` family | Cursor subscription |
| Z.AI GLM Coding Plan | `zai-coding-api-key` | `zai-coding` | [Coding Plan](https://docs.z.ai/devpack/quick-start) |
| OpenCode Go | `opencode-go-api-key` | `opencode-go` | [OpenCode Go](https://opencode.ai/docs/go/) |
| DigitalOcean Inference | `digitalocean-inference-api-key` | `digitalocean-inference` | [Serverless Inference](https://docs.digitalocean.com/reference/api/reference/serverless-inference/) |
| Snowflake Cortex | `snowflake-cortex-api-key` (+ `snowflake-cortex-base-url`) | `snowflake-cortex` | [Cortex REST API](https://docs.snowflake.com/en/user-guide/snowflake-cortex/cortex-rest-api) |
| OpenCode Zen | `opencode-zen-api-key` | `opencode-zen` | [OpenCode Zen](https://opencode.ai/docs/zen/) |
| MiniMax Token Plan | `minimax-token-api-key` | `minimax-token` | [Token Plan](https://platform.minimax.io/docs/token-plan/other-tools) |
| Kimi Code | `kimi-code-api-key` | `kimi-code` | [Kimi Code](https://www.kimi.com/code/docs/en/) |
| Poe | `poe-api-key` | `poe` | [Poe API](https://creator.poe.com/docs/external-applications/openai-compatible-api) |

Z.AI Coding Plan uses the coding-only base URL (`https://api.z.ai/api/coding/paas/v4`), not general payg (`/api/paas/v4`). OpenCode Zen uses `https://opencode.ai/zen/v1` (detect Go `…/zen/go` before Zen). DigitalOcean Inference uses `https://inference.do-ai.run/v1` with a model access key (not account OAuth). Snowflake Cortex uses a PAT plus account URL normalized to `https://<account>.snowflakecomputing.com/api/v2/cortex/v1`. MiniMax Token Plan shares `https://api.minimax.io/v1` with payg but uses a distinct subscription secret id (`minimax-token-api-key`). Kimi Code uses `https://api.kimi.com/coding/v1` (not Moonshot payg). Poe uses `https://api.poe.com/v1` and spends the key owner's subscription points. Account-scope keys only. Do not pool consumer subscription tokens across different Cloud users.

Active #355 OAuth residual: GitHub Copilot, GitLab Duo, and xAI SuperGrok / X Premium. ChatGPT Codex OAuth is out of scope (grey ToS). Amazon Q / Kiro is deferred / later. See [Vault OAuth subscription providers](./vault-oauth-subscriptions.md).

#### Advanced API keys

Metered BYOK with named Connect cards:

| Provider | Secret id | Harness profile | Docs |
|----------|-----------|-----------------|------|
| OpenAI Platform | `openai-api-key` | `openai` | [Function calling](https://platform.openai.com/docs/guides/function-calling) |
| Anthropic Console | `anthropic-api-key` | `anthropic` | [Tool use](https://docs.anthropic.com/en/docs/agents-and-tools/tool-use/overview) |
| OpenRouter | `openrouter-api-key` | `openrouter-*` family (from model slug) | [OpenRouter](https://openrouter.ai/docs) |
| Groq | `groq-api-key` | `groq-*` family (from model id) | [Groq](https://console.groq.com/docs/openai-compatibility) |
| Together | `together-api-key` | `together-*` family (from model id) | [Together](https://docs.together.ai/docs/inference/openai-compatibility) |
| Fireworks | `fireworks-api-key` | `fireworks-*` family (from model id) | [Fireworks](https://docs.fireworks.ai/tools-sdks/openai-compatibility) |
| DeepSeek | `deepseek-api-key` | `deepseek-flash` / `deepseek-pro` / `deepseek-generic` | [DeepSeek](https://api-docs.deepseek.com/) |
| Google AI Studio | `google-ai-api-key` | `google-ai-flash` / `google-ai-pro` / `google-ai-generic` | [Gemini OpenAI compat](https://ai.google.dev/gemini-api/docs/api-key) |
| xAI Console | `xai-api-key` | `xai-grok` / `xai-generic` | [xAI docs](https://docs.x.ai/docs) |
| Z.AI Platform (payg) | `zai-api-key` | `zai-payg` | [Z.AI OpenAI compat](https://docs.z.ai/guides/develop/openai/python) |
| MiniMax (payg) | `minimax-api-key` | `minimax-payg` | [MiniMax OpenAI compat](https://platform.minimax.io/docs/api-reference/text-openai-api) |
| Custom OpenAI-compatible | `custom-openai-api-key` (+ `custom-openai-base-url`) | `custom-openai` | Any OpenAI-compatible `/v1` root |

#### Search

**Exa** Connect stores account-scope secret `exa_api_key`. No Intelligence harness Apply; Exa is for `web_search` and `fetch_url` only.

1. Sign up at [dashboard.exa.ai](https://dashboard.exa.ai) and create an API key.
2. Connect the key under Vault → Inference → Search → Exa.
3. If Exa blocks for exhausted credits, add credits or wait for the monthly free refresh at [Exa billing](https://dashboard.exa.ai/billing).

GodMode Cloud routes agent `web_search` and `fetch_url` through [Exa](https://exa.ai) so egress uses Exa's network instead of the shared VPS IP. Cloud requires **account BYOK** through Vault (no shared platform Exa key).

Self-host / local: Exa is optional. When `exa_api_key` is present on agent secrets or the account scope, web tools use Exa; otherwise they keep the DuckDuckGo / direct-fetch fallback.

See [[cursor-cloud]].

### Integrations

#### GitHub

The **Connect GitHub** card installs and authorizes the GitHub App used for Projects sync, git clone/push/PR, and Cloud sign-in when configured. The token is stored on that account's User database (`owner_kind=user`) and is shared across that user's workspaces. Intelligence uses this Connect token, not the host platform GitHub App.

### Wallets & Accounts

Moralis and PayPal **API credentials** for live sync, plus wallet and account connect flows (crypto wallets, exchanges, bank, PayPal, manual). Bank keeps the ledger view only.

Deep link: `/vault?tab=wallets`.

### Marketplace

Seller **Stripe Connect** for Community payouts. Marketplace → Sell links here for connect; ToS Accept and listing tools stay on Sell.

### All Secrets

Two free-form sections live here:

- **Account secrets**: `owner_kind=platform` on the account User DB, shared across workspaces.
- **Personal secrets**: `owner_kind=user`, kept with the account identity and never used for LLM or Exa resolution.

Prefer named Connect cards when one exists.

## Agent secrets

Open from the agent group in the Directory tree (scoped secret child row) or the Intelligence panel's agent secret tab. Optional deep link: `/vault?agent=<agentId>`.

Tabs:

- **Secrets**: free-form agent secrets (`owner_kind=agent`)
- **Wallets & Accounts**: wallet and account connects for that agent (`?tab=wallets`)

No Inference UI. Inference Connect lives on the user-facing Vault. There is no Select, GitHub, or Marketplace tab for agent context.

## Schema note

`ai_secrets.owner_kind` is `platform` | `user` | `agent`. On the **User** DB, Connect cards use `owner_kind=platform` for the account scope and GitHub Connect uses `owner_kind=user`. On a **Workspace** DB, `owner_kind=platform` is an optional override (or `agent` when `agent_id` is set). Name uniqueness is per `(owner_kind, agent_id)` within each file.

## Routes

- User: `/vault` (tabs: `?tab=cloud|inference|integrations|wallets|marketplace|secrets`; default `integrations`)
- Inference subtabs: `?tab=inference&sub=godmode|supported|subscriptions|api-keys|search`
- Agent: `/vault?agent=<id>` (tabs: `secrets|wallets`; default `secrets`)
- Storage: `/settings/platform?tab=storage` (usage + workspace data; see [[settings]])
- Legacy `/settings/vault?vault=…` redirects into `/vault`
- Legacy `/settings/platform?tab=vault&…` redirects into `/vault`
- Legacy surface ids `platform-vault`, `api-keys`, and `personal-vault` resolve to the unified Vault tabs
- Agent `?tab=inference` or `?tab=search` redirects to the user Vault
- `?tab=storage` on `/vault` redirects to Settings → Storage
- Legacy Bank `?tab=wallets|accounts` redirects to `/vault?tab=wallets`
