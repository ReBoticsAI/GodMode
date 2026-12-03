---
slug: computer-use
title: "Computer Use"
section: "Productivity"
location: "Directory → Canvas → Computer"
summary: "Agent-owned Linux desktop sandbox with human take-over via noVNC."
---
# Computer Use

Architecture: `docs/architecture/computer-stage.md`. Naming: `docs/NAMING.md`.

Agent-owned Linux desktop sandbox with human take-over via noVNC. Shown in chat-first **Canvas → Computer**.

## Surface

- **Runtime:** Docker container (default image `dorowu/ubuntu-desktop-lxde-vnc`, override with `GODMODE_COMPUTER_IMAGE`).
- **Local:** Docker Desktop (or Linux Docker host) required. Fail closed with a clear empty state when Docker is missing.
- **Cloud:** gated until disposable jobs (#780), same pattern as Browser stage.
- **Not** control of the host Windows desktop.

## Agent tools

`computer_session_create|list|close`, `computer_screenshot`, `computer_click`, `computer_type`, `computer_key`, `computer_scroll`, pause / takeover / resume.

## REST

Mounted at `/api/ai/computer` (`status`, `sessions`, mode, screenshot, click, type, key, scroll).

## Skill

Bootstrap skill id: `computer-use`.
