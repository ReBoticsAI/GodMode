# Deploying GodMode

GodMode ships in three deployment modes:

| Mode | `DEPLOYMENT_MODE` | Use case |
|------|-------------------|----------|
| **local** | `local` (default) | Personal workstation: single-user install |
| **hub** | `hub` | Multi-tenant SaaS (your VPS only) |
| **client** | `client` | Personal Docker; marketplace proxies to hub |

## Local (recommended for personal use)

**Desktop download (non-technical):** install the signed Electron app from
[GitHub Releases](https://github.com/ReBoticsAI/GodMode/releases): Windows NSIS,
macOS DMG, or Linux AppImage/`.deb`. See [docs/RELEASES.md](docs/RELEASES.md).

**Developer clone** (no Docker required):

```powershell
npm install
copy apps\bridge\.env.example apps\bridge\.env
npm run dev
```

Open http://localhost:5173 and sign up with email and password.

## Hub (production SaaS)

Official paid multi-tenant hub uses `INSTALLATION_SURFACE=saas` and a Stripe
paywall: **choose plan → Checkout → create account** (no invite codes). Local and
desktop installs stay first-class; Cloud is the easier browser onboarding path and
revenue product.

Self-hosted family/team hubs use `private_hub` and skip the paywall.

### Two deploy surfaces (chat-first)

| Surface | Typical host | Who builds | Who serves |
|---------|--------------|------------|------------|
| Chat-first public shell (apex / www) | Same SaaS origin as the app (CDN → VPS) | CI → container registry | VPS nginx + Bridge |
| Authenticated SaaS app | `app.` hostname on that VPS | CI → container registry | VPS origin (+ CDN proxy) |

**Live today (ReBotics):** apex `godmode.software` is still on Cloudflare Pages
project `godmode-www` (static SPA, no Bridge). `app.godmode.software` is the
Hostinger VPS behind Cloudflare. Chat-first parity is two operator slices:

1. Promote chat-first to the SaaS app image (**no DNS**):
   [`deploy/godmode-software-saas-promote.md`](deploy/godmode-software-saas-promote.md)
2. Cut apex onto that same origin (**approved DNS only**):
   [`deploy/godmode-software-apex.md`](deploy/godmode-software-apex.md)

Probe: `node deploy/scripts/check-godmode-software-hosts.mjs`
(add `--require-app-shell` after Slice 2).

Pages remains useful for previews and as a rollback host. Freeze its production
deploys while promoting chat-first to `app`, or apex can get a shell with no
`/api`. Session cookies are host-only. See also
[`deploy/cloudflare-pages-www.md`](deploy/cloudflare-pages-www.md) and
[`sites/www/README.md`](sites/www/README.md).

### Production cutover (digest pin)

**Recommended shape:** CI builds and pushes an immutable image digest; production
only rewrites `GODMODE_IMAGE` and runs Compose pull/up. Secrets stay on the
origin host (never commit `.env.production`).

1. Copy `deploy/.env.production.example` → `deploy/.env.production` and set:
   - `WEB_PUBLIC_URL`, `AUTH_PUBLIC_URL`, `WEB_ORIGIN` to your public domain
   - `AUTH_SESSION_SECRET` (32+ random bytes)
   - `INITIAL_ADMINS` for your operator account (not paywalled)
   - `STRIPE_SECRET_KEY`, `STRIPE_SAAS_PRICE_MONTHLY`, `STRIPE_SAAS_PRICE_YEARLY`,
     `STRIPE_WEBHOOK_SECRET` (optional legacy `STRIPE_SAAS_PRICE_ID` fallback)
   - Keep `AUTH_ALLOW_SIGNUP=false`. SaaS signup is unlocked only after Checkout
2. Resolve the desired release to its signed immutable registry digest, put it
   in `deploy/.env.production` as `GODMODE_IMAGE`, then pull and run. Compose
   interpolates `GODMODE_IMAGE` from `--env-file` (or a `deploy/.env` symlink);
   `env_file:` alone only injects vars into the container:

```bash
cd deploy
# optional convenience: ln -sfn .env.production .env
PRIOR="$GODMODE_IMAGE"   # capture before changing the pin
docker compose --env-file .env.production -f docker-compose.prod.yml pull
docker compose --env-file .env.production -f docker-compose.prod.yml up -d
# keep only current + previous digest (avoids disk bloat from frequent pins)
./scripts/prune-old-images.sh --previous "$PRIOR"
```

Helper: [`scripts/update/godmode-saas-pin.sh`](scripts/update/godmode-saas-pin.sh)
rewrites only the `GODMODE_IMAGE=` line, pulls, ups, and health-checks. Use it
from the host (or a **pin-only** self-hosted Actions runner that can reach Docker
and the env file). Image build/validate should stay on ordinary CI runners so
the origin host stays idle except when you ship.

3. Point DNS at the VPS. Terminate TLS at your reverse proxy or extend `nginx.conf` with certbot.
   Behind Cloudflare-only `ufw`, bind the container to loopback (for example
   `127.0.0.1:8080:80`) and put host nginx on `:80`/`:443` so Docker does not
   bypass the firewall. Example override:
   [`deploy/docker-compose.loopback-override.example.yml`](deploy/docker-compose.loopback-override.example.yml)
   (copy to `docker-compose.override.yml` on the host; gitignored).
4. Stripe Dashboard → Webhooks → `https://<domain>/api/saas/stripe/webhook` with:
   - `checkout.session.completed`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.payment_failed`
5. In Stripe → Settings → Billing → Customer portal, enable the portal so
   Settings → **Manage subscription** can deep-link customers to cancel/update
   payment methods.
6. Set monthly/yearly Price IDs (`STRIPE_SAAS_PRICE_MONTHLY` /
   `STRIPE_SAAS_PRICE_YEARLY`) for the paywall plan picker.

Paid customers manage billing from **Vault → GodMode Cloud** (Stripe Customer
Portal). Platform admins see customers under **Admin → SaaS** (plan, status,
last seen, Stripe link, disable access). `INITIAL_ADMINS` remain paywall-exempt
and are not blocked when a subscription lapses.

**Security gate:** Do not expose a hub publicly until `AUTH_ALLOW_ANONYMOUS=false`,
SaaS paywall or invite-only signup, and CORS locked to `WEB_ORIGIN`.

### Embeddings (shared host RAG)

Production SaaS attaches to a host embedder on `:8082` (`EMBEDDINGS_*` in
`.env.production`; see `deploy/.env.production.example` and
`deploy/hostinger.md`). Enable/Start/Stop on Cloud and hub is **Admin → Embeddings**
only; Local keeps per-user Memory controls.

### Clean host layout

Mental model:

- **App**: digest-pinned image via Compose (`GODMODE_IMAGE` in `.env.production`)
- **Data**: durable Docker volume for `PLATFORM_DATA_DIR` (never delete for upgrades)
- **Host**: thin git checkout of this repo for compose/scripts, plus local-only secrets

Keep on the host only (gitignored; never commit):

| Path | Purpose |
|------|---------|
| `deploy/.env.production` | Secrets + `GODMODE_IMAGE` pin |
| `deploy/.env` | Optional symlink to `.env.production` |
| `deploy/docker-compose.override.yml` | Machine port bind (loopback for host TLS proxy) |

Never publish Bridge port `3847` on the public internet.

### Test SaaS beside a private hub

Run a second compose project so family/private data stays on `private_hub`:

```bash
cp deploy/.env.saas-staging.example deploy/.env.saas-staging
# edit image digest (or omit to build from tree), secrets, Stripe test keys, SAAS_HOST_PORT=9080
cd deploy
docker compose -p godmode-saas -f docker-compose.saas-staging.yml --env-file .env.saas-staging up -d --build
# after a CI image digest is set in GODMODE_IMAGE, use pull instead of --build
stripe listen --forward-to http://127.0.0.1:9080/api/saas/stripe/webhook
```

Open `http://<host>:9080`, sign in as `INITIAL_ADMINS`, then in a private window:
Sign up → Continue to payment → return → create account.

Prefer a CI image over a local build: after merge to `main`, **Publish SaaS image**
pushes `ghcr.io/<org>/godmode:saas-staging` (and `sha-<commit>`). Set
`GODMODE_IMAGE` to that digest in `.env.saas-staging` and `up -d` without `--build`.
You can also run the workflow manually from Actions.

### Hub smoke test

After the container is up, verify core endpoints:

```powershell
.\scripts\hub-smoke-test.ps1 -BaseUrl http://127.0.0.1:3847
```

On VPS staging, point `-BaseUrl` at your internal Bridge URL (nginx → `127.0.0.1:3847`). Full launch validation still requires password sign-in, new-tenant bootstrap, and marketplace browse in the browser.

**Default landing:** signed-in users land on `/home` (welcome hub).

## Client (personal Docker)

1. Copy `deploy/.env.client.example` → `deploy/.env.client`.
2. Set `CLOUD_HUB_URL` to the **official** hub domain (marketplace authority).
3. Set `GODMODE_IMAGE` to the verified immutable release digest and run:

```bash
cd deploy
docker compose -f docker-compose.client.yml pull
docker compose -f docker-compose.client.yml up -d
```

Open http://localhost:8080. Sign in with email and password. Workspace data stays on your machine; credits and marketplace listings come from the hub.

## Image and native addons

The production image ([`deploy/Dockerfile`](deploy/Dockerfile)) is
`node:22-bookworm-slim` (**glibc**), not Alpine. Core `duckdb` (platform
analytics) and `better-sqlite3` ship as glibc natives built in-image.

Marketplace Local plugins load **in-process** in that container. If a plugin
depends on native modules (for example its own DuckDB), install or rebuild
those deps **against this image** (CI job or
`docker run --rm -v <plugin>:/plugin <godmode-image> npm ci`). Do not treat
host `npm install` on a different libc as the source of truth for Docker hubs.

### Plugin web CSP

Production nginx sets a strict `Content-Security-Policy`. Plugin UI bundles
resolve shared host modules (`react`, `@godmode/web-host`, …) through an
**inline import map** in `index.html`. CSP requires that map’s body hash:

- Vite writes `dist/.importmap-csp-hash` at build time
- `deploy/docker-entrypoint.sh` injects `'sha256-…'` into nginx `script-src`

**Contract for plugin authors:** browser bundles must run without
`'unsafe-eval'`. Do not call `ajv.compile`, `new Function`, or `eval` at
runtime in web code. Precompile validators (AJV standalone) or validate on
the bridge. First-party example: Sierra `playbook-schema` codegen.

## Data persistence

Both compose files mount `PLATFORM_DATA_DIR=/data` (Cloud + Users host DBs, per-account User DBs, workspace sandboxes).

That volume also contains native ObjectType tables, durable operation/audit
state (including leases, retries, cancellation, idempotency, and recovery),
event-consumer receipts, cross-database acquisition saga/outbox rows, and
Intelligence-authored plugins. Back up the entire platform data directory before
image upgrades, plugin lifecycle changes, or ObjectType schema changes. The
release updater coordinates SQLite backups for `Cloud.sqlite` (and legacy
`core.sqlite` when present), `Users.sqlite`, every User DB, and every workspace
tenant database, captures tenant workspaces and plugin locks, verifies integrity
and hashes, and stores the snapshot outside the active data volume before
replacement.

Native ObjectType evolution is additive only. Plugin uninstall removes runtime
visibility but retains native tables and Records, so uninstall is not an erasure
or space-reclamation operation. Verify `/api/health`, ObjectType discovery,
plugin navigation, a representative Record action, async recovery, and the
strict zero-debt audit after deployment; see
[docs/VERIFICATION.md](docs/VERIFICATION.md).

Startup reconciles installed-plugin ObjectTypes and seeds before serving tenant
traffic, recovers replay-safe leased operations, and starts tenant durable-event
relays. Include `/api/kernel/capabilities` in the post-deploy smoke check. For
revision identity checks, see
[docs/VERIFICATION.md](docs/VERIFICATION.md#z440-revision-and-image-identity).

## Intelligence on hub

New tenants get Intelligence with `backend=provider` (OpenAI-compatible). Users add API keys in **Vault → Inference** and configure the provider in **Agents → Pipeline**.

### Hub + local GGUF on the host GPU

The production image does not run CUDA. Run `llama-server` on the host and attach from the container:

```bash
cd deploy
docker compose -f docker-compose.hub-external-llm.yml pull
docker compose -f docker-compose.hub-external-llm.yml up -d
```

Requires `LLAMA_EXTERNAL=true`, a models bind-mount, and `host.docker.internal` → host gateway. See [docs/LOCAL_LLM.md](docs/LOCAL_LLM.md) for a recommended Gemma 4 26B / 16 GB GPU profile.

Optional: mount `./plugins:/plugins` and install via **Marketplace → Unofficial** using a container path such as `/plugins/my-plugin`. See [docs/MARKETPLACE.md](docs/MARKETPLACE.md#docker-hub-notes).

## Releases and updates

Nightly and stable artifacts are built from one validated commit. Production
compose files consume only digest-pinned images; the source-build path lives in
`deploy/docker-compose.dev.yml` and is not an update channel. Administrators can
review signed releases under **Admin → Updates** or apply them with the
host-side helper without granting Bridge access to Docker or the OS service
manager. See [docs/RELEASES.md](docs/RELEASES.md) for signing, snapshots,
readiness, rollback, bare-metal bundles, and offline updates.

## Hardware-bound marketplace plugins

Some domain packs require a **local connector** on the user's machine. See `apps/connector/README.md`. The hub/client Docker image runs the platform core only.

## Production VPS checklist

Generic origin hardening (any Ubuntu-class VPS + Docker):

- Ubuntu 22.04+ (or similar), Docker Engine + Compose plugin (not shared PHP hosting)
- Optional CDN/proxy in front of the app hostname (Full/strict TLS to origin when using Cloudflare)
- Firewall: SSH IP-restricted; 80/443 only; **never** publish Bridge `3847` (`deploy/ufw-origin.sh`)
- `deploy/.env.production` with real secrets (never commit)
- Digest-pinned `GODMODE_IMAGE`; durable `PLATFORM_DATA_DIR` volume
- Cron backups via `deploy/scripts/run-platform-backup.sh` (Docker volume +
  `scripts/backup/snapshot-platform.mjs`); offsite via operator download of a
  nightly stamp (`deploy/scripts/pull-platform-backup.sh`), optional `BACKUP_S3_*`
- Optional: external Postgres later for the Cloud plane at scale (not required for launch)

## Public site (Stripe business website)

Public copy ships inside **`apps/web`** (shadcn): Directory → Home resources in
the chat-first shell after that branch lands. Stripe business website stays the
apex URL (`https://godmode.software`). Set the same value as
`BUSINESS_WEBSITE_URL`.

**Target:** serve apex from the SaaS VPS so `/` is `ChatAppShell` with Bridge.
**Interim:** Cloudflare Pages `godmode-www` may still own apex (static only).
Do not enable chat-first on Pages without the apex cutover, or visitors get a
shell with no `/api`. Cutover:
[`deploy/godmode-software-apex.md`](deploy/godmode-software-apex.md). Legacy
Pages notes: [`deploy/cloudflare-pages-www.md`](deploy/cloudflare-pages-www.md).
Operator map: [`sites/www/README.md`](sites/www/README.md).

Visitors must reach Overview, Features, Pricing, Terms, Privacy, Security,
Contact, Refunds, Downloads, and Marketplace without a paid account (shell
public resources or legacy marketing routes until cutover).

## Public DNS launch gate

**Do not** point public DNS at SaaS until all are true:

1. Marketing site live and Stripe business URL accepted
2. Email verify + password reset working with production mail (`EMAIL_PROVIDER`)
3. Platform admin MFA enrolled and enforced on SaaS
4. CDN/proxy Full (strict) if used, origin security headers, HTTPS cookies, firewall locked
5. Durable rate limits + cron backups + tested offsite restore
6. SaaS coding on by default (#178; opt out with `PLATFORM_SAAS_ALLOW_CODE_ACCESS=false`); Local plugin path registration blocked by default
7. Live Stripe webhooks + Customer Portal verified on the public hostname
8. [docs/SECURITY.md](docs/SECURITY.md) and this file checklist signed off

Use a private LAN or staging compose project for iteration before public DNS.
