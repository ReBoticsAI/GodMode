# Slice 2: promote chat-first to SaaS app (no DNS)

Goal: `https://app.godmode.software` matches Local `ChatAppShell` while apex
stays on Cloudflare Pages until an approved Slice 3 cutover.

**Do not change Cloudflare DNS, Pages custom domains, or apex A/AAAA in this
slice.** Apex cutover is [`godmode-software-apex.md`](godmode-software-apex.md)
and needs explicit Project coordinator approval after the user confirms.

## Why this slice exists

Chat-first (#875 / `feat/chat-first-shell`) ships the shell in the web build.
The SaaS image must include that build before apex can move onto the VPS.
Promoting the image to `app` first proves shell + Bridge on one origin without
touching the brand hostname.

## Preconditions

1. PR #875 (or equivalent chat-first branch) is merge-ready or already on the
   release ref that CI will image.
2. CI has published an immutable `ghcr.io/.../godmode@sha256:…` digest that
   includes the chat-first web build.
3. Operator can pin on the Hostinger VPS (`deploy/.env.production`, Docker
   Compose). Helper: [`../scripts/update/godmode-saas-pin.sh`](../scripts/update/godmode-saas-pin.sh).
4. Pages project `godmode-www` production deploys are **frozen** (below) so a
   `main` merge does not put a Bridge-less shell on `godmode.software`.

## Freeze Pages before merging chat-first to `main`

While apex custom domains still attach to Pages:

1. Cloudflare Dashboard → Workers & Pages → `godmode-www`.
2. Pause automatic production deployments, or pin Production to the last known
   good marketing deployment (asset hash from
   `node deploy/scripts/check-godmode-software-hosts.mjs`).
3. Keep Preview deployments if useful; they must not own apex/www.
4. Record the frozen deployment id / asset hash in the ops log.

If Pages auto-deploys chat-first while still owning apex, visitors get a shell
with no `/api`. Prefer freeze over that window.

## Promote steps (SaaS app only)

1. Capture the current pin and health:

   ```bash
   # on VPS
   grep '^GODMODE_IMAGE=' /opt/godmode/deploy/.env.production
   curl -sS https://app.godmode.software/api/health
   ```

2. Pin the chat-first digest (example):

   ```bash
   /opt/godmode/deploy/../scripts/update/godmode-saas-pin.sh \
     'ghcr.io/reboticsai/godmode@sha256:REPLACE_WITH_CHAT_FIRST_DIGEST'
   ```

   Or manually rewrite `GODMODE_IMAGE`, then:

   ```bash
   cd /opt/godmode/deploy
   PRIOR="$GODMODE_IMAGE"
   docker compose --env-file .env.production -f docker-compose.prod.yml pull
   docker compose --env-file .env.production -f docker-compose.prod.yml up -d
   ./scripts/prune-old-images.sh --previous "$PRIOR"
   ```

3. Optional dual-host CORS prep (safe before DNS; apex Origin is already
   allowed via Bridge `MARKETING_CORS_ORIGINS`, but listing every live product
   host keeps CSRF/`WEB_ORIGIN` explicit):

   ```text
   WEB_ORIGIN=https://godmode.software,https://www.godmode.software,https://app.godmode.software
   ```

   Leave `WEB_PUBLIC_URL` / `AUTH_PUBLIC_URL` on `https://app.godmode.software`
   until Slice 3/4. Recreate Compose only if you change env.

4. Verify from any machine:

   ```bash
   node deploy/scripts/check-godmode-software-hosts.mjs
   ```

   Expect:

   | Host | `/api/health` | Shell fingerprint |
   |------|---------------|-------------------|
   | `app.godmode.software` | Bridge JSON `saas` | `chat-first` |
   | `godmode.software` / `www` | SPA HTML (Pages) | usually `pre-chat` while frozen |
   | `godmode-www.pages.dev` | SPA | frozen marketing / preview |

5. Browser on `https://app.godmode.software` (signed out): visitor chat shell,
   Signup / Login, Home public resources. No Graph lander. Signed-in: Local
   parity for Directory / drawer / Canvas Write.

## Rollback (app image only)

Re-pin the previous `GODMODE_IMAGE` digest with the same pin script. Does not
touch DNS or Pages.

## After Slice 2 succeeds

1. Keep Pages frozen until Slice 3 approval.
2. Follow [`godmode-software-apex.md`](godmode-software-apex.md) only after the
   Project coordinator relays explicit user confirmation for live DNS.
3. Probe again until apex `/api/health` is Bridge JSON and shell is `chat-first`.

## Related

- [`godmode-software-apex.md`](godmode-software-apex.md) (Slice 3 DNS cutover)
- [`cloudflare-pages-www.md`](cloudflare-pages-www.md) (Pages freeze / disconnect)
- [`cloudflare-app-edge.md`](cloudflare-app-edge.md)
- [`hostinger.md`](hostinger.md)
- [`../docs/CHAT_FIRST_SHELL.md`](../docs/CHAT_FIRST_SHELL.md)
