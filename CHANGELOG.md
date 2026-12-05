# Changelog

All notable changes to GodMode are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [2.0.0] - 2026-12-05

GodMode v2.0.0 is the chat-first Command Center launch. It ships the AI Elements visual system across the app, the unified agent capability path, fully automatic RSI with Harness2 convergence, and the Cloud deploy.

### Added

- RSI and Harness2 converge into one reflection-driven improvement loop. One
  policy, one audit feed, one UI, shared probes, bench checks, and rollback.
- One Self-improvement card in Knowledge: triggers, budgets, allowlists, bench,
  run history by kind, and rollback.
- Harness edit library with INDEX and EXPERIENCE Memory rows, plus
  `search_harness_library`.
- `npm run audit:naming` and the public naming guardrail.
- Architecture hub under `docs/architecture/` (Command Center overview, turn
  timeline, per-system breakdowns) plus `docs/NAMING.md` for marketing vs
  internal names (Inference Router, Systems‑1 Prompt Router, RSI, Metadata Kernel).
- Feature page for Recursive Self Improvement; public copy uses Command Center
  + full manifesto (Digital Body sell metaphor retired).
- Shell tour dialog after FirstRunWizard; platform wiki backfill on Cloud boot.

### Changed

- RSI defaults to `auto` and scheduled daily at 3:00 AM. The default bench suite
  is `bench-router-trivial`, with 3 runs per day and 3 applies per run.
- Harness runs share the RSI kill switch, daily budget, bench, and audit feed.
  Open capability gaps are picked up by auto cycles.
- Rollback restores system prompt, tool guidance, rule, memory, and skill changes,
  and deletes newly created targets.
- Chat-first shell is primary UX (Directory, chat, unified drawer). Graph chrome
  is not first land.
- Directory personal plane is titled by first name only. Wiki is a top-level
  Platform row beside Settings. Canvas under the personal plane owns Write,
  which uses the Coding workspace file tree.
- Canvas kind tabs no longer include Document or Code. Document artifacts open
  Write instead.
- Marketing Overview and README are short Command Center sell surfaces; depth
  lives in Features and architecture docs.
- Overview / README hero is a real chat-first UI walkthrough video (WebM + GIF
  fallback), not AI mock banner art. GitHub README plays from the `demo-assets`
  release CDN. MP4 is intentionally not produced on this host.
- Welcome wiki and onboarding docs describe Directory / drawer / Canvas instead
  of Graph-first land.
- CLI harness agent formerly Gemini now uses Google Antigravity CLI (`agy`).
  Directory id `cli-gemini` is unchanged; legacy `cliHarnessId: gemini_cli`
  still resolves.

### Removed

- Separate RSI autonomy and Harness2 execution paths are replaced by one
  improvement loop.
- Built-in `#thegame` Cloud Chat channel and its channel bot, with durable
  channel, handle, and agent data deleted by migrations.
- Standalone Coding, Browser, Bank, and Platform API keys Directory rows.
  Inference key management remains in Vault.
- Unused standalone `MarketingRoutes` mount path (marketing embeds in the shell).

## [1.0.1] - 2026-10-03

Patch cut for Cloud lobby channels, Social desktop defaults, and visitor Cloud
guide / signup paths so public channels can go live on GodMode Cloud.

### Added

- **Cloud lobby + this-install public channels** - Discord-style Social
  directory (`#general`, `#dev`, `#roadmap`, `#support`, `#thegame` on Cloud;
  `#local` on each install), channel-agent Graph pins, read vs post gates
  (Cloud / Seller / paid Inference), and local proxy to Cloud lobby when online
- **Visitor Cloud guide CTAs** - Explore and Login / signup paths surface
  Inference and plan checkout; phone uses same-tab signup; desktop keeps
  windowed checkout where Stripe is configured
- **Social content density** - per-window zoom controls on floating Social and
  phone Sheets

### Fixed

- **Desktop Social default width** - half the playfield, cut off just before
  You / Intelligence; layout generation heals phone-min widths stuck in
  localStorage
- **Phone Social geometry** - full-bleed playfield sizing no longer overwrites
  desktop width prefs; focus-tile applyLayout does not persist solo size
