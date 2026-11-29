---
slug: personal-tools
title: "Personal tools"
section: "Hubs"
location: "Directory → User <firstName>"
summary: "Calendar, Tasks, Vault, Bank and related personal surfaces are top-level rows under User. Workflows through Knowledge live under Digital <firstName>. Wiki stays under Intelligence."
---
# Personal tools

![personal-tools in GodMode](/features/personal-tools.png)

Personal productivity is one plane for **you** and your twin (Directory → **User <firstName>**).

## Where they live

Top-level rows under **User <firstName>** open in the unified drawer:

- **Dashboard**: full activity view ([[dashboard]])
- **Tasks**: Kanban boards; tag tasks `auto` for autonomous work ([[tasks]])
- **Calendar**: events and schedules ([[calendar]])
- **Vault**: cloud, subscriptions, integrations, wallets, marketplace, and secrets ([[vault]])
- **Bank**: personal ledger ([[bank]])
- **Contacts**: personal contacts, distinct from workspace People

Notifications are not a Directory row. Open the header bell to read platform alerts and mirrored toasts in the unified drawer ([[notifications]]).

Expand **Digital <firstName>** for surfaces that still use the persona tooling:

- **Workflows**, **Hooks**, **Schedules**, **Events**: Automations surface on the matching subtab
- **Benchmarks**: benchmark runs and boards
- **Knowledge**: persona knowledge (rules, memories)

The persona agent (`user-{id}`, shown as **Digital <firstName>**) uses **`sharesUserTooling`**: Calendar and Tasks read and write the same **user-owned** stores as the legacy `/calendar` and `/tasks` routes. There is no separate Digital You calendar or task DB to migrate. The chat-window Profile tab strip is retired.

## Platform surfaces

Real **Wiki** sits under **Platform → Intelligence**. **Marketplace**, **Shared**, **Settings**, **Records**, and **API keys** are owner rows in the Directory. Vault is a top-level row under User. **Admin** is first for admins. Structure and Support UI are retired; the left Directory tree is the canonical structure tree, and `#support` plus the Support agent remain chat data.

Add API keys in **Vault → Inference**, then point Intelligence at a cloud provider under **Agents → Pipeline → Backend** if you are not using a local model.
