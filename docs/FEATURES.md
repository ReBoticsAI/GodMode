# GodMode features

Complete reference for GodMode shipped in core. The **chat-first shell** is the Command Center: **Directory**, primary chat, and one unified drawer. **Intelligence** is the built-in platform agent that grows that shell from conversation.

Every surface uses the **AI Elements** visual system: shared surfaces, typography, borders, and radii across the signed-in app, marketing, and public pages, in light and dark. See [plans/ai-elements-full-app-conversion.md](plans/ai-elements-full-app-conversion.md).

Canonical per-feature pages (marketing site and platform wiki seed):

## Hubs

- [GodMode overview](features/godmode-overview.md) - Command Center, self-expansion, Digital You, Connect.
- [Workspace structure](features/workspace-structure.md) - Left Directory tree: durable owner rows, with domain pages added by users or Intelligence.
- [Shared and Marketplace](features/shared-and-marketplace.md) - Live grants and the pack marketplace at a glance.
- [Personal tools](features/personal-tools.md) - Calendar, Tasks, Vault, Bank, header notifications, and the Digital subtree.

## Platform and agents

- [Admin Updates](features/admin-updates.md) - Stable/nightly channels, signed release checks, defer/skip, host-supervisor apply.
- [Home hub](features/home-hub.md) - Dashboard drawer with quick links to Calendar, Tasks, Vault, Wiki, Shared, and Marketplace.
- [Intelligence](features/intelligence.md) - Platform agent: grow the Command Center from chat.
- [Digital You](features/digital-you.md) - Twin: learns your voice, guides you here and stands in when you are not.
- [Chat panel](features/chat-panel.md) - Primary chat pane with agent chat, history, model picker, tools, and one unified drawer.
- [Model picker](features/model-picker.md) - Unified catalog: local GGUFs, Cursor subscription, cloud providers, and shared endpoints.
- [Model harness profiles](features/model-harness-profiles.md) - Per-family tool mode, sampling, and discovery middleware.
- [Cursor Cloud](features/cursor-cloud.md) - Run Intelligence on your Cursor plan with GodMode tools.
- [Agents](features/agents.md) - Agent lineup: Intelligence, Digital You, and specialized agents; Pipeline configures each agent.
- [Train studio](features/train-studio.md) - Directory Plugins LoRA/QLoRA + Autoresearch studio (`godmode-plugin-train`).
- [DMs and channels](features/dms-and-channels.md) - Direct messages and group conversations with users and agents.

## Knowledge and memory

- [Rules](features/rules.md) - Behavior constraints attached to the active agent.
- [Skills](features/skills.md) - Reusable playbooks the agent can invoke.
- [Memory](features/memory.md) - Semantic facts (global or chat-scoped); hybrid RAG when embeddings are enabled.
- [Notebooks](features/notebooks.md) - Personal research binders with grant-scoped Wiki/Vault sources and grounded chat.
- [Artifacts](features/artifacts.md) - Generated outputs linked to agent work.
- [Reflection](features/reflection.md) - Queued knowledge proposals and RAG maintenance for review before merge.
- [Tools](features/tools.md) - Platform tools allowlisted for the active agent.

## Productivity

- [Structure](features/structure.md) - Left Directory tree contract. The standalone editor and graph are retired.
- [Wiki](features/wiki.md) - Markdown knowledge base with spaces, visibility, backlinks, and RAG.
- [Tasks](features/tasks.md) - Multiple personal kanban boards; optional GitHub Project sync; tag a card auto for autonomous agent work.
- [Automations](features/automations.md) - Same kanban board in Chat; auto tags drive the autonomous runner.
- [Coding stage](features/coding-stage.md) - Files, git status/diff, terminal, and agent git tools on the coding root.
- [Release submissions](features/release-submission.md) - GitHub Releases Near proof: Vault Connect, draft submit, status page, Support → Kanban.
- [Publisher / store connectors](features/publisher-store-connector-pattern.md) - Catalog pattern so Intelligence installs store/channel consoles as plugins, not Core identity.
- [Calendar](features/calendar.md) - Personal events and activity feed; agents have Chat calendar tabs too.
- [Notifications](features/notifications.md) - Platform alerts, including signed-release availability.
- [Vault](features/vault.md) - One user-facing hub for cloud, inference, integrations, wallets, marketplace, and secrets (storage lives under Settings).
- [Bank](features/bank.md) - Ledger across connected wallets and accounts (connect holdings under Vault).
- [Support](features/support.md) - Agent-first reports to GitHub or shared owners; `#support` channel remains, standalone UI retired.

## Social and extension

- [Contacts](features/contacts.md) - Social graph for people, groups, and relationships.
- [Shared](features/shared.md) - Live resources another user granted you; federation tooling.
- [Settings](features/settings.md) - Account, storage, appearance, session, and a link to Vault.
- [Marketplace](features/marketplace.md) - Official, Local, Community, Installed, and Sell tabs with real checkout.
- [Intelligence plugin pipeline](features/plugin-pipeline.md) - scaffold_plugin → build_plugin → install_plugin for local and hub authoring.
- [Git and GitHub plugins](features/git-github-plugins.md) - Core local git cycle plus optional Official host and review-request tools.
- [Connector](features/connector.md) - Optional local process for hardware-bound marketplace plugins.
- [Desktop](features/desktop.md) - Electron shell and installers that embed Bridge and web for local use.
- [ObjectType Records](features/objecttype-records.md) - Metadata-driven list/form pages and declared actions for core and plugins.

## Chat modes and commands

- [Agent mode](features/agent-mode.md) - Default mode: Intelligence runs tools and mutates workspace state.
- [Plan mode](features/plan-mode.md) - Structured planning; confirms before destructive tool calls.
- [Ask mode](features/ask-mode.md) - Read-only Q&A without tool side effects.
- [Slash commands](features/slash-commands.md) - Type / for /help, /clear, and custom commands from Settings.

Architecture notes remain in the longer engineering docs: [OBJECTTYPE_KERNEL.md](OBJECTTYPE_KERNEL.md), [architecture/index.md](architecture/index.md), [NAMING.md](NAMING.md), [MARKETPLACE.md](MARKETPLACE.md), [OFFICIAL_CONNECTORS.md](OFFICIAL_CONNECTORS.md).
