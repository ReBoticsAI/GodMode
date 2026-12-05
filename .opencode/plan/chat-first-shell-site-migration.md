# Migrate the marketing site into the chat-first shell

Status: ready to implement
Date: 2026-11-28
Repo: `C:\Users\dane\Desktop\GodMode`
Branch: `feat/chat-first-shell`

## Decisions

1. Retire the page chrome, not the `apps/web` package. `apps/web` stays as the Vite build target and component home.
2. Root `/` fully replaces `MarketingRoutes`. `https://godmode.software` lands in `ChatAppShell`.
3. The marketing site migrates into the chat app. All information currently on the site stays available to visitors.
4. The Directory gains a public **Home** section above the personal plane. The former Home plane is renamed **You**. Public Home contains Overview, Features, Marketplace, Pricing, Downloads, Security, Contact, Terms, Refunds, Privacy, and GitHub, with feature details under Features and seller storefronts under Marketplace.
5. Visitor onboarding, the Platform Tour, and the data connection phase all happen in the same shell.
6. Visitor mode is a read-only public capability envelope. Intelligence is the only chat agent. Visitors do not get the Digital You persona, coding agents, channel-agent chat, Canvas, Structure, Vaults, admin surfaces, private conversations, or general write actions.
7. Visitors get read access to Cloud and This install channel listings without chat access to the channel agents. They get read access to Wiki and Marketplace. Prefer the existing shell renderers when they can run read-only. Use the migrated marketing resource renderers when a shell renderer exposes private records, mutations, or signup and seller flows.
8. Visitor chat is pinned to GodMode Inference - Auto. Visitors have no model picker and no provider or profile selection.
9. Visitors have no chat history surface. They see only the active Intelligence conversation. There is no conversation list, archive, restore, reopen, or transcript import into a new account. Durable onboarding state lives in kernel objects, not visitor-visible history.
10. The OS architecture is a separate plan and is not part of this work.

## Sources of truth

- `docs/CHAT_FIRST_SHELL.md`: shell layout, drawer rules, composer behavior, thread model.
- `apps/web/src/components/chat-shell/ChatAppShell.tsx`: shell entry.
- `apps/web/src/App.tsx`: route to shell wiring and `floatingSurfaceForPath` redirect pattern.
- `apps/web/src/pages/marketing/MarketingRoutes.tsx`: public pages to migrate into resources.
- `apps/web/src/pages/AuthGate.tsx`: `embedded` mode for in-chat signup.
- `docs/features/godmode-inference.md`: platform supply as onboarding bridge, user supply as destination.
- `apps/bridge/data/ai/skills-bootstrap/fill-inference/SKILL.md`: provider order, secure key capture, handoff rule.
- `docs/features/browser-stage.md`: watch, pause, take over, resume in Canvas.
- `docs/features/computer-use.md`, `docs/features/cli-harness-agents.md`: Local and Cloud capability gaps.
- `AGENTS.md`: kernel boundaries, verification commands, conventions.
- `.github/workflows/release-validation.yml`: actual CI gate.

## Phase 1: migrate the public site into shell resources

- Add a visitor-aware `ChatAppShell` mode when there is no authenticated user.
- Root `/` renders the visitor shell instead of `MarketingRoutes`.
- Keep `apps/web` as the package. Move the marketing content into shell resources, not a separate page chrome.
- Convert current marketing pages into stable resource IDs under the public Directory → Home section:
  - Overview, Features, Marketplace, Pricing, Downloads, Security, Contact, Terms, Refunds, Privacy, and GitHub
  - Feature detail pages as children of Features
  - Seller storefronts as children of Marketplace
- The Directory has two adjacent planes: public **Home** above **You**. `You` keeps the persona twin, Documents, Calendar, Tasks, and Knowledge. Public Home holds all former marketing content.
- Resources open inside the shell: in-panel, drawer, or Canvas surface. No separate marketing layout.
- Preserve deep links by redirecting legacy `/www/*` and old marketing paths into the shell with a resource ID, using the existing `floatingSurfaceForPath` pattern.
- Intelligence uses the migrated resource content as grounded reference material, so chat answers match what the visitor can see.
- `AuthGate` stays as an in-chat embedded card or dialog. Signup does not leave the conversation.

### Visitor capability envelope

Visitor mode is a read-only public shell with one chat agent. Treat this as a server-enforced boundary, not only hidden UI.

Allowed for visitors:

