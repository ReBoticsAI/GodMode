# Computer Use

Agent-owned Linux desktop sandbox with human Drive via noVNC. Shown in chat-first **Canvas → Computer**.

## Surface

- **Runtime:** Docker container (default image `dorowu/ubuntu-desktop-lxde-vnc`, override with `GODMODE_COMPUTER_IMAGE`).
- **Local:** Docker Desktop (or Linux Docker host) required. Fail closed with a clear empty state when Docker is missing.
- **Cloud:** gated until disposable jobs (#780), same pattern as Browser stage.
- **Not** control of the host Windows desktop.
- Human stage control is **Drive**. Shell-wide Agent driving is **Passenger** (never call either takeover).

## Agent tools

`computer_session_create|list|close`, `computer_screenshot`, `computer_click`, `computer_type`, `computer_key`, `computer_scroll`, pause / Drive (`computer_session_takeover`) / resume.

## REST

Mounted at `/api/ai/computer` (`status`, `sessions`, mode, screenshot, click, type, key, scroll).

## Skill

Bootstrap skill id: `computer-use`.
