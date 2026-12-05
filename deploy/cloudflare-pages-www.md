# Cloudflare Pages: `godmode-www` (transitional)

**Status (2026-12-01):** Live apex `godmode.software` / `www` still attach to
Cloudflare Pages project **`godmode-www`**. That is the current production path
for the brand hostname. It is **not** the chat-first end state.

Chat-first shell needs Bridge on the same origin. Prefer cutting apex over to
the SaaS VPS (same origin as `app.godmode.software`). See
[`godmode-software-apex.md`](godmode-software-apex.md) and
`node deploy/scripts/check-godmode-software-hosts.mjs`.

Keep this Pages project for:

- Preview deployments (`*.pages.dev` hosts containing `godmode-www`)
- Rollback if apex DNS must return to static hosting
- Historical Stripe / marketing checks while dual-running

## Pages project settings

| Field | Value |
|-------|--------|
| Production branch | `main` |
| Framework preset | None (or Vite) |
| Build command | `npm ci --ignore-scripts && npm run build:packages && npm run build -w @godmode/web` |
| Build output directory | `apps/web/dist` |
| Root directory | `/` (repo root) |
| Node version | `22` (Pages env `NODE_VERSION=22`) |

Required Pages env (Production and Preview):

```text
NODE_VERSION=22
NPM_CONFIG_IGNORE_SCRIPTS=true
```

Prefer baking `--ignore-scripts` into the build command **and** root `.npmrc`
(`ignore-scripts=true`) so Preview builds still work when Preview env vars are
unset. Pages Production and Preview env are separate; Pages also runs
`npm clean-install` before the configured build command, which must skip native
addon compiles.

`NPM_CONFIG_IGNORE_SCRIPTS` / `--ignore-scripts` / `.npmrc` is required so
monorepo `npm ci` does not try to compile native addons such as `node-pty`,
`better-sqlite3`, and `duckdb` (bridge) on the Pages Linux builder. After a
local `npm ci` / `npm install`, rebuild from the repo root with
`npm run rebuild:natives` (or let `npm run dev` ensure them). Do not rebuild
under `apps/bridge` alone; that leaves a nested `node_modules` copy.

`build:packages` is required after ignore-scripts so workspace TypeScript packages
(`kernel`, `flow-core`, `plugin-api`, `plugin-host`) emit `dist/` before `@godmode/web`
runs `tsc -b && vite build`.

On marketing / apex hosts detected by `isMarketingHost`, legacy paths resolve at
`/` (see `apps/web/src/pages/marketing/marketingBase.ts`). Optional force:

```text
VITE_MARKETING_AT_ROOT=true
```

Without a marketing host (local / app origin), legacy marketing stays under
`/www` and redirects into the chat shell.

Optional Pages env (Cloud app CTA target while apex is still static):

```text
VITE_CLOUD_APP_ORIGIN=https://app.godmode.software
```

## Routing

`apps/web/public/_redirects` (copied into `dist` on build):

- `/www` and `/www/*` → `/` and `/*` (301) for old bookmarks
- `/*` → `/index.html` (200) SPA fallback for client routes

While apex remains on Pages, treat the project as **static only**. Do not expect
`/api/health` JSON. After chat-first merges to `main`, either cut apex to SaaS
before Pages deploys that build, or accept a broken apex until cutover.

## Freeze production while Slice 2 promotes SaaS

Before (or as soon as) chat-first lands on `main`, freeze Pages **production**
so apex does not pick up a Bridge-less shell:

1. Workers & Pages → `godmode-www` → pause automatic production deployments, or
   roll Production back / pin to the last marketing deployment.
2. Confirm with `node deploy/scripts/check-godmode-software-hosts.mjs` that apex
   still serves SPA (not a half-migrated shell) until Slice 3 DNS cutover.
3. Promote chat-first only on the SaaS app image
   ([`godmode-software-saas-promote.md`](godmode-software-saas-promote.md)).
4. Do not remove apex/www custom domains here; that is Slice 3 after approved DNS.

## Custom domains

After nameservers point at Cloudflare and mail records are correct:

1. Attach apex and `www` as custom domains on the Pages project **only while**
   Pages remains the apex origin
2. Confirm the DNS records Pages creates
3. Set Stripe business website + `BUSINESS_WEBSITE_URL` to `https://godmode.software`

When cutting over to SaaS, **remove** those custom domains from Pages so the
zone A/AAAA can target the VPS. Until then, `*.pages.dev` previews remain valid
CORS marketing hosts for public Marketplace browse (#688).
