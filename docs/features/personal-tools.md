---
slug: personal-tools
title: "Personal tools"
section: "Hubs"
location: "Directory → <firstName>"
summary: "Calendar, Tasks, Vault, Notebooks, Canvas, and related personal surfaces are top-level rows under the personal plane. Canvas exposes Write as a kind beside Image, Video, and Audio. Workflows through Knowledge live under Digital <firstName>. Wiki is a top-level Platform row."
---
# Personal tools

![Personal tools screen in GodMode](/features/personal-tools.png)

Architecture: `docs/architecture/directory-structure.md`, `docs/architecture/chat-first-shell.md`. Naming: `docs/NAMING.md`.

Personal productivity is one plane for **you** and your twin (Directory → **<firstName>**).

## Where they live

Top-level rows under **<firstName>** open in the unified drawer:

- **Dashboard**: full activity view ([[dashboard]])
- **Tasks**: Kanban boards; tag tasks `auto` for autonomous work ([[tasks]])
- **Calendar**: events and schedules ([[calendar]])
- **Vault**: cloud, subscriptions, integrations, wallets, marketplace, and secrets ([[vault]])
- **Notebooks**: grant-scoped research binders with sources, notes, and grounded chat ([[notebooks]])
- **Canvas**: opens the drawer kind strip. **Write** embeds the Coding workspace file tree beside Image, Video, Audio, Browser, Computer, and Terminal ([[coding-stage]])
- **Contacts**: personal contacts, distinct from workspace People

Notifications are not a Directory row. Open the header bell to read platform alerts and mirrored toasts in the unified drawer ([[notifications]]).

Expand **Digital <firstName>** for surfaces that still use the persona tooling:

- **Workflows**, **Hooks**, **Schedules**, **Events**: Automations surface on the matching subtab
- **Benchmarks**: benchmark runs and boards
- **Knowledge**: persona knowledge (rules, memories)

The persona agent (`user-{id}`, shown as **Digital <firstName>**) uses **`sharesUserTooling`**: Calendar and Tasks read and write the same **user-owned** stores as the legacy `/calendar` and `/tasks` routes. There is no separate Digital You calendar or task DB to migrate. The chat-window Profile tab strip is retired.

## Platform surfaces

Real **Wiki** is a top-level **Platform** row beside **Settings**, not a child of Intelligence. **Marketplace**, **Shared**, **Settings**, and **Records** are owner rows in the Directory. Inference API keys are managed only in Vault, with no standalone Platform row. Vault is a top-level row under the personal plane. **Admin** is first for admins. Structure and Support UI are retired; the left Directory tree is the canonical structure tree, and `#support` plus the Support agent remain chat data.

Add API keys in **Vault → Inference**, then point Intelligence at a cloud provider under **Agents → Pipeline → Backend** if you are not using a local model.
