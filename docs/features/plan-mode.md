---
slug: plan-mode
title: "Plan mode"
section: "Chat modes and commands"
location: "Prompt Router (automatic)"
summary: "Prompt Router produces a structured plan and confirms before destructive tools."
---
# Plan mode

![Plan mode screen in GodMode](/features/plan-mode.png)

Architecture: `docs/architecture/chat-turn-loop.md`, `docs/architecture/systems-1-prompt-router.md`. Naming: `docs/NAMING.md`.

Planning behavior is selected automatically when a request asks for a plan. The Systems-1 Prompt Router outlines steps first and confirms before destructive tool calls.

Example: "Plan my week around the Q3 roadmap." returns an ordered plan before any calendar or task writes.
