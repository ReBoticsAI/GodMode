# Onboarding

Each **workspace (tenant)** runs the **FirstRunWizard** on first use until that workspace marks an LLM as ready (or you choose the cloud/Vault path). Completing onboarding for one account does **not** dismiss it for others. That matters for multi-user hubs.

![Home after onboarding](assets/readme/hero-home.png)

## When the wizard shows

The web client calls `GET /api/onboarding/status` after the user is authenticated and past SaaS gates (email verified; platform admins also need MFA). The wizard opens when both `completed` and `llmReady` are false for the **active tenant**.

On SaaS, unverified users cannot call product APIs (`403 EMAIL_NOT_VERIFIED`). The client waits until email verification succeeds, then re-checks status. A hard refresh after verify also re-runs the gate.

Flags live in the tenant SQLite `ai_settings` table (`onboarding.completed`, `onboarding.llm_ready`). Browser `localStorage` is updated when the wizard finishes but is **not** the source of truth for showing it.

On multi-tenant hubs, a process-wide `CURSOR_API_KEY` does **not** mark every workspace `llmReady`. Only a Platform Vault Cursor key (or an explicit `onboarding.llm_ready` flag) does.

## Steps

### Self-host / desktop / private hub

1. **Welcome**: overview of Intelligence and workspace areas.
2. **Choose your LLM**: llama.cpp is the primary local stack (pick a GGUF model when present). Ollama and LM Studio are additional options. Open Vault → Inference for cloud keys, or continue after starting a local model.
3. **Connect Exa (optional)**: explain web search / fetch for agents; Open Vault → Inference → Search. Continue without requiring Exa.
4. **Ready**: Get started opens Chat (Intelligence panel) and Marketplace starter packs remain available anytime.

### GodMode Cloud (`INSTALLATION_SURFACE=saas`)

1. **Welcome**: same overview.
2. **Connect your LLM**: explain subscription (use your plan, for example Cursor) vs metered Platform API keys. Status badge; Continue gated on `llmReady`. Open Vault → `/vault?tab=inference`. Skip for now remains available.
3. **Connect Exa (optional)**: explain Exa for agent web_search / fetch_url; Open Vault → `/vault?tab=search`. Continue without requiring Exa; optional Connected badge when `exa_api_key` is present.
4. **Ready**: Get started runs `completeOnboarding`, navigates Home, and opens the Intelligence chat panel.

Soft-dismiss (Open Vault) pauses the wizard so Vault is usable. Leaving Vault while onboarding is incomplete brings the wizard back and refreshes LLM / Exa status so badges are not stale.

Full Vault Connect cards stay in Vault (not embedded in the wizard). Vault hub IA and further connect migrations are tracked separately.

## Backend

- `GET /api/onboarding/status`: `{ completed, llmReady, llmStatus, cursorConnected }` for the active workspace
- `GET /api/onboarding/detect`: local models + Ollama probe (self-host; unused on Cloud UI path)
- ObjectType actions on `TenantOnboardingConfig`: `mark_llm_ready`, `complete`

Local single-user installs that previously stored flags in `platform_meta` are migrated once into the active tenant DB. **Hub mode never migrates** platform flags so every new workspace gets the wizard.

## Reset wizard for a workspace (ops)

Without deleting the account, clear tenant settings (SQL against that tenant DB):

```sql
DELETE FROM ai_settings WHERE key IN ('onboarding.completed', 'onboarding.llm_ready');
```

Then hard-refresh the app while signed into that workspace. If the tenant already stored a Vault Cursor key, remove or leave it: Vault keys still count as `llmReady` on hubs.

## Models directory

Place `.gguf` files in directories listed by `LLAMA_MODEL_DIRS` (semicolon-separated on Windows). Defaults include `~/llama.cpp/models` and `~/Downloads`.

For a tested Gemma 4 26B + 16 GB GPU profile, Docker hub + host `llama-server`, and `LLAMA_EXTERNAL` attach mode, see [LOCAL_LLM.md](./LOCAL_LLM.md).

## Optional Tailscale

After LLM setup, enable federation under **Shared → Network** if you plan to share across homes. See [SHARED_FEDERATION.md](./SHARED_FEDERATION.md).

Full walkthrough: [VERIFICATION.md](./VERIFICATION.md)

## The Graph (first land)

First land (Local + Cloud) opens **The Graph**: **You** ↔ Intelligence, with Chat bubbles left of the spine and **Hub** on the right fanning independently to **Support**, **Shared**, **Marketplace**, and **Workspaces**. Marketplace shows Official at full depth by default (Community / Local / Installed / Sell collapsed). Expand **Workspaces** for Personal (default full depth) / Project / Family. **Vault** holds secrets and Bank → Wallet. Structure, Knowledge, Automations, and Calendar fan directly off You and each agent. Click **You** for Information (Auth, Cloud, LLM keys) plus Kernel and Coding canvas tabs. Contacts, DMs, and Channels live in the Chat window. Unlock hubs are not on the map (see [SQLITE_UNIVERSE.md](./SQLITE_UNIVERSE.md)).

Nodes with open **missions** show an attention dot. Completing a mission awards connection-weighted points once; the global leaderboard lives on GodMode Cloud (see [GRAPH_MISSIONS.md](./GRAPH_MISSIONS.md)).

Click **You** to finish signup / open profile. Target storage is one SQLite file per actor/surface; until migrated, Bridge still uses legacy planes in [multi-tenant-model.md](./multi-tenant-model.md).

Route: `GET /api/graph/projection?focusType=architecture`.

