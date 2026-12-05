---
slug: dms-and-channels
title: "DMs and channels"
section: "Platform and agents"
location: "Chat shell → Directory"
summary: "Discord-style Directory: the personal plane named for the signed-in user, Platform with top-level Wiki, Plugins, People, Agents, and one Chat plane that folds Cloud and Local lobbies with nested channel agents."
---
# DMs and channels

![DMs and channels screen in GodMode](/features/dms-and-channels.png)

Architecture: `docs/architecture/chat-first-shell.md`, `docs/architecture/chat-turn-loop.md`. Naming: `docs/NAMING.md`.

The chat shell uses a Discord-style Directory with these planes:

1. **<firstName>** (personal plane). Dashboard, **Digital <firstName>** (persona twin chat plus Workflows / Hooks / Schedules / Events / Benchmarks / Knowledge), Tasks, Calendar, Vault, Canvas, and Contacts. Canvas exposes Write as a kind beside Image, Video, and Audio. Notifications open from the header bell.
2. **Platform**. **Intelligence**, top-level **Wiki** beside Settings, Browse **Marketplace**, and the remaining platform pages.
3. **Plugins**. Installed workspace plugins (plugin-owned Structure departments such as Pulse).
4. **Chat**. One Directory group that folds Cloud lobby channels (`#general`, `#dev`, `#roadmap`, `#support`) and the Local `#local` room. Each channel nests its built-in agent as a tree child with the same slug and a robot icon. The old `#thegame` channel and its bot are deleted.
5. **People**. Active members of the current workspace only. Directional contacts live under the personal plane's Contacts row and are not People.
6. **Agents**. Specialized and coding agents you create (not Intelligence, not the persona, not channel bots).

Channel agents live under their channel row (`@slug`), not in **Agents**.

## Channel agents

Each public channel slug maps 1:1 to a real agent id: `channel-{slug}` (for example `channel-local`, `channel-general`).

- **Chat channel row** — Opens the shared public thread (everyone in the lobby). Selecting it also focuses that channel agent for the drawer surfaces reached from its nested rows.
- **Nested slug under the channel (robot icon)** — Opens a private DM with that channel’s built-in agent (same destination as mentioning the agent in chat with `@slug`).
- **`@general` / `@local` in the public channel** — Keeps the message in the lobby and mirrors it into the 1:1 DM with that channel agent so the agent can answer or act about the channel.

- Seeded on the operator tenant at bootstrap (local + Cloud lobby agent ids on every install; public Cloud lobby rooms only on SaaS).
- Bound onto the public conversation as `member_kind='agent'`.
- Channel agents use full agent tooling (not persona / Digital You tooling).

## Roles

Public channels use **Admin**, **Moderator**, **Member**, and **Visitor** (private DMs/groups still use `owner` where needed; treat owner like admin for groups).

| Role | Read messages | Post (with entitlement) | Moderate others’ messages | Edit channel-agent content | Assign roles |
|------|---------------|-------------------------|---------------------------|----------------------------|--------------|
| Admin | yes | yes | yes | yes | yes |
| Moderator | yes | yes | yes | no | no |
| Member | yes | yes | no | no | no |
| Visitor | yes | no | no | no | no |

- Platform / install admins (`users.is_admin`) are seeded as **Admin** on public channels.
- First successful post upserts membership as **Member** (does not demote Admin or Moderator).
- No membership row means effective **Visitor** (read-only lookers, including temporary users).
- Visitors can view public resource surfaces; writes to channel-agent owned resources return 403 unless Admin.

## Read vs write

- Public lobby channels remain openly readable through their HTTP endpoints (including scrapable / SEO-friendly Cloud lobby endpoints on SaaS), but the chat-first visitor shell does not list channels.
- Message APIs for public channels return `@username` when the sender has claimed a Cloud handle, otherwise `display_name`. Emails are never returned on public-facing paths.
- Cloud-wide `@username` lives in `public_handles` (humans and seeded public agents such as `@general` / `@intelligence`). Claiming is optional in Settings → Profile. Mentions like `@qa_alpha` resolve across the GodMode Cloud ecosystem.
- **Sending** in public channels requires a signed-in user with a GodMode Cloud seat, Seller account, or paid GodMode Inference pack (free trial alone is not enough). Temporary visitors stay in Intelligence chat and cannot post.
- Agent DMs (Intelligence / Home persona) still use the normal Inference / trial path for orientation chat.

## Storage

- **Local rooms** (`#local`, DMs, groups): host **Users** hub SQLite (`Users.sqlite` under the Bridge data dir). Tables: `dm_conversations`, `dm_messages`, `dm_conversation_members`, attachments/blobs as needed.
- **Cloud lobby** (`#general`, …): same table shape on **GodMode Cloud’s** Users hub when `DEPLOYMENT_MODE=saas`. Local clients do not store Cloud lobby history as SoR; they fetch via `/api/dm/public-lobby` and `/api/dm/cloud-lobby/:slug/messages` when online.
- Channel agents live in the operator tenant `ai_agents` table; tool execution remains on tenant stores until a later unification.

See [[chat-panel]].