- One active Intelligence chat thread, pinned to GodMode Inference - Auto. No other agent and no model selection.
- Read every public resource under Directory → Home: Overview, Features, Marketplace, Pricing, Downloads, Security, Contact, Terms, Refunds, Privacy, GitHub, feature detail pages, and seller storefronts.
- Read Cloud and This install channel metadata as listings. A channel row may open a read-only detail panel with public channel information. It must not open a conversation, send a message, or possess the channel agent.
- Read Wiki and Marketplace in the shell. Prefer the existing shell renderers when they are safe and read-only. Use migrated public resource renderers when a shell renderer exposes private records, write controls, purchasing, seller onboarding, or link flows.
- Use the in-chat `AuthGate` to create an account.

Denied for visitors:

- The `You` plane, the persona twin, the `Visitor` or Digital You agent, Documents, Calendar, Tasks, Knowledge, and Profile tabs.
- Coding agents and all other specialized agents: Claude Code, Codex, Cursor, Gemini, OpenCode, and channel agents.
- Chat turns, tool calls, or agent possession for any agent other than Intelligence.
- Model switching, provider selection, and custom profile selection.
- Chat history: conversation list, previous threads, archive, restore, reopen, and transcript import into a new account.
- People, contact search, private direct messages, and group creation.
- Canvas, Browser, Computer, and general document, code, image, video, or audio tabs.
- Structure, Personal Vault, Platform Vault, API key browsing, Settings, Admin, inference supply, records, and seller link flows.
- Any durable write outside the explicit onboarding contracts in Phase 2.

Implementation constraints:

- Add one visitor capability resolver and use it in the Directory, Apps menu, surface dispatcher, chat target selection, and route guards. Client filtering improves presentation only.
- Extend the public chat entitlement so Bridge rejects non-Intelligence agent turns for temporary visitors, including channel-agent and coding-agent IDs.
- Hide and disable model picker controls for visitors, and reject model overrides from temporary sessions in the chat request path. Visitor turns resolve to `godmode/auto` only.
- Do not render chat history for visitors and do not expose history endpoints to temporary sessions. Onboarding resume uses the declared kernel contracts instead of transcript history.
- Public channel reads may return listing metadata for visitors. Conversation creation, artifact reads, agent possession, and channel chat stay authenticated capabilities.
- Wiki and Marketplace visitor wrappers disable editing, publishing, purchasing, seller onboarding, link flows, and private lists.
- The onboarding Browser stage is a dedicated host-restricted signup surface launched by Intelligence. It is not the general Canvas app and does not grant browser or computer tabs to visitors.
- Secure key capture during onboarding uses `ask_user_secure` and the onboarding key contracts. It does not grant Personal Vault, Platform Vault, or API key browsing.

## Phase 2: visitor onboarding workflow

Make onboarding a durable workflow, not a loose prompt sequence. All durable state crosses the ObjectType kernel.

New or extended contracts:

- `VisitorSession`: anonymous identity, consent, locale, entry point.
- `OnboardingRun`: step state, retries, resume, skip flags.
- `InferenceSignupStep`: per provider status, allowed hosts, completion evidence.
- `VaultKeyConnect`: secure key capture result, no key material in chat.
- `UserInferenceSupply`: connected supply, probe results, capable threshold, plane state.
- `PlatformTourState`: skippable tour progress.
- `DataConnectorGrant`: app connections and import jobs.
- `AggregateTelemetryConsent`: what may be anonymized and aggregated.

Flow:

1. Visitor lands in chat. Intelligence explains GodMode and offers the public resource tree.
2. Intelligence asks for the email to use for Inference accounts.
3. Intelligence opens the dedicated onboarding Browser stage, not the general Canvas app, and runs provider signup site by site while the user watches.
4. Use the existing order: Groq first, then OpenCode Big Pickle, then Google AI or OpenRouter, then paid supported providers.
5. CAPTCHA and email verification escalate to the human. Never invent passwords.
6. API keys go through `ask_user_secure` into the onboarding key contracts and User Vault. Full keys never appear in chat and visitors do not browse Vault apps.
7. Once User Inference is capable and the session is no longer a visitor, switch that user from `godmode/auto` to `user/auto` and disable GodMode Inference for them. Visitors stay pinned to `godmode/auto`. Admins stay exempt.
8. Offer the Platform Tour. It is skippable and progress is persisted.
9. Move into the data phase: connect apps, import data, or have Intelligence build a connector through a plugin.

