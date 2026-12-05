---
slug: chat-panel
title: "Chat panel"
section: "Platform and agents"
location: "Chat-first shell → primary Intelligence / agent pane"
summary: "Primary conversation pane with agent chat, history, model picker, and tools. Product surfaces live in the unified drawer from the Directory tree."
---
# Chat panel

![Chat panel screen in GodMode](/features/chat-panel.png)

Architecture: `docs/architecture/chat-first-shell.md`, `docs/architecture/chat-turn-loop.md`. Naming: `docs/NAMING.md`.

The chat pane is where you talk to agents. It is not an agent's name. In the chat-first shell it is the primary pane beside the left Directory and a single unified drawer.

## Capabilities

- Agent chat and signed-in history
- Model picker (hidden for Visitors, pinned to `godmode/auto`)
- Tool execution with Auto routing
- Product surfaces open in the drawer, not as chat-window Profile tabs
- DMs and channels ([[dms-and-channels]])

The old Agent / Plan / Ask selector and the chat-window Profile tab strip are retired.
