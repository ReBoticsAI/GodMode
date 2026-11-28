---
slug: personal-tools
title: "Personal tools"
section: "Hubs"
location: "Directory → Home (your name) → Profile"
summary: "Calendar, Tasks, Bank, Vault, and related personal surfaces live on your persona Profile. Wiki stays a platform App."
---
# Personal tools

![personal-tools in GodMode](/features/personal-tools.png)

Personal productivity is one plane for **you** and your twin (Directory → **Home** → your first name).

## Where they live

Open your name in the Directory, then use **Profile** tabs on that agent:

- **Calendar**: events and schedules ([[calendar]])
- **Tasks**: Kanban boards; tag tasks `auto` for autonomous work ([[tasks]])
- **Knowledge**: persona knowledge (rules, memories)
- **Bank** / **Agent Vault** (user mode): personal ledger and connect hub ([[bank]], [[vault]])

The persona agent (`user-{id}`, labeled with your first name) uses **`sharesUserTooling`**: Profile Calendar and Tasks read and write the same **user-owned** stores as the legacy `/calendar` and `/tasks` routes. There is no separate Digital You calendar or task DB to migrate. Apps no longer lists Calendar or Tasks so a second drawer copy does not stack over Profile.

## Platform apps

These stay under **Apps** (shell drawer), not under Home:

- **Wiki**: workspace / platform markdown knowledge base ([[wiki]])
- **Structure**, **Marketplace**, **Vaults**, **Settings**, **Admin**

Add API keys in **Platform Vault → Inference**, then point Intelligence at a cloud provider under **Agents → Pipeline → Backend** if you are not using a local model.
