---
slug: tools
title: "Tools"
section: "Knowledge and memory"
location: "Directory → agent drawer → Context → Tools"
summary: "Platform tools allowlisted for the active agent."
---
# Tools

![Tools screen in GodMode](/features/tools.png)

Architecture: `docs/architecture/metadata-kernel.md`, `docs/architecture/agent-system.md`. Naming: `docs/NAMING.md`.

The Tools tab shows platform tools allowlisted for the active agent. Pipeline and policy decide what each agent may call.

Coding agents also get filesystem, terminal, and structured git tools (`git_status` through `git_push`) when code access is on. Those run against the coding root, not only this tab. See [[coding-stage]].
