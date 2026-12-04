# Chat-first site migration

Status: implemented on `feat/chat-first-shell`.

Issue: #873
Parent: #867

## Outcome

The marketing site lives inside the chat-first shell. `godmode.software` and root `/` land in `ChatAppShell`; there is no separate marketing page chrome. Visitors get a read-only public plane above the personal **You** plane.

## Decisions

- Retire the page chrome, not `apps/web`. The package stays as the Vite build target and component home.
- Root `/` replaces `MarketingRoutes`.
- Public **Home** sits above **You** in the Directory. Home holds Overview, Features, Marketplace, Pricing, Downloads, Security, Contact, Terms, Refunds, Privacy, and GitHub, with feature details under Features and seller storefronts under Marketplace.
- Resources open inside the shell as panels, drawers, or Canvas surfaces.
- Legacy `/www/*` and old marketing paths redirect into the shell with a resource ID.
- `AuthGate` stays an in-chat embedded card or dialog.

## Visitor envelope

Visitors get one Intelligence thread pinned to GodMode Inference Auto, read access to public resources, and read-only Cloud and This install channel listings. They get no You plane, persona agent, coding agents, channel-agent chat, Canvas, Structure, Vaults, admin surfaces, private DMs, chat history, or general writes.

The boundary is server enforced, not just hidden UI. Bridge rejects non-Intelligence agent turns and model overrides for visitor sessions.

## Shipped

- Visitor-aware `ChatAppShell` and public resource tree.
- Deep-link redirects into shell resources.
- Read-only Wiki and Marketplace wrappers.
- Onboarding stays in the shell through `AuthGate` and the onboarding Browser stage.

## Non-goals

- Physical removal of `apps/web`.
- A separate visitor frontend.
- OS rewrite or Linux distro build.

## Related

- [../CHAT_FIRST_SHELL.md](../CHAT_FIRST_SHELL.md)
- [../architecture/index.md](../architecture/index.md)
