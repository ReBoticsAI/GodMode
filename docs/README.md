# GodMode documentation

Documentation for installing, using, and extending GodMode.

## Start here

| Guide | Description |
|-------|-------------|
| [CHAT_FIRST_SHELL.md](CHAT_FIRST_SHELL.md) | Primary UX: Directory, chat, unified drawer |
| [NAMING.md](NAMING.md) | Internal ↔ marketing name map (Command Center, Inference Router, RSI, …) |
| [POSITIONING.md](POSITIONING.md) | Category, audience, differentiators, and non-claims |
| [ROADMAP.md](ROADMAP.md) | Status model, issue contract, claim protocol, milestones |
| [architecture/index.md](architecture/index.md) | GodMode-wide architecture hub + per-system breakdowns |

## Get started

| Guide | Description |
|-------|-------------|
| [GETTING_STARTED.md](GETTING_STARTED.md) | Desktop download or clone, sign up, first Intelligence chat |
| [ONBOARDING.md](ONBOARDING.md) | FirstRunWizard and LLM setup |
| [LOCAL_LLM.md](LOCAL_LLM.md) | llama.cpp / Gemma 4 reference profile and Docker attach |
| [CURSOR_SUBSCRIPTION.md](CURSOR_SUBSCRIPTION.md) | Cursor Auto / named models for Intelligence (`cursor_cloud`) |
| [FEATURES.md](FEATURES.md) | Full feature catalog by route and tab |
| [CORE_VS_PLUGINS.md](CORE_VS_PLUGINS.md) | Test for Core vs plugin vs on-the-fence; Roadmap Project link |

## Use GodMode

| Guide | Description |
|-------|-------------|
| [AGENT_MEMORY.md](AGENT_MEMORY.md) | Working / semantic / episodic / procedural memory and embeddings |
| [MARKETPLACE.md](MARKETPLACE.md) | Official/paid catalog, seller payouts, install UX |
| [OFFICIAL_CONNECTORS.md](OFFICIAL_CONNECTORS.md) | Official connector quality bar (auth, webhooks, grants, teardown) |
| [PLUGIN_ISOLATION.md](PLUGIN_ISOLATION.md) | Community plugin runtime sandbox design (grants vs child process) |
| [DATA_ISOLATION.md](DATA_ISOLATION.md) | Isolation ladder: SQLite shards, Data Router, per-user box (#777); Graph is map only |
| [ROADMAP_GRAPH_ISOLATION.md](ROADMAP_GRAPH_ISOLATION.md) | Near-term working order after chat-first smoke: #779→#781 (local) |
| [STATE_GRAPH_ISOLATION.md](STATE_GRAPH_ISOLATION.md) | Truth snapshot: map ≠ storage ≠ compute (chat-first nav; Graph map optional) |
| [MARKETPLACE_TOS.md](MARKETPLACE_TOS.md) | Marketplace Terms (chargebacks, fees, digital goods) |
| [SHARED_FEDERATION.md](SHARED_FEDERATION.md) | Cross-home sharing and Tailscale |
| [CONFIGURATION.md](CONFIGURATION.md) | Bridge environment variables |
| [RELEASES.md](RELEASES.md) | Signed channels, updates, snapshots, and rollback |
| [SECURITY.md](SECURITY.md) | Threat model, SaaS launch gate, hardening |
| [VERIFICATION.md](VERIFICATION.md) | Post-install checklist |

## Deploy and extend

| Guide | Description |
|-------|-------------|
| [../DEPLOY.md](../DEPLOY.md) | Desktop download, Docker hub/client, and bare-metal deployment |
| [architecture.md](architecture.md) | System design and data model |
| [SQLITE_UNIVERSE.md](SQLITE_UNIVERSE.md) | Target: one SQLite file per actor/surface; Graph topology; WindowSpec; open-set API |
| [GRAPH_MISSIONS.md](GRAPH_MISSIONS.md) | Graph attention missions, degree-weighted points, Cloud leaderboard |
| [OBJECTTYPE_KERNEL.md](OBJECTTYPE_KERNEL.md) | Canonical durable ObjectType, Record, action, adapter, tenancy, recovery, and protocol-exception contract |
| [PLUGIN_AUTHORING.md](PLUGIN_AUTHORING.md) | Build and install plugins (contributors) |
| [multi-tenant-model.md](multi-tenant-model.md) | Legacy Cloud + Users + User + Workspace planes until SQLite-universe migration (contributors) |

## Project

- [ROADMAP.md](ROADMAP.md): status model, issue contract, claim protocol, milestones
- [plans/README.md](plans/README.md): active and completed plans
- [../CONTRIBUTING.md](../CONTRIBUTING.md): development, PRs, and roadmap themes
- [GodMode Roadmap](https://github.com/users/ReBoticsAI/projects/1): Core completeness and related issues
- [../CHANGELOG.md](../CHANGELOG.md): release history
- [../SECURITY.md](../SECURITY.md): vulnerability reporting
