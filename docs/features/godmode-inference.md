---
slug: godmode-inference
title: "Inference Router"
section: "Platform and agents"
location: "Directory → Admin → GodMode Inference · Vault → Inference · Benchmarks under Digital You / Intelligence"
summary: "Inference Router supply across GodMode and User Auto planes, plus Systems‑1 Prompt Router for turn labels and toolSet packs."
---
# Inference Router

![Inference Router screen in GodMode](/features/godmode-inference.png)

Architecture: `docs/architecture/inference-router.md`, `docs/architecture/systems-1-prompt-router.md`. Naming: `docs/NAMING.md`.

Two **identical** free-provider catalogs. **Separate API key stores.** One **Inference Router** engine with `plane=platform` or `plane=user`.

## Planes

| Plane | Where | Keys | Who |
| --- | --- | --- | --- |
| GodMode Inference · Auto (`godmode/auto`) | Admin → GodMode Inference | `platform_meta` Admin supply | New users until Vault Inference is ready; **platform Admin is unlimited** (no trial/pack burn) |
| User Inference · Auto (`user/auto`) | Vault → Inference | Vault Free / Paid slots | That user |

Keys never cross planes. GodMode Inference exists so Intelligence can Browser-signup free providers into the user's Vault account scope.

## Handoff

When a user has their own Vault Free/Paid Inference keys, GodMode Inference · Auto is disabled for them. Admins stay exempt. Shared `LLAMA_EXTERNAL` alone does not trigger handoff.

**Platform Admin unlimited:** when `user.isAdmin` and Admin supply keys are configured, chat and dogfood skip the grant gate and do not burn trial/pack spend. `GET /godmode-inference/status` returns `grant.kind: "admin"` with `remainingUsd: null` (unlimited). Keys are still required.

## OpenCode

Use **OpenCode** (one Console API key). Probe unions the Models and Go `/models` catalogs. OpenCode Zen is retired for new Admin/User Auto surfaces. `opencode_go` remains dual-read only.

## Live provider probe (Admin)

Admin → GodMode Inference → **Probe** (per provider or Probe connected):

1. Calls the provider OpenAI-compatible `GET …/models` with the Admin supply key.
2. Parses **rate-limit response headers** (`x-ratelimit-*`, `retry-after`) when present.
3. Lists chat models with heuristic capabilities (tools / vision / long_context / chat).
4. Upserts the **Models** catalog snapshot (availability truth for Admin keys).

## Models table (Admin)

Admin → GodMode Inference → **Models**:

| Layer | Role |
| --- | --- |
| Probe `/models` | Rows exist only after a successful Probe (or persisted snapshot); free when the API prices at zero |
| models.dev `api.json` | Enrichment: context, max out, $/M, tools/reasoning, doc URL (24h cache); `$0`/`$0` fills Free when Probe left it unknown |
| Official `docsUrl` | Linked in UI and Wiki; not scraped as SoR |

**Sync catalog** refreshes models.dev and re-enriches last Probe snapshots without calling providers. See [Inference model catalog](inference-model-catalog.md).

## Systems‑1 Prompt Router

Auto routing uses the **Systems‑1 Prompt Router**: a local **EmbeddingGemma 2** loop on `:8082`, not a chat/completions classifier by default.

1. **Hard facts** (code): tools / images / history length, plane, connected keys, quota ledger (RPM/RPD/TPM), preference pin.
2. **Systems‑1 scores** (Gemma, parallel, ~250–400ms, fail-open): closed labels for `band`, `thinking`, `toolPolicy`, soft `needCaps`, plus **rosterFit** cosine against each enabled row’s short `blurb`.
3. **Filter + pick**: connected keys and quota caps, then rank by rosterFit + capability/cost; failover on 429/auth via existing ledger.

**Catalog → roster:** Admin **Sync roster from catalog** (`POST …/auto-router/roster/sync-from-catalog`) proposes `RosterEntry` drafts from Probe + models.dev (caps, capabilities, cost, free, distilled `blurb`). Merge preserves hand-edited ids and custom caps. After sync, newly connected free models appear in Auto rotation without editing `roster.ts`.

**Optional System‑2:** set `GODMODE_ROUTER_LLM_CLASSIFIER=1` to re-enable the chat LLM band raise. Off by default. Full provider docs stay in Wiki RAG, not the Auto hot path.

### Turn composer (Phase 1)

Systems‑1 also picks a **`toolSet` pack** (`none` / `light` / `browser` / `filesystem` / `git` / `coding` / `vault` / `full`). Auto turns advertise only that pack’s tool schemas plus **`request_tools`**. Mid-turn, the model can call `request_tools` (or emit a known registry name missing from the pack); the host expands schemas (cap 2 expansions / turn) and continues the same loop. Hallucinated names still get the usual unknown-tool correction.

Order: Systems‑1 pack + knobs → assemble prompt (compact when pack is light/none) → filter schemas to pack → roster pick → **harness profile** for the chosen model dialect → first HTTP call.

Harness **Profiles** apply after the roster model is chosen (existing family profiles such as `gemma-4`). Memory/wiki depth axes are Phase 2.

### Router fixtures vs dogfood vs health ping

Three layers. Do not confuse them.

