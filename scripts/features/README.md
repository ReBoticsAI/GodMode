# Feature screenshot capture

Repeatable capture for the 46 images in `docs/assets/features`.

## Prerequisites

- Bridge and Web running (`npm run dev`), or the equivalent separate processes.
- Playwright browsers installed for the `apps/bridge` workspace.
- A demo account seeded from the repo root:

```powershell
$env:BRIDGE_URL = "http://127.0.0.1:3847"
$env:DEMO_EMAIL = "readme-demo@godmode.local"
$env:DEMO_PASSWORD = "<password>"
node scripts/seed-readme-demo.mjs
```

The seed is idempotent: tasks, wiki pages, calendar events, tickets, memories, and agents are matched by their stable fields before insert. Structure nodes and boards are created once.

## Capture

```powershell
$env:WEB_URL = "http://127.0.0.1:5173"
$env:DEMO_EMAIL = "readme-demo@godmode.local"
$env:DEMO_PASSWORD = "<password>"
node scripts/features/capture-screenshots.mjs
```

Limit to a batch while tuning:

```powershell
$env:ONLY = "home-hub,tasks,calendar,wiki"
node scripts/features/capture-screenshots.mjs
```

Images are written to `artifacts/feature-shots/<name>.png` at 1600x1000. Nothing is copied into `docs/assets/features` automatically. Review a batch, then sync it with `scripts/features/sync-feature-screenshots.mjs`.

## Manifest

`scripts/features/feature-targets.mjs` maps each image name to a route and an optional recipe:

- `ready`: text that only appears after real data loads.
- `clickText`: click visible text in order.
- `clickRole`: click an accessibility role, such as a Knowledge tab.
- `closeDrawer`: close the right drawer to show the Directory tree and chat.
- `drawerWidth`: 25, 50, or 75 percent.
- `visitor`: clear cookies for public-visitor captures.
- `preClickText`: click before navigation when a surface needs a prior selection.

The demo seed also creates persona-scoped memories, rules, skills, and an artifact so Knowledge tabs show real content instead of empty states.

## Current limits

- Admin-only surfaces need the signed-in admin browser session. Sensitive values should be blocked before publishing.
- Chat modes (Agent / Ask / Plan) are deferred while the Systems-1 Prompt Router owns mode selection.
- A few shared-route images still need per-surface polish (Support, DMs, overview video poster).
