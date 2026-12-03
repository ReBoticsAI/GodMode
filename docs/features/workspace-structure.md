---
slug: workspace-structure
title: "Workspace structure"
section: "Hubs"
location: "Chat shell → left Directory tree"
summary: "The left Directory tree is the canonical workspace structure. Built-in owner rows are durable; domain pages are user-created."
---
# Workspace structure

![Workspace structure screen in GodMode](/features/workspace-structure.png)

Architecture: `docs/architecture/directory-structure.md`. Naming: `docs/NAMING.md`.

GodMode organizes work as nested regions on the Directory tree:

1. **Department**: a top-level region (for example Work, Life, or a client project)
2. **Division**: groups work inside a region
3. **Page**: a surface you open and use

New workspaces start with the built-in owner tree: the personal plane named for the signed-in user, Platform, Plugins, Agents, People, and Chat (Cloud and Local lobbies folded into one Directory group). Ask Intelligence to grow domain pages into it, or add and rename rows in the left Directory tree. The standalone Structure editor is retired.

Personal items (Calendar, Tasks, Vault, Canvas) are top-level rows under the personal plane. Canvas exposes Write as a kind beside Image, Video, Audio, Browser, Computer, and Terminal. Digital <firstName> owns Workflows, Hooks, Schedules, Events, Benchmarks, and Knowledge. Real Wiki is a top-level Platform row beside Settings. Standalone Coding, Browser, Bank, and Platform API keys rows are retired.

See [[structure]] for the current tree contract.