| Layer | Where | Live keys? | What it proves |
| --- | --- | --- | --- |
| **Systems‑1 fixtures** | Bridge vitest (`inference-router/__tests__/router-fixtures.test.ts`, frozen prompts + mocked embeds) | No | Band / `toolSet` / soft rosterFit stay correct for trivial, chat, browser, coding, vault shapes. CI fails if a browserish prompt collapses to `toolSet: none`. |
| **Intelligence dogfood** (primary quality SoR) | Directory → **Digital You / Intelligence → Benchmarks**, or `POST …/bench/run` with `mode: "dogfood"` (default) | Yes (plane supply) | Clean Intelligence `ChatSession` per roster × skill (`forceRosterId`, no picker rewrite). Full agent/tool loop, then trajectory gates on `ai_messages` parts. Platform scores land in `godmode_inference.bench_skills_v1_json`; user scores land in a per-user meta key and never write the platform prior. Benchmarks follow the **active agent**: Intelligence keeps core mission builtins plus Intelligence-owned workflows; a specialized agent only sees workflows it owns with a `bench` contract. Scores write a per-agent prior (specialized agents never write Intelligence Auto). Free baseline still comes from the keyed Inference catalog (one row per provider+model; **Models** picks a subset or whole providers). Empty selection = all free keyed catalog candidates (cap 100 per run). Chat History titles are `bench:{rosterId}:…` (ground truth for tools/replies). Failures also append to plane-scoped `bench_events` + Bridge `[bench]` stderr (`dogfood_fail` / `tool_gate_fail` / `provider_error`). Part of **Recursive Self Improvement** ([[recursive-self-improvement]]). |
| **Health ping** (cheap check only) | Same Admin panel health suites, or `mode: "health"` / seeded `bench-router-*` workflows / `bench_run_inference` | Yes | One-shot pinned completion (no Intelligence loop, no Browser actuation). Writes legacy `bench_scores_v1_json` for ops visibility. Not the Auto skill prior. |

**Planes:** GodMode Inference dogfood is **Admin-only** (Admin supply keys, shared platform skill prior for Auto). User Inference dogfood is **self-serve** for any signed-in user: Vault keys only, private per-user scores that feed that user’s User Auto prior. Non-Admins never see platform free-baseline counts, Admin scores, or platform run controls. Admins can toggle **GodMode Inference** | **User Inference** on Benchmarks (user mode self-checks their own Vault).

**Workflow missions:** each mission Workflow may carry `config.bench` (skillId, userMessage, toolSet, invariants, outcomes, path). Benchmarks lists those Workflows; the quality run is still a fresh Intelligence chat. Score layers: invariants (hard fail) → outcome (pass) → path (strict when set) → efficiency (soft). Experiments: `fresh` (default Auto prior), `harness` (profile hint), `scaffold` (system delta). Only `experiment=fresh` + `mode=pinned` feed Auto skill priors.

**Auto vs roster:** run `candidate: "compare"` (UI **Compare Auto**) to pin the free baseline then run one live Auto turn (`rosterId: auto`). Snapshot `autoSummary` shows execution score, chosen roster, rank vs pinned, and regret vs best. `GET …/bench/auto-replay?suiteId=` is a cheap routing-only pick without model spend.

**Score → Auto:** when Systems‑1 yields a `toolSet` / band, Auto maps it to a dogfood `skillId` and adds a **skill prior** in `rankScore` (`+ skillScore * 3.5`) alongside rosterFit and catalog cost. Missing skill scores: fail-open (no penalty). Transport errors are logged and **not** blended. Keep a per-skill matrix per plane; do not collapse specialization into one global average.

**Subagents:** Bridge exports `getBestRosterForSkill(skillId, { plane, userId, limit })` (also GET bench snapshot `bestBySkill`). Prefer that ranked list when starting a specialized run instead of hand-seeded models.

Enqueue platform dogfood via Profile → **Benchmarks** (Admin, GodMode Inference) or `POST /godmode-inference/admin/auto-router/bench/run` `{ suiteId: "dogfood-…", mode: "dogfood", rosterIds?: […] }`. Enqueue user dogfood via the same tab (User Inference) or `POST /godmode-inference/user/auto-router/bench/run` `{ suiteId: "dogfood-…", rosterIds?: […] }`. Free baseline: zero-cost keyed roster rows for that plane, one model at a time (cap 24). To verify a score: open the cell/slot evidence, click **Open chat**, and confirm tools/reply match the gates. Skills/Rules are not the score SoR.

## Free-provider registry

Shared registry under Bridge `free-inference-providers` (Wave A first-party, Wave B seeds). Admin typed keys stay on dedicated `platform_meta` rows; newer providers use `godmode_inference.free_provider_keys_enc`. User slots map the same ids to Vault secrets. Optional `docsUrl` and `modelsDevId` map providers to official docs and models.dev keys. **OpenCode** is one Admin supply key (`opencode_console`); Probe unions OpenCode Models + Go `/models` lists. `opencode_go` is retired (dual-read only).

## Agent notes

- Prefer `run_workflow({ workflowId: "fill-user-inference" })` or `signup-groq` to fill Vault Free Inference.
- **HITL + Auto accept:** first capture of site/mail logins uses `ask_user_secure` → Agent Vault (`vault:agent:…`). With tool Auto accept (free roam), gated tools auto-approve and the agent continues. Turning Auto off returns to manual Approve.
- CAPTCHA: attempt first; escalate with `ask_user_secure` (`blockerKind: captcha`) only if stuck. Email verify: Browser + Vaulted mail login; escalate only if mail blocks.
- Use `ask_user_secure` with `connect:…` for Vault and `admin:…` only for Admin supply.
- Do not echo API keys or passwords in chat.
- Watchable Interactive mission: `mission-signup-free-inference` (Auto accept on; Open chat + Canvas Browser). Keep `mission-fill-inference-plan` as the cheap explain-only canary.
- After Vault keys exist, switch the footer to **User Inference · Auto**.