- **AuthGate signup deep links** - honor `signup=1` / plan / email query params
  for Cloud checkout return paths

### Changed

- **Graph chrome docs** - Social directory, channel agents, and desktop vs
  phone Social sizing rules in GRAPH_CHROME and dms-and-channels

## [1.0.0] - 2026-09-30

First major stable cut of GodMode: sellable Inference on Cloud, Graph as the
primary control surface, and the open-source personal OS core under GodMode
License 1.0.

### Added

- **GodMode Inference commerce** - Stripe packs ($5 / $10 / $25 / $50 / $100)
  and Cloud with Inference Starter / Plus / Pro (monthly and yearly); prepaid
  USD grants; Z.AI platform supply metering; Admin complimentary grants and
  spend controls; live Cloud Price IDs and Hostinger env upsert
- **Graph control surface** - Graph-first land with Workspaces and Agents map,
  welcome guide, focus chrome, floating Social / Information windows, phone
  Sheet shell, and signed-in chat directory
- **Data Router chat reads (#778)** - in-process router for ChatSession and
  ChatMessage reads toward Graph / isolation ladder work
- **GodMode License 1.0** - Cloud and Marketplace protections in the OSS core
  license

### Fixed

- **Social window layout** - viewport-scaled size, pin left of the tour
  playfield, clear of the left Graph canvas rail
- **Cloud email gate** - unverified sessions no longer land an empty Graph
- **Graph chrome / playfield** - window bands, focus owner, surface openers,
  editor perf, and mobile shell hardening

### Changed

- **Isolation roadmap** - Graph-first state docs; Heart → Hub product naming;
  OSS core stays free of private plugin domain residue

## [0.10.0] - 2026-09-04

Minor stable cut of `main` since 0.9.1: Cursor parity for Intelligence,
embeddings/code search, production CSP and glibc image hardening, Coding
Terminal/Files fixes, and subagent/delegation reliability.

### Fixed

- **Coding Terminal blank PTY (#210)** - route `/ws` and `/ws/terminal` through
  a single upgrade dispatcher so the main WebSocket server no longer
  `abortHandshake(400)`s terminal attach; nginx proxies `/ws*` without path rewrite
- **Hardened plugin CSP (#145)** - drop `'unsafe-eval'` from production
  `script-src`; plugin web bundles must precompile validators (see DEPLOY.md)
- **Plugin UI under production CSP** - allowlist the Vite import-map sha256 at
  container start so plugin web bundles (react shims) load instead of falling
  back to Empty placeholder

### Changed

- **Production image on glibc (#142)** - `deploy/Dockerfile` uses
  `node:22-bookworm-slim` instead of Alpine so native `duckdb` /
  `better-sqlite3` load in hub/client containers; plugin native deps must
  match this image ABI

### Added

- **Coding Files starter `hello.md`** - empty hub/SaaS tenant coding roots get
  a one-time sandboxed-workspace welcome file on first ensure/list so Files is
  not blank for new tenants (never overwrites existing files)
- **Platform analytics DuckDB (#140)** - core `TimeseriesStore` is a thin
  wrapper over per-tenant `analytics.duckdb` for platform/plugin telemetry
  only; Sierra SC backfill/rollup removed from Bridge boot
- **Optional ANN retrieval (#69 D)** - pure-TS in-memory HNSW behind
  `searchVectors`; opt-in via `EMBEDDINGS_ANN_ENABLED` when corpus ≥
  `EMBEDDINGS_ANN_MIN_ROWS`; SQLite BLOBs remain source of truth
- **SaaS embed queue (#69 C)** - core `embed_queue` with tenant round-robin
  worker; writers enqueue on SaaS (or `EMBEDDINGS_QUEUE_ENABLED`); OSS keeps
  inline embed by default; staging compose wires shared host embedder
- **Embeddings profiles + AST code search (#69 A+B)** - formal `memory` /
  `code` embed profiles (shared local server by default); tree-sitter TS/TSX
  chunking; tenant `code_chunks` index; hybrid vector+grep `codebase_search`
  with grep fallback; Embedding Engine UI shows both profiles
- **Cursor conventions in GodMode UI (#135)** - Knowledge Rules/Skills create,
  edit, delete with source badges; non-destructive workspace import
  (`user_edited` / content hash); Agents Pipeline **MCP** node (list,
  enable/disable, `mcpFromWorkspace`); Builder status chips; `cursor_cloud`
  coding workspace field; doctrine updates in `CURSOR_SUBSCRIPTION` /
  `VERIFICATION`

### Changed

- **Hooks: Automations is canonical (#135)** - removed `.cursor/hooks.json`
  Page Context discovery; Automations copy clarifies GodMode hooks vs Cursor
  IDE `hooks.json`
- **MCP prompt section + parity eval (#71)** - dedicated
  `<godmode_mcp>` prompt-flow section (v4); agent Backend / MCP-node toggle
  for `mcpFromWorkspace`; `docs/CURSOR_PARITY_EVAL.md` blind-eval harness
  (Cursor `hooks.json` Page Context discovery removed in #135)
- **Compaction scratchpad + dynamic reminders (#71)** - dropped chat turns
  inject a brief `<godmode_compaction>` summary into the system prompt;
  `cursor_cloud` adds per-turn mode/workspace/abort reminders; structural
  SDK fingerprint changes force the transcript appendix again
- **cursor_cloud MCP pass-through (#71)** - opt-in/default-on (non-SaaS)
  inline `mcpServers` from coding-root `.cursor/mcp.json` on create/resume/send;
  SaaS defaults off; Page Context MCP line notes SDK vs discovery-only
- **MCP config discovery in platform context (#71)** - coding-root
  `.cursor/mcp.json` server names/transports appear as an `MCP:` Page
  Context line (secrets redacted; Bridge does not execute MCP from this path)
- **Workspace AGENTS.md Knowledge import (#71)** - local/provider backends
  also sync coding-root `AGENTS.md` and `.cursor/AGENTS.md` into Knowledge
  (`cursor-ws-agents-md` / `cursor-ws-dot-cursor-agents-md`); fingerprint
  covers AGENTS even when `.cursor/` is absent
- **Workspace `.cursor/` Knowledge import (#71)** - local/provider backends
  sync coding-root `.cursor/rules` and `.cursor/skills` into Knowledge
  (`cursor-ws-…` ids); `cursor_cloud` skips import (SDK settingSources)
- **Post-apply TS diagnostics on write tools (#71)** - successful
  `edit_file` / `write_file` / `apply_patch` on `.ts`/`.tsx` attach a
  bounded `tsc` `verification` payload (skipped for non-TS / no tsconfig)
- **Pre-apply write-tool diff preview (#71)** - `edit_file` / `write_file` /
  `apply_patch` confirm cards show a unified diff vs disk before Approve
  (dry-run; executor paths unchanged)
- **cursor_cloud Agent.resume (#71)** - resume SDK agents by chat id before
  create; skip transcript appendix when native conversation continues;
  document that `godmode-system` injection remains (SDK has no system field)
- **Platform git snapshot (#71)** - coding chats inject compact branch /
  dirty / ahead-behind into Page Context from the coding root (soft-fail
  outside git)
- **cursor_cloud SDK mode + model.params (#71)** - Plan maps to SDK
  `mode: "plan"`; Agent/Ask use `mode: "agent"` (Ask stays GodMode tool
  filtering). `modelParams` now reach `Agent.create({ model: { id, params } })`
- **cursor_cloud project settingSources (#71)** - when the coding root has
  `.cursor/`, SDK `local.settingSources: ["project"]` loads repo Cursor
  rules alongside GodMode `godmode-system` injection (never user/team/all)
- **cursor_cloud transcript fidelity (#71)** - prior-turn appendix now
  includes truncated tool calls and tool results (not only user/assistant
  text) so multi-turn context survives SDK agent cache resets
- **Intelligence prompt assembly (#71)** - Cursor-shaped heading order:
  early harness (communication / tool policy) before GodMode memory/wiki
  blocks; late harness (tasks / coding) after tools. Labeled
  `<godmode_*>` sections; prompt-flow configs migrate to order v3 while
  preserving enabled flags

### Fixed

- **Subagent bounds + queue stall recovery (#118)** - shared
  `subagent-bounds` helper; workflows and hooks use the same 120s structured
  timeout as chat delegation; autonomous ticks keep a single 240s race;
  stale `ai_prompt_queue` `running` rows older than 60m
  (`AI_QUEUE_STALE_RUNNING_MINUTES`) are marked error
- **Delegation stall recovery (#70)** - `delegate_to_subagent` uses a 120s
  wall-clock timeout (optional `timeoutMs`, max 300s) and returns structured
  `status: ok | timeout | error` so parent chats can recover instead of hanging
- **Plugin HTTP hot-reload** - `api.routes.mount` takes effect on
  `install_plugin` / reload without restarting Bridge (stable Express route
  slots; prefer mount in `register` over raw `app.use` in `server:beforeListen`)

## [0.9.1] - 2026-07-18

Patch release restoring dual agent/user workspaces after kernel cutover
regressions, plus recent Tasks and marketplace hardening that landed on `main`
after 0.9.0.

### Fixed

- **Dual workspaces** — agents are digital principals again with their own
  tasks, calendar, and knowledge via Record API `?agentId=` /
  `X-GodMode-Agent-Id`; personal `/tasks` and `/calendar` stay user-owned
  (clears agent/user split-brain from the ObjectType cutover)
- **Tasks “Add card”** — `TaskCard.column_id` and related writable fields;
  board mutations surface kernel errors instead of failing silently
- **Writable contract** — client payloads no longer send non-writable
  `agent_id` / `project_id`; Tenant `owner_user_id` allowed; CI
  `audit-kernel-writable` guard

### Added

- Marketplace paid commerce path (SaaS)
- Kernel product-parity audit (`audit:kernel:parity`) for ownership and
  read/write symmetry

## [0.9.0] - 2026-07-16

First broadly shippable release after the 0.1.0 foundation: durable ObjectType
kernel cutover, signed unified releases, Electron desktop installers, and
Intelligence/memory upgrades. Windows, macOS, and Linux desktop install flows
were validated against the preceding nightly.

### Added

- **Durable ObjectType kernel** — 74 ObjectTypes discovered by strict audit;
  explicit CRUD and named actions; exact declaration/adapter parity; mandatory
  operation context, access policy, confirmation, idempotency, concurrency,
  redaction, structured errors, durable events/consumer receipts, and
  asynchronous retries, timeouts, cancellation, leases, and replay-safe recovery
- **Completed consumer cutover** — generic Record/action HTTP routes, 346
  generated AI-tool candidates, capability discovery, metadata-driven web
  list/form UI, 75 static tools, and strict zero legacy routes/callers, unmatched
  mutation callers, direct entry-point writes, or generated-tool collisions;
  five narrow mutation protocol exceptions remain
- **Tenant-safe workflows** — shared-resource adapters enforce exact grants and
  owner-database routing; marketplace clone acquisition and plugin lifecycle use
  durable idempotent cross-database sagas rather than implied cross-SQLite
  transactions
- **Versioned plugin kernel client** — Bridge/web plugin API version 1 with
  manifest negotiation and unsupported-version rejection
- **Per-workspace FirstRunWizard** — onboarding (Welcome → LLM → Ready) is tenant-scoped; hub installs never share platform-wide completion flags
- **`LLAMA_EXTERNAL` attach mode** — Bridge attaches to a host-managed `llama-server` (no spawn/kill inside Docker); hub external LLM compose example
- **Unified Intelligence model catalog** — picker lists local GGUFs, Cursor subscription models, cloud providers, and shared/remote endpoints
- **Model harness profiles** — picker-driven profiles per family (`gemma-4` live; Cursor Auto / Composer / Grok; OpenAI / Anthropic / remote stubs) for tool mode, sampling, and discovery middleware
- **Cursor subscription Intelligence** (`cursor_cloud`) — Vault User API key; Auto (Cursor picks) or named models; GodMode tools via `@cursor/sdk`
- **Four-layer agent memory** — working history, semantic memories + hybrid RAG, episodic distill, procedural skills gate; wiki hybrid RAG and synthesize proposals; hub EmbeddingGemma attach (`EMBEDDINGS_*` / `EMBEDDINGS_EXTERNAL`)
- **Intelligence plugin pipeline** — `scaffold_plugin` → `build_plugin` → `install_plugin` on local and hub (tools load without Bridge restart)
- **Support group staffing** — Admin configures users and agents who answer hub/shared support tickets
- **Unified signed release flow** — scheduled Mountain-Time nightlies plus
  verified `vX.Y.Z` tags publish stable releases; one canonical
  manifest binds GHCR digests, Windows/Linux bundles, desktop installers
  (Electron), checksums, SBOMs, and provenance to the same revision
- **Electron desktop app** (`apps/desktop`) — local-only windowed shell that
  embeds Bridge + web, ships NSIS/DMG/AppImage/deb installers, and applies
  signed updates through Admin → Updates
- **Installation update kernel** — core-backed release/update Records,
  administrator actions, ETag-aware polling, deduplicated notifications,
  coordinated snapshots, readiness/preflight diagnostics, plugin lock
  compatibility, and surface-specific Docker/bare-metal update paths

### Fixed

- Gemma tool loops on external LLM (native tools + identical-call breaker)
- Hub Intelligence local-LLM default and support ticket routing
- Docker hub plugin loads (`@godmode` package links) and production plugin UI (host singleton import map)
- ~5s black screen after production sign-in
- Embedding-only GGUFs (e.g. EmbeddingGemma) excluded from the Intelligence chat model picker
- Vault Cursor Connect status (named `cursor_api_key` counts as connected; model-list errors no longer clear Connected)
- Structure Record listing now returns child plugin nodes when no parent filter is
  requested; Structure action compatibility calls send the kernel's flat input
  body
- Desktop runtime packaging — stage Bridge `node_modules`, macOS afterPack
  Resources path, and exclude `@godmode/desktop` / `@godmode/web` from staged
  runtimes so Windows NSIS and macOS launches succeed

### Documentation

- [LOCAL_LLM.md](docs/LOCAL_LLM.md) — Gemma 4 reference profile, harness table, external attach
- [CURSOR_SUBSCRIPTION.md](docs/CURSOR_SUBSCRIPTION.md) — Auto vs named Cursor models
- [AGENT_MEMORY.md](docs/AGENT_MEMORY.md) — memory layers and embeddings
- Marketplace Docker hub notes; onboarding / verification updates
- [OBJECTTYPE_KERNEL.md](docs/OBJECTTYPE_KERNEL.md) — canonical architecture,
  enforced action contract, tenancy, durable recovery, and protocol exceptions
- [RELEASES.md](docs/RELEASES.md) — channels, artifact trust, update controls,
  snapshots, rollback, offline verification, and plugin compatibility
- Coordinated ecosystem migrations were completed in:
  [godmode-plugin-git#1](https://github.com/ReBoticsAI/godmode-plugin-git/pull/1),
  [godmode-plugin-github#1](https://github.com/ReBoticsAI/godmode-plugin-github/pull/1),
  [GodMode-Marketplace#2](https://github.com/ReBoticsAI/GodMode-Marketplace/pull/2),
  and private domain-plugin PRs delivered in their respective repositories

## [0.1.0] - 2026-06-29

First public release of GodMode — a local-first personal OS.

### Added

- **Intelligence** — built-in platform agent with chat, tools, rules, skills, and automations
- **Digital You** — persona agent for personal tone and context
- **Agents** — org chart and Pipeline configuration for models, tools, and profiles
- **Structure** — departments, divisions, and custom pages
- **Wiki**, **Tasks**, **Calendar**, and **Vault**
- **Marketplace** — install optional domain plugins
- **Shared & federation** — connect workspaces across GodMode instances
- **Docker deployment** — client and production compose stacks
- Documentation — [Getting started](docs/GETTING_STARTED.md), [Configuration](docs/CONFIGURATION.md), and [Features](docs/FEATURES.md)

[Unreleased]: https://github.com/ReBoticsAI/GodMode/compare/v0.10.0...HEAD
[0.10.0]: https://github.com/ReBoticsAI/GodMode/releases/tag/v0.10.0
[0.9.1]: https://github.com/ReBoticsAI/GodMode/releases/tag/v0.9.1
[0.9.0]: https://github.com/ReBoticsAI/GodMode/releases/tag/v0.9.0
[0.1.0]: https://github.com/ReBoticsAI/GodMode/releases/tag/v0.1.0
