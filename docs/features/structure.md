---
slug: structure
title: "Structure"
section: "Productivity"
location: "Chat shell → left Directory tree"
summary: "The canonical structure tree: durable owner rows in the left Directory sidebar. The standalone Structure editor and graph are retired."
---
# Structure

![Structure screen in GodMode](/features/structure.png)

Architecture: `docs/architecture/directory-structure.md`, `docs/architecture/chat-first-shell.md`. Naming: `docs/NAMING.md`.

Structure is the canonical **left Directory tree**, backed by durable `StructureNode` rows (plugin-owned rows also stamp `plugin_id`). Each resource has a durable owner except explicit public resources shown to Visitors. The section titled **<firstName>** is the signed-in person's plane; **Digital <firstName>** owns the automation and knowledge subtree. **Platform**, **Admin**, **Plugins**, and **Chat** (folded Cloud/Local channels) follow the same tree contract.

The standalone `/structure` editor and its graph are retired. Agents and Contacts domain graphs remain product surfaces.

See also [[workspace-structure]] and [[objecttype-records]] for page types driven by ObjectTypes.
