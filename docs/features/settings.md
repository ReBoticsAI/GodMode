---
slug: settings
title: "Settings"
section: "Social and extension"
location: "Directory → Settings"
summary: "Account, appearance, storage, and session settings. Vault is a separate Directory row."
---
# Settings

![Settings screen in GodMode](/features/settings.png)

Architecture: `docs/architecture/chat-first-shell.md`, `docs/architecture/auth-tenancy.md`. Naming: `docs/NAMING.md`.

Settings covers account, appearance, storage, and session preferences. Cloud, subscriptions, connections, wallets, marketplace, and secrets live on **Vault** (Directory row under your personal plane).

## Tabs

- **General**: account, MFA, appearance, session, and a link to Vault
- **Storage**: database / data-store usage, workspace data export (SaaS owners)

## Vault

All user-facing credentials live on one page (`/vault`):

- **GodMode Cloud** (SaaS seat billing / Stripe Customer Portal)
- **Inference → Subscriptions** (for example Cursor)
- **Inference → API Keys** (OpenAI, Anthropic, OpenRouter, Groq, Together)
- **Inference → Search** (Exa)
- **Integrations** (GitHub App)
- **Wallets & Accounts** and **Marketplace**
- **All Secrets** (account scope plus user scope)

Agents resolve LLM and Exa keys as **agent scope → account scope**. Internal `platform`, `user`, and `agent` scopes are unchanged; see [[vault]].

Deep links: `/vault?tab=cloud|inference|integrations|wallets|marketplace|secrets` (Inference: `&sub=subscriptions|api-keys|search`).

Legacy `/settings/vault?vault=…` and `/settings/platform?tab=vault&…` redirect into Vault.

## Storage tab

- **Storage usage**: database and data-store sizes (monitor growth before trimming or upgrading stores)
- **Workspace data**: owner self-serve SQLite export on SaaS hosts (download a consistent snapshot to run GodMode locally)

Deep link: `/settings/platform?tab=storage`.

Legacy `/vault?tab=storage` redirects here.

## Where to open

**Directory → Settings** in the drawer. Legacy `/settings` and `/settings/platform` redirect into the shell.

Admin surfaces (including Updates) live under admin settings for privileged users ([[admin-updates]]).
