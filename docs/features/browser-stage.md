---
slug: browser-stage
title: "Browser stage"
section: "Productivity"
location: "Directory → Canvas → Browser"
summary: "Governed agent browser reach with a human-visible stage (watch / pause / take over)."
---
# Browser stage

Architecture: `docs/architecture/browser-stage.md`. Naming: `docs/NAMING.md`.

Governed Agent browser reach with a human-visible stage (watch / pause / take over). Part of epic [#374](https://github.com/ReBoticsAI/GodMode/issues/374).

## Surface

- **Product stage:** Chat-first **Canvas → Browser** (live JPEG + Pause / Take over / Resume). Apps drawer Browser remains a secondary surface.
- **Primary dogfood:** Windows Electron Local (`godmode-windows-desktop-*.exe` from GitHub Releases), or Local Bridge + Vite.
- **Runtime:** Bridge launches Playwright Chromium with a dedicated `user-data-dir` under `{PLATFORM_DATA_DIR}/browser-profiles/<sessionId>` (on Windows: `%APPDATA%\GodMode\data\browser-profiles\...`).
- Prefer **`PLATFORM_BROWSER_HEADLESS=0`** so Take over can use a visible Chromium window while Canvas mirrors frames.
- **Not** Docker/Firecracker on Local. Cloud SaaS browser sessions are gated until disposable jobs (#780) or OS connectors (#339).

## Agent tools

| Tool | Role |
|------|------|
| `browser_session_create` | Start session; opens Browser stage UI |
| `browser_session_list` / `browser_session_close` | Lifecycle |
| `browser_navigate` / `browser_click` / `browser_type` / `browser_select` | Actions |
| `browser_screenshot` / `browser_snapshot` | Observe |
| `browser_session_pause` / `takeover` / `resume` | Human control |

Mutating tools use `mode: confirm` like coding writes. Allowlists (`allowHosts`) and `maxSteps` enforce bounds.

## REST / WebSocket

- `GET /api/ai/browser/status`
- `GET|POST /api/ai/browser/sessions`
- `POST .../navigate|click|type|select|screenshot|snapshot|mode`
- `DELETE /api/ai/browser/sessions/:id`
- `GET .../frame` (JPEG for stage poll)
- `WS /ws/browser?session=<id>` (frame push)

## Plugin host contract (#854)

Plugins must **not** embed survey-site scrapers in Core. A survey (or similar) plugin should:

1. Call host tools above (or HTTP browser routes with the same auth/tenant) for navigation and form fill.
2. Keep site packs, credentials, and completion rules in the **plugin** (Vault secrets for logins).
3. Prefer official APIs when a vendor offers them; browser is the escape hatch.

Example flow (plugin skill text): create session with `allowHosts` for target sites → snapshot → click/type → screenshot for audit → close session.

## Dogfood (Windows Local)

1. Install latest `godmode-windows-desktop-*.exe` nightly after this feature merges (or run Local Bridge).
2. Set `PLATFORM_BROWSER_HEADLESS=0` on Bridge when you want a visible Chromium window.
3. Ask Intelligence: create a browser session, open a public practice form, fill fields while you watch.
4. Canvas → Browser opens on `browser_session_create`. Use Pause / Take over / Resume / Stop there.

## Skill

Bootstrap skill id: `browser-use` (`apps/bridge/data/ai/skills-bootstrap/browser-use/SKILL.md`).
