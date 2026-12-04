---
slug: agent-mode
title: "Agent mode"
section: "Chat modes and commands"
location: "Prompt Router (automatic)"
summary: "Prompt Router chooses tool execution when the request needs workspace changes."
---
# Agent mode

![Agent mode screen in GodMode](/features/agent-mode.png)

Architecture: `docs/architecture/chat-turn-loop.md`, `docs/architecture/systems-1-prompt-router.md`. Naming: `docs/NAMING.md`.

Agent behavior is the default when a request needs tools. The Systems-1 Prompt Router detects workspace intent and runs tools with the current confirmation policy. There is no separate composer mode selector; the router decides per turn.

Example: "Create a task to review the launch checklist for tomorrow." routes to task creation and asks for confirmation according to policy.
