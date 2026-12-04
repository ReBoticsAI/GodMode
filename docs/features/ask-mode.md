---
slug: ask-mode
title: "Ask mode"
section: "Chat modes and commands"
location: "Prompt Router (automatic)"
summary: "Prompt Router answers directly when no tools or side effects are needed."
---
# Ask mode

![Ask mode screen in GodMode](/features/ask-mode.png)

Architecture: `docs/architecture/chat-turn-loop.md`, `docs/architecture/systems-1-prompt-router.md`. Naming: `docs/NAMING.md`.

Ask behavior is selected automatically for direct questions. The Systems-1 Prompt Router answers from context and knowledge without tool side effects when the request does not need workspace changes.

Example: "What does the Systems-1 Prompt Router do?" returns an explanation grounded in product docs.
