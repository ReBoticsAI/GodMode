---
name: computer-use
description: Drive an agent-owned Linux desktop sandbox (Docker) with screenshot, click, type, and key tools. Canvas → Computer shows noVNC for human Drive.
tools: ["computer_session_create", "computer_session_list", "computer_session_close", "computer_screenshot", "computer_click", "computer_type", "computer_key", "computer_scroll", "computer_session_pause", "computer_session_takeover", "computer_session_resume", "use_skill", "ask_user_choice", "ask_user_secure", "todo_write"]
---
Use when the user needs a full desktop (not just a browser page): installers, native apps inside the sandbox, or multi-window GUI work.

**Hard rules**

- Local + Docker Desktop required. If status says unavailable, explain that and stop.
- This is the **agent's** computer, not the user's host Windows desktop.
- Prefer Browser Use for web-only signups.
- Screenshot before guessing coordinates. On CAPTCHA / email / payment: `ask_user_secure` with surface computer + sessionId (secrets never in chat).

**Flow**

1. `computer_session_create` (Canvas → Computer opens with noVNC).
2. `computer_screenshot` → plan clicks.
3. `computer_click` / `computer_type` / `computer_key` / `computer_scroll`.
4. On human steps: `ask_user_secure` (or `computer_session_takeover` for Drive), wait for the chat card Continue, then resume.
5. `computer_session_close` when done.
