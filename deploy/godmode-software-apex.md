# godmode.software apex cutover (chat-first)

Chat-first shell needs **same-origin Bridge**. Cloudflare Pages can ship the
Vite SPA, but it cannot answer `/api/*`. Apex must therefore terminate on the
SaaS origin (Hostinger VPS behind Cloudflare), not on Pages alone.

## Live topology (verify before changing DNS)

Probe with:

```bash
node deploy/scripts/check-godmode-software-hosts.mjs
```

Expected **before** cutover (2026-12-01):

| Host | Origin | `/api/health` |
|------|--------|---------------|
| `godmode.software` / `www` | Cloudflare Pages project `godmode-www` | HTML SPA fallback |
| `godmode-www.pages.dev` | Same Pages project | HTML SPA fallback |
| `app.godmode.software` | Cloudflare → Hostinger VPS (`72.60.119.216`) | JSON `saas: true` |

Authoritative NS: Cloudflare (`benedict` / `maleah`). A Hostinger DNS zone may
still list an apex A to a Hostinger IP; it is **not** authoritative while NS
point at Cloudflare.

## Target topology

| Host | After cutover |
|------|----------------|
| `godmode.software`, `www.godmode.software` | Orange-cloud A/AAAA (and www CNAME) to the **same SaaS VPS** as `app` |
| `app.godmode.software` | Unchanged alias of that origin |
| Pages `godmode-www` | Disconnect apex/www custom domains; keep for previews or delete later |

Session cookies are host-only today (`SameSite=Lax`, no `Domain=`). Do not leave
the SPA on Pages while calling `app` APIs; auth will not stick across hosts.

## Preconditions

1. **Slice 2 complete** (no DNS): chat-first image promoted to
   `app.godmode.software` per
   [`godmode-software-saas-promote.md`](godmode-software-saas-promote.md).
   Probe shell fingerprint on `app` is `chat-first`; `/api/health` is Bridge JSON.
2. Pages `godmode-www` production remains frozen or still serves pre-chat assets
   while it owns apex.
3. `WEB_ORIGIN` on the VPS includes apex and www (and still `app` while dual-hosted):

   ```text
   WEB_ORIGIN=https://godmode.software,https://www.godmode.software,https://app.godmode.software
   ```

4. Stripe business website and `BUSINESS_WEBSITE_URL` remain `https://godmode.software`.
5. Operator has Cloudflare Dashboard access for the `godmode.software` zone and the Pages project.
6. **Live DNS change is approved:** Project coordinator has relayed explicit user
   confirmation. Do not mutate Cloudflare DNS or Pages custom domains without that.

## Cutover steps (Slice 3; DNS)

1. Confirm SaaS origin health: `https://app.godmode.software/api/health` → JSON ok
   and shell fingerprint `chat-first`.
2. In Cloudflare DNS, set apex **A** (and **AAAA** if used) to the VPS public
   address (`72.60.119.216` / current Hostinger IPv6). Proxy **on** (orange cloud).
3. Point `www` at apex (`CNAME` to `godmode.software`) or the same A/AAAA, proxied.
4. Remove `godmode.software` and `www.godmode.software` as custom domains on the
   Pages project `godmode-www` so Pages no longer claims those hostnames.
5. Recreate / restart Compose on the VPS only if `WEB_ORIGIN` or public URL envs
   changed (`docker compose --env-file .env.production -f docker-compose.prod.yml up -d`).
6. Re-run `node deploy/scripts/check-godmode-software-hosts.mjs`. Apex
   `/api/health` must be JSON; shell fingerprint `chat-first`. Asset hashes may
   match `app` (same image).
7. Browser: open `https://godmode.software` signed-out → visitor chat shell;
   Signup / Login; Directory → Home resources; no Graph lander chrome.
8. Spot-check `https://app.godmode.software` still works for existing bookmarks.

## Rollback

1. Re-attach apex/www custom domains on Pages project `godmode-www`.
2. Restore prior DNS records that targeted Pages (Cloudflare usually recreates
   them when custom domains are re-added).
3. Apex returns to static marketing / previous SPA without Bridge.

Rollback restores the pre-chat-first marketing host. It does not by itself roll
back the SaaS container image.

## Related docs

- [`godmode-software-saas-promote.md`](godmode-software-saas-promote.md) (Slice 2; app pin, no DNS)
- [`cloudflare-pages-www.md`](cloudflare-pages-www.md) (Pages project; freeze / transitional)
- [`cloudflare-app-edge.md`](cloudflare-app-edge.md) (CDN in front of SaaS)
- [`hostinger.md`](hostinger.md) (VPS / embeddings notes)
- [`../sites/www/README.md`](../sites/www/README.md)
- [`../docs/CHAT_FIRST_SHELL.md`](../docs/CHAT_FIRST_SHELL.md)
