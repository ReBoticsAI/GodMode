# GodMode

[![CI](https://github.com/ReBoticsAI/GodMode/actions/workflows/ci.yml/badge.svg)](https://github.com/ReBoticsAI/GodMode/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/tag/ReBoticsAI/GodMode?label=release)](https://github.com/ReBoticsAI/GodMode/releases/tag/v0.9.1)
[![License: Open Source](https://img.shields.io/badge/Open%20Source-GodMode%20License%201.0-blue.svg)](https://github.com/ReBoticsAI/GodMode/blob/main/LICENSE)

**GodMode** is where you Create, Edit, Organize, Connect, Monitor, Execute, Validate and Govern yourself, your people and your agents.

Think of GodMode as the feeling of inhabiting a digital body. The software is the body. Structure is the anatomy: departments are regions, divisions group work inside a region and pages are the surfaces you use. The model is the brain. Digital You is your twin inside GodMode, your digital persona; It learns your voice and conventions. It guides you when you are here and stands in when you are not. Intelligence is the nervous system, the platform agent you talk to in order to grow GodMode and its anatomy. Specialized agents are the muscles: they own a job, attach to a region and execute.

Open source (GodMode License 1.0). Local-first by design: self-host on your own machine or use Cloud for convenience.

![GodMode home hub](docs/assets/readme/hero-home.png)

> **Quick demo:** [docs/assets/readme/demo.gif](docs/assets/readme/demo.gif)

## Terminology

| Name | Meaning |
|------|---------|
| **Intelligence** | Nervous system: the platform agent you talk to in order to grow GodMode and its anatomy |
| **Chat panel** | The sidebar floating window where you talk to agents (not the agent's name) |
| **Digital You** | Your twin inside GodMode: learns your voice and conventions; guides you when you are here and stands in when you are not |
| **Agents → Pipeline** | Where you configure models, tools, rules, and profiles |

## Why GodMode?

GodMode is where you **Create, Edit, Organize, Connect, Monitor, Execute, Validate and Govern** for you, your people and your agents. Knowledge, work, people, money surfaces and agents live in one body.

- **Self-expansion:** Intelligence grows GodMode and its anatomy from chat (GodMode-from-GodMode). You extend the product without leaving it.
- **Digital You:** your twin; learns your voice and conventions; guides you here and stands in when you are not. Distinct from Intelligence (nervous system).
- **Connect:** Marketplace Official/Community packs, Local plugins on self-host, Connector for hardware-bound plugins, coding tools for custom integrations. Niche professions stay packs; Core stays universal.
- **Open source + install flexibility:** desktop, clone, private hub or Cloud. Cloud is browser onboarding and commerce authority; local/desktop stay first-class.

Full accounting, owned email/domains, robot/IoT actor plane, and GodMode Inference by ReBotics are Core depth on the roadmap. See [CORE_VS_PLUGINS.md](docs/CORE_VS_PLUGINS.md) and the [feature catalog](docs/FEATURES.md).

## Roadmap

Usable now. Core still grows toward the full Control Center (owned email and domains, accounting depth, robot/IoT actors, owned inference and training, and more). Track it on the [GodMode Roadmap](https://github.com/users/ReBoticsAI/projects/1).

**Ready column doctrine:** P0 is public SaaS live (easier browser onboarding + revenue; local/desktop stay first-class). P1 is dogfood GodMode-from-GodMode (plugins + Core), then marketplace trust. Core epic depth stays in Backlog until live and dogfood clear.

## Features (overview)

### Platform and agents

- **Home** (`/home`)  -  dashboard and quick links
- **Intelligence**  -  nervous system; grow GodMode and its anatomy from chat
- **Digital You**  -  twin: learns you, guides you here and stands in when you are not
- **Chat panel**  -  talk to any agent; history, tools, model picker
- **Agents** (`/agents`)  -  org chart and Pipeline configuration

### Knowledge (Chat → Knowledge tab)

Rules, Skills, Memory, Artifacts, Reflection, and Tools  -  per active agent.

### Productivity

Structure, Wiki, Tasks (kanban + `auto` autonomous cards), Calendar, Notifications, Vault, Bank, and Support  -  in the sidebar and as Chat panel tabs.

### Social and extension

**Shared** (live grants from other users), **Marketplace** (install and manage plugin packs), optional **Connector** for hardware-bound plugins.

![Intelligence in Chat panel](docs/assets/readme/intelligence-chat.png)

## Architecture

### System overview

```mermaid
flowchart TB
  subgraph client [Your machine]
    Web[Web Dashboard React]
    Bridge[Bridge API Node.js]
    Kernel[ObjectType kernel]
    Services[Authoritative services and adapters]
    CloudDb[(Cloud.sqlite identity and commerce)]
    HostUsersDb[(Users.sqlite hub)]
    UserDb[(users/*.sqlite Vault account scope)]
    TenantDb[(tenants/*.sqlite workspace SoR)]
    Web -->|REST and WebSocket| Bridge
    Bridge --> Kernel
    Kernel --> Services
    Services --> CloudDb
    Services --> HostUsersDb
    Services --> UserDb
    Services --> TenantDb
  end
  subgraph intelligence [Intelligence loop]
    User[You] --> Chat[Chat panel]
    Chat --> Tools[Platform tools]
    Tools --> Structure[Structure wiki tasks]
    Tools --> Memory[Memory and artifacts]
  end
  Web --> intelligence
```

### Chat panel tabs vs sidebar pages

```mermaid
flowchart LR
  Sidebar[Sidebar pages] --> HomePage[Home]
  Sidebar --> WikiPage[Wiki]
  Sidebar --> TasksPage[Tasks]
  Chat[Chat panel tabs] --> ChatTab[Chat]
  Chat --> Know[Knowledge]
  Chat --> VaultTab[Vault]
  Chat --> BankTab[Bank]
  Chat --> SupportTab[Support]
  Chat --> AutoTab[Automations]
```

### Agent organization

**Intelligence** is the platform root agent; department subagents report to it. **Digital You** is your digital twin (separate root in the database; `parent_id` is null), shown beside Intelligence in the org chart with no parent/child link between them.

```mermaid
flowchart TB
  subgraph roots [" "]
    direction LR
    Intel[Intelligence]
    DigitalYou[Digital You]
  end
  Intel --> DeptAgents[Department agents]
  DeptAgents --> PageAgents[Page-scoped agents]
  PageAgents --> Tools[Tools rules skills]
  Tools --> Platform[Wiki tasks calendar vault]
```

### Plugin extension (optional)

```mermaid
flowchart LR
  Core[GodMode core]
  PluginHost[Plugin host]
  Plugin[Domain plugin repo]
  Core --> PluginHost
  PluginHost -->|discover at runtime| Plugin
  Plugin -->|registers ObjectTypes actions routes tools UI| Core
```

Core ships the Control Center. Plugins add domain packs without forking
the platform. Plugin ObjectTypes are discoverable only for tenants where the
plugin is installed. See
[docs/PLUGIN_AUTHORING.md](docs/PLUGIN_AUTHORING.md).

Durable data goes through the **ObjectType kernel**: typed records, named
actions, and adapters so mutations share one dispatch boundary. Async work uses
leases, retries, timeouts, and recovery; live WebSocket streams and binary
transfer stay specialized transports (not Record CRUD). Details for contributors:
[docs/OBJECTTYPE_KERNEL.md](docs/OBJECTTYPE_KERNEL.md).

## Quick start

**Requirements:** Node.js 22.13+, npm 10+

```powershell
git clone https://github.com/ReBoticsAI/GodMode.git
cd GodMode
npm install
# Root .npmrc sets ignore-scripts=true (Cloudflare Pages). Rebuild Bridge natives once,
# or rely on `npm run dev` which runs scripts/ensure-native-addons.mjs when needed:
npm run rebuild:natives
copy apps\bridge\.env.example apps\bridge\.env
npm run dev
```

Open **http://localhost:5173**, click **Sign up**, and create your account. The **first signup becomes platform admin** when `INITIAL_ADMINS` is empty.

Full walkthrough: **[docs/GETTING_STARTED.md](docs/GETTING_STARTED.md)** · Env reference: [docs/CONFIGURATION.md](docs/CONFIGURATION.md)

| Service | URL |
|---------|-----|
| Web dashboard | http://localhost:5173 |
| Bridge API | http://localhost:3847 |
| WebSocket | ws://localhost:3847/ws |

![Sign up](docs/assets/readme/auth-signup.png)

### First steps after install

1. **Sign up** with email and password (local auth only  -  no OAuth).
2. Open **Chat** and select **Intelligence**. Add an LLM API key under **Vault → Inference**, then configure the provider in **Agents → Pipeline**.
3. Ask Intelligence to create your first department and pages, or use **Structure** once you have content.
4. Optional: install plugins under **Marketplace → Local** on self-host, or **Official** / **Community** on Cloud (see [docs/MARKETPLACE.md](docs/MARKETPLACE.md) and [docs/PLUGIN_AUTHORING.md](docs/PLUGIN_AUTHORING.md)).

### Demo seed (screenshots / docs)

Populate a sample workspace for captures or local exploration:

```powershell
npm run dev
# in another terminal:
$env:DEMO_PASSWORD = "your-demo-password"
node scripts/seed-readme-demo.mjs
```

## Configuration

Copy `apps/bridge/.env.example` → `apps/bridge/.env`. Key variables:

| Variable | Purpose |
|----------|---------|
| `AUTH_SESSION_SECRET` | Session signing secret  -  change before any network exposure |
| `INITIAL_ADMIN_PASSWORD` | Optional password for pre-seeded `INITIAL_ADMINS` users |
| `INITIAL_ADMINS` | Pre-seed admins as `Name:email` (leave empty for first-signup admin) |
| `AUTH_ALLOW_SIGNUP` | Allow open signup (default `true` in local mode) |
| `DEPLOYMENT_MODE` | `local` (default), `hub`, or `client` |

LLM and integration keys belong in **Vault** inside the app, not in `.env`, unless you prefer env-based bootstrap.

## Screenshots

### OSS gallery

| OSS empty home | Contacts graph | Chat modes | Settings plugins |
|------|-----------|--------|------|
| ![OSS home](docs/assets/readme/oss-home-empty.png) | ![Contacts](docs/assets/readme/contacts-graph.png) | ![Chat modes](docs/assets/readme/chat-modes.png) | ![Plugins](docs/assets/readme/settings-plugins.png) |

| Marketplace Local | Agents pipeline |
|------|-----------|
| ![Marketplace](docs/assets/readme/marketplace-unofficial.png) | ![Agents](docs/assets/readme/agents-pipeline.png) |

### Platform

| Home | Structure | Agents | Wiki |
|------|-----------|--------|------|
| ![Home](docs/assets/readme/hero-home.png) | ![Structure](docs/assets/readme/structure-tree.png) | ![Agents](docs/assets/readme/agents-workspace.png) | ![Wiki](docs/assets/readme/wiki.png) |

### Chat panel

| Intelligence | Knowledge → Rules | Memory | Reflection |
|--------------|-------------------|--------|------------|
| ![Intelligence](docs/assets/readme/intelligence-chat.png) | ![Rules](docs/assets/readme/chat-knowledge-rules.png) | ![Memory](docs/assets/readme/chat-knowledge-memory.png) | ![Reflection](docs/assets/readme/chat-knowledge-reflection.png) |

| Vault | Bank | Support | Automations |
|-------|------|---------|-------------|
| ![Vault](docs/assets/readme/chat-vault.png) | ![Bank](docs/assets/readme/chat-bank.png) | ![Support](docs/assets/readme/chat-support.png) | ![Automations](docs/assets/readme/chat-automations.png) |

| Notifications | Calendar |
|---------------|----------|
| ![Notifications](docs/assets/readme/chat-notifications.png) | ![Calendar](docs/assets/readme/chat-calendar.png) |

### Productivity and social

| Tasks | Task detail | Shared | Marketplace |
|-------|-------------|--------|-------------|
| ![Tasks](docs/assets/readme/tasks-kanban.png) | ![Task detail](docs/assets/readme/task-card-detail.png) | ![Shared (Tailscale network)](docs/assets/readme/shared.png) | ![Marketplace (Official catalog)](docs/assets/readme/marketplace.png) |

| Support (GitHub + owner routing) |
|----------------------------------|
| ![Support](docs/assets/readme/support.png) |

## Components

| Component | Path | Role |
|-----------|------|------|
| Web dashboard | `apps/web` | React UI  -  Chat panel, structure, productivity |
| Desktop shell | `apps/desktop` | Electron installer that embeds Bridge + web for non-technical users |
| Bridge | `apps/bridge` | REST/WebSocket API, auth, multi-tenant SQLite |
| ObjectType kernel | `packages/kernel`, `apps/bridge/src/kernel` | Enforced durable dispatch, policies, Record CRUD/actions, async recovery, events, native storage, generated tools |
| Connector | `apps/connector` | Local runtime for hardware-bound marketplace plugins |
| Plugin API | `packages/plugin-api` | Plugin manifest and register contracts |
| Plugin host | `packages/plugin-host` | Runtime facades for plugins |
| Flow core | `packages/flow-core` | Shared structure and flow types |

## Deployment

**Local mode** (default) runs Bridge and Web on your workstation  -  ideal for personal use.

For the **desktop download** (Windows / macOS / Linux installers), Docker hub/client,
and signed bare-metal deployments, see [DEPLOY.md](DEPLOY.md). Release channels and
safe updates are documented in [docs/RELEASES.md](docs/RELEASES.md). Architecture
details: [docs/architecture.md](docs/architecture.md).

## Documentation

Full documentation index: **[docs/README.md](docs/README.md)**

| | |
|---|---|
| **Get started** | [GETTING_STARTED](docs/GETTING_STARTED.md) · [ONBOARDING](docs/ONBOARDING.md) · [FEATURES](docs/FEATURES.md) · [LOCAL_LLM](docs/LOCAL_LLM.md) · [CURSOR](docs/CURSOR_SUBSCRIPTION.md) |
| **Use GodMode** | [AGENT_MEMORY](docs/AGENT_MEMORY.md) · [MARKETPLACE](docs/MARKETPLACE.md) · [SHARED_FEDERATION](docs/SHARED_FEDERATION.md) · [CONFIGURATION](docs/CONFIGURATION.md) · [RELEASES](docs/RELEASES.md) · [SECURITY](docs/SECURITY.md) |
| **Deploy & extend** | [DEPLOY](DEPLOY.md) · [architecture](docs/architecture.md) · [ObjectType kernel](docs/OBJECTTYPE_KERNEL.md) · [PLUGIN_AUTHORING](docs/PLUGIN_AUTHORING.md) (contributors) |
| **Project** | [CHANGELOG](CHANGELOG.md) · [CONTRIBUTING](CONTRIBUTING.md) · [Issues](https://github.com/ReBoticsAI/GodMode/issues) |

## License

[GodMode License 1.0](LICENSE) (open source). You may fork, self-host a Private Hub for Your own use, and build on Core. You may not offer a competing hosted GodMode Cloud (public or invite-only paid hosting for third parties), and you must keep Platform Commerce Features (Official Marketplace access and Cloud commerce handoff) available to end users.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).
