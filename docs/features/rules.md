---
slug: rules
title: "Rules"
section: "Knowledge and memory"
location: "Directory → agent drawer → Context → Rules"
summary: "Behavior constraints attached to the active agent."
---
# Rules

![Rules screen in GodMode](/features/rules.png)

Architecture: `docs/architecture/agent-system.md`, `docs/architecture/memory-rag.md`. Naming: `docs/NAMING.md`.

Rules are behavior constraints attached to the active agent. They shape how the agent responds and which actions it prefers.

Import sources (Knowledge badges):

- **Import from coding root:** repo `AGENTS.md` and coding-root `.cursor/rules` (source `__cursor_workspace__`). Used for local/provider backends; `cursor_cloud` relies on SDK `settingSources: ["project"]` for those files instead.