Guardrails:

- Visitor sessions cannot write platform data outside the explicit onboarding contracts.
- Visitor chat targets are Intelligence-only at both UI and Bridge layers.
- Browser actions stay inside `allowHosts` with `maxSteps` and confirm gates.
- Mutation routes and AI tools stay kernel dispatched or documented protocol exceptions.
- New static `write: true` tools require an inventory entry, but prefer generated ObjectType actions.

## Phase 3: data and aggregate learning

- Treat every durable capability as structured `Record`s, not chat transcript exhaust.
- Data sources: tasks, documents, events, people, agents, grants, connectors, tool outcomes, and runtime evidence.
- Raw data stays tenant scoped.
- Aggregation uses allowlisted fields, anonymization, and aggregate-only consumption by Admin Platform Agents.
- Consent is explicit and recorded in `AggregateTelemetryConsent`.
- No raw Vault secrets, chat bodies, or private record bodies enter aggregate channels.
- Plugins declare what domain signals they contribute to the aggregate layer.

## Phase 4: Local versus Cloud parity tracking

- Add a capability registry with IDs shared by Local Bridge, Desktop, Hub, and SaaS Cloud.
- Publish a human matrix from the registry, for example `docs/DEPLOYMENT_PARITY.md`.
- Health endpoint exposes supported capabilities per deployment mode.
- Same ObjectType and action contracts everywhere. Only adapters differ.
- Known gaps to track:
  - Browser stage: Local works with Playwright and takeover; Cloud gated until disposable jobs (#780).
  - Computer Use: Local Docker desktop; Cloud gated until disposable jobs.
  - CLI harness agents: Cloud can install the Directory agents, but CLI turns need the user's Local Bridge or a disposable box.
  - Local plugins: allowed locally, restricted in SaaS.
  - GodMode Inference Admin supply: onboarding plane only, never mixed with User Inference.
- Rule: a feature is not done until both deployment modes implement the capability or a documented bridge path exists.
- CI should fail when a new capability is registered for only one deployment mode without an explicit waiver.

## Phase 5: repository hygiene and ship

- Branch `feat/chat-first-shell` is ahead of its remote by 6 commits, with a large dirty working tree on top.
- Commit in logical slices, not one sweep:
  - chat shell UI and resource routing
  - inference supply, signup workflows, secure key capture
  - CLI harness agents and harness profiles
  - Computer stage and Browser stage additions
  - session compaction and lean Auto tool packs
  - Local versus Cloud parity matrix
  - telemetry consent and aggregate data contracts
  - `AGENTS.md`
- Before push: `npm run audit:cursor-attribution`, `npm run test:gate`, then the CI extras that `test:gate` does not cover: compose config, Docker build, `/api/health` smoke.
- No Cursor co-author trailers or IDE attribution footers.
- Push `feat/chat-first-shell` and open or update the PR against `main`.

## Acceptance criteria

- `godmode.software` roots into the chat shell with no marketing page chrome.
- Visitors can browse all former site content from the public Directory → Home section above You.
- Visitors see read-only Cloud and This install channel listings, with no channel-agent chat, no channel-agent possession, and no private channel artifacts.
- Visitors can read Wiki and Marketplace in the shell, with no write controls, private records, purchasing, seller onboarding, or link flows.
- Visitors have no `You` plane, Digital You agent, coding agents, Canvas, Structure, Vaults, admin surfaces, People, private DMs, or general write actions. Intelligence is the only available chat agent.
- Visitor chat is pinned to GodMode Inference - Auto. There is no model picker, provider choice, or profile choice.
- Visitors have no chat history surface, previous threads, archive, restore, reopen, or transcript import into a new account.
- A visitor can go from first chat to User Inference supply, handoff, tour, and first data connection without leaving the shell.
- All durable onboarding state is kernel backed and resumable.
- Local and Cloud capability differences are documented, tracked, and gated.
- All local changes are committed, validated, and pushed.

## Non-goals

- No Linux distro build or OS rewrite.
- No physical removal of `apps/web`.
- No raw user data in aggregate channels.
- No separate Local and Cloud product codebases.

## Open questions

- What is the minimum User Inference supply that counts as capable?
- Which public resources must be available before signup, and which can unlock after signup?
- Should visitor sessions persist across reloads and devices?
- Resolved: the public section is Home and the personal plane is You.
