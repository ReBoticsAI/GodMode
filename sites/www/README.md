# GodMode public site (apex)

The public brand site is built with **shadcn/ui** inside `apps/web`, not as a
separate CSS theme. Feature copy lives in `docs/features/*.md` (also seeded into
tenant platform wiki).

## Chat-first target

After the chat-first shell lands, `https://godmode.software` should open
`ChatAppShell` with public Directory → Home resources (Overview, Features,
Marketplace, Pricing, Downloads, Security, Contact, Terms, Refunds, Privacy,
GitHub). That requires apex on the **SaaS origin** (Bridge + static), not
Pages alone. Cutover: [`deploy/godmode-software-apex.md`](../../deploy/godmode-software-apex.md).

## Live hosting (2026-12-01)

| Host | Serves today |
|------|----------------|
| `godmode.software` / `www` | Cloudflare Pages project `godmode-www` (static SPA) |
| `godmode-www.pages.dev` | Same Pages project |
| `app.godmode.software` | Hostinger VPS behind Cloudflare (hub SaaS + Bridge) |

Probe: `node deploy/scripts/check-godmode-software-hosts.mjs`.

## Local

```bash
npm run dev -w @godmode/web
```

Open [http://127.0.0.1:5173/](http://127.0.0.1:5173/) for the chat shell.
Legacy marketing paths under `/www` redirect into shell public resources on the
chat-first branch. Older docs may still say `/www` is the marketing tree.

| Legacy path | Shell resource |
|-------------|----------------|
| `/` or `/www` | Home / Overview |
| `/www/features` | Features |
| `/www/features/:slug` | Feature detail |
| `/www/pricing` | Pricing |
| `/www/downloads` | Downloads |
| `/www/marketplace` | Marketplace |
| `/www/terms` | Terms |
| `/www/privacy` | Privacy |
| `/www/security` | Security |
| `/www/contact` | Contact |
| `/www/refund` | Refunds |

**Open Cloud** / signup still may deep-link the app origin
(`VITE_CLOUD_APP_ORIGIN`, default `https://app.godmode.software`) until apex
and app share one origin and optional shared cookie domain.

## Production

1. Freeze Pages `godmode-www` production, then promote the chat-first SaaS image
   so `app.godmode.software` matches Local (**no DNS**):
   [`deploy/godmode-software-saas-promote.md`](../../deploy/godmode-software-saas-promote.md).
2. After approved DNS: cut apex from Pages to the SaaS VPS
   ([`deploy/godmode-software-apex.md`](../../deploy/godmode-software-apex.md)).
3. Disconnect apex/www custom domains from Pages `godmode-www`.
4. Keep Stripe business website on `https://godmode.software`.

Pages build settings (previews / rollback / freeze):
[`deploy/cloudflare-pages-www.md`](../../deploy/cloudflare-pages-www.md).
