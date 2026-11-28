---
name: browser-use
description: Drive a supervised Browser stage session (navigate, click, type) on GodMode Local. Canvas Browser shows the live session. Use for forms, free Inference signups, and long-tail sites when no official API exists. Human can watch and take over.
tools: ["browser_session_create", "browser_session_list", "browser_session_close", "browser_navigate", "browser_click", "browser_type", "browser_select", "browser_screenshot", "browser_snapshot", "browser_session_pause", "browser_session_takeover", "browser_session_resume", "use_skill", "ask_user_choice", "ask_user_secure", "todo_write"]
---
Use when the user needs interactive browser work (fill a form, walk a multi-step site, sign up for an Inference provider) that `web_search` / `fetch_url` cannot do.

**Hard rules**

- Local desktop only. If tools are missing or Cloud-gated, say so and stop.
- Prefer official APIs / connectors when they exist.
- Set `allowHosts` when the target site is known.
- Call `browser_snapshot` before guessing selectors.
- Do not invent passwords or store secrets in chat. Secrets go through `ask_user_secure` (Vault / Admin Connect), never the transcript.
- Survey-site packs and credential flows belong in a **plugin**, not Core prompts.
- **HITL + Auto accept:** First capture of site/mail logins uses `ask_user_secure` into Agent Vault (`vault:agent:…`). With tool Auto accept (free roam), gated tools auto-approve and you continue without waiting on the human. Manual Approve returns when Auto is off.
- **CAPTCHA:** Attempt the challenge yourself first. Call `ask_user_secure` with `blockerKind: captcha`, `surface: browser`, and `sessionId` **only after** you are stuck (snapshot shows failure / loop).
- **Email verify:** Preferred path is agent-driven. Open the mail host in Browser, sign in with Vaulted mail credentials (HITL/Auto), find the magic link or code, return to the provider tab. Escalate to human only if mail 2FA/CAPTCHA blocks you.
- For API key paste: `ask_user_secure` with `blockerKind: api_key_paste` and a field destination such as `connect:groq`, `connect:openrouter`, `admin:openrouter`, or `vault:platform:name`.

**Flow**

1. If signup needs an email, `ask_user_choice` (or ask) which address to use. Capture reusable site/mail logins via `ask_user_secure` → `vault:agent:…` when missing.
2. `browser_session_create` (optional `url`, `allowHosts`). Canvas → Browser opens so the human can watch.
3. `browser_snapshot` → choose selectors.
4. `browser_click` / `browser_type` / `browser_select` / `browser_navigate` as needed (reuse Vaulted logins under HITL/Auto).
5. Email verify: Browser to mail → get link/code → back to provider. CAPTCHA: try first; escalate only if stuck.
6. When an API key appears: `ask_user_secure` with an `api_key_paste` field (connect:… or admin:…). Never ask them to paste the key into chat.
7. `browser_screenshot` for evidence when useful.
8. `browser_session_close` when done.

If the human takes over after escalate, wait for the secure card Continue / Resume before more agent actions.

**Dogfood tip**

Prefer headful Chromium (`PLATFORM_BROWSER_HEADLESS=0` on Bridge) so Take over can use the visible window while Canvas shows the JPEG mirror.