### First-land journey (acceptance)

1. Land / open GodMode → The Graph (You → Intelligence spine).
2. Click Intelligence → Information; click Intelligence Chat bubble → Chat.
3. Expand Workspaces for Personal / Project Agents; explore Vaults and owner surfaces.
4. Click You → finish profile / signup.

## First-land Intelligence + GodMode Inference

**Product decision:** Two Auto planes, never pooled. One Auto router engine; two key stores.

1. **GodMode Inference · Auto** (`godmode/auto`): Admin platform onboarding supply (Admin/env keys + optional `LLAMA_EXTERNAL` local GGUF). Used so Intelligence can drive Browser signup into the user's own Vault. Burns GodMode Inference grants (welcome allowance, then packs / Cloud with Inference seats).
2. **User Inference · Auto** (`user/auto`): the caller's Platform Vault keys only. Free Inference (Groq, OpenRouter, Google AI, OpenCode, Together, Fireworks, plus Wave B seeds) and paid Supported keys (DeepSeek, Z.AI, Qwen). No platform grant burn; never uses Admin keys.

**Handoff:** Once a user has their own Vault Free/Paid Inference keys, GodMode Inference · Auto is disabled for that user. Admins may keep using both. Shared `LLAMA_EXTERNAL` alone does not trigger handoff.

**Onboarding (Intelligence):** confirm email → Browser Use signs up free providers under **HITL + Auto accept** (prefer Sign in with Google / SSO). Capture site/mail logins once via `ask_user_secure` into Agent Vault; with tool Auto accept the agent reuses them and continues without waiting. Attempt CAPTCHA first; escalate only if stuck. Verify email in Browser with Vaulted mail login. Paste keys into User Vault via `ask_user_secure` (`connect:…`). Never echo secrets in transcript. OpenCode Zen is retired; use Console and Go.

Both Autos use **Systems‑1** (EmbeddingGemma 2 on `:8082`) for band, thinking, **toolSet packs**, and rosterFit model pick, with Friend heuristics as the fail-open floor. Auto advertises only the pack’s tools plus `request_tools` (mid-turn expand, capped). Harness profiles apply after the roster model is chosen. Knowledge RAG shares the same embedder. Optional LLM band raise needs `GODMODE_ROUTER_LLM_CLASSIFIER=1`. Admin **Sync roster from catalog** after Probe feeds free models into Auto. Other providers remain Advanced BYOK. Local models stay first-class (pinned GGUF or Auto local supply).

Platform Admin supply keys never appear as user Vault connections and are never mixed into User Inference · Auto. The free-provider **catalog** is shared; the **API keys** are not.

On Local and Cloud app origins, first visit lands on The Graph. Opening Intelligence seeds a greeting from `POST /api/trial-inference/ensure`.

Background ensure flow:

1. Soft visitor cookie + hashed IP heuristics (not a fake login).
2. Prefer GodMode Inference · Auto (`godmode/auto`) for first-key / onboarding guide when platform supply is configured. For Cloud-scale Browser Use dogfood, put **Groq** on Admin supply (high free RPD), not only local Gemma.
3. Run `fill-user-inference` (or `signup-groq` then `signup-opencode-console`): user Vault Free Inference starts with Groq, then OpenCode Console Big Pickle, then Google / OpenRouter. Switch chat to User Inference · Auto (`user/auto`).
4. Optional legacy OpenRouter Management API / platform shared paths only when listed in `TRIAL_PROVISION_ORDER`.
5. Supported / paid BYOK: Vault → Inference → Supported. Full list: Advanced API keys (Free Inference section first).
6. Buy more platform credit: Vault → Inference → GodMode Inference (`/platform-vault?vault=inference&sub=godmode`).

**Primary CTAs:** Continue on GodMode Inference. When the free allowance runs out, buy a prepaid pack (`payGodModePath`) or subscribe to Cloud with Inference.

**Convert paths (deployment-aware):**

- **GodMode Cloud (SaaS):** keep a Cloud seat (BYOK) or Cloud with Inference (included credit), then top up with packs if needed. Exhausted chat and welcome CTAs say so; optional Account / seat link.
- **GodMode Local / hub:** buy GodMode Inference for this install, or connect Supported BYOK / a local model.

**Secondary CTAs:** Connect Supported BYOK or use Local models.

**Admin spend:** Admin → GodMode Inference lists recent grants (spent vs budget, mechanism, masked minted key metadata), sets default trial / mint budget (also used as OpenRouter Management mint `limit`), can create complimentary Inference credit for a user id, and can revoke a grant so managed Auto hard-stops. The same tab shows Auto router roster health, per-provider quota ledger, and recent Auto decisions. Admin → Users can also grant complimentary Inference credit. For Management API mints, revoke also deletes the provider key and clears Vault when possible. Platform supply keys stay on the same tab.

Ops: configure Admin → GodMode Inference keys and default trial / mint budget. Stripe uses the same GodMode Cloud billing keys (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`) and Checkout as seats. Pack price IDs: `STRIPE_GODMODE_INFERENCE_PRICE_PACK_5` … `_100`. Cloud with Inference: `STRIPE_SAAS_PRICE_MONTHLY_INFERENCE` / `_PLUS` / `_PRO` and yearly counterparts. Webhooks demux on `/api/saas/stripe/webhook` (metadata `godmode_inference=1` for packs; SaaS plan id for bundles); `/api/godmode-inference/stripe/webhook` is an alias for local hubs.

See [MARKETPLACE.md](./MARKETPLACE.md#godmode-inference-supply-vision) for longer-term supply vision.
