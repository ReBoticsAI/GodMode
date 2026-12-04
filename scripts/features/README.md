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

## Current limits

- Some targets share a route and still need an interaction recipe (chat modes, model picker, slash commands, structure).
- `READY_TEXT` waits for real data before capture; add entries as new batches are tuned.
- Admin-only surfaces need an admin demo account or a promoted demo user.
