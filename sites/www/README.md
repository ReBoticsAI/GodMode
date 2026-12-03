# GodMode marketing site (public)

The public marketing / Stripe business website is built with **shadcn/ui** inside
`apps/web`, not as a separate CSS theme.

Feature copy lives in `docs/features/*.md` (also seeded into tenant platform wiki).
Public naming: `docs/NAMING.md` (Command Center + manifesto).

## Local

```bash
npm run dev -w @godmode/web
```

Marketing routes under `/www/*` **redirect into the chat-first shell** as public
Directory resources (`/?resource=site:…`). They render inside
`PublicResourcePanel` (Overview, Features, Pricing, …), not a standalone
`MarketingRoutes` chrome.

Open [http://127.0.0.1:5173/](http://127.0.0.1:5173/) (visitor shell) or deep-link
e.g. [http://127.0.0.1:5173/www/features](http://127.0.0.1:5173/www/features)
(redirects to `/?resource=site:features`).

| Legacy path | Shell resource |
|------|------|
| `/www` | `site:home` (Overview) |
| `/www/features` | `site:features` |
| `/www/features/:slug` | `site:features:{slug}` |
| `/www/pricing` | `site:pricing` |
| `/www/downloads` | `site:downloads` |
| `/www/marketplace` | `site:marketplace` |
| `/www/terms` | `site:terms` |
| `/www/privacy` | `site:privacy` |
| `/www/security` | `site:security` |
| `/www/contact` | `site:contact` |
| `/www/refund` | `site:refund` |

**Open Cloud** links to your app origin (override with `VITE_CLOUD_APP_ORIGIN`;
defaults to `https://app.godmode.software` in this monorepo's web build).

## Production (Cloudflare Pages)

Connect this repository to Cloudflare Pages and auto-deploy from `main`.
On marketing hosts (`VITE_MARKETING_AT_ROOT=true`), apex paths like `/features`
map the same way into the shell. See `deploy/cloudflare-pages-www.md`.
