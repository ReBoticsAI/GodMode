---
slug: digital-you
title: "Digital You"
section: "Platform and agents"
location: "Directory → User → Digital <firstName>"
summary: "Your twin inside GodMode: shown as Digital <firstName>. Chat plus a Directory subtree (Workflows, Hooks, Schedules, Events, Benchmarks, Knowledge) are one plane."
---
# Digital You

![Digital You screen in GodMode](/features/digital-you.png)

**Digital You** is your twin inside GodMode. In the Directory it appears under **<firstName>** as **Digital <firstName>** (for example Digital Alex), with a bot icon. That row opens chat with the persona agent (`user-{id}`).

**Workflows**, **Hooks**, **Schedules**, **Events**, **Benchmarks**, and **Knowledge** live in that row’s Directory subtree and open in the unified drawer. Personal **Tasks**, **Calendar**, and **Vault** sit beside the Digital row under User. The twin uses the same **user-owned** Calendars and Tasks SoR as the human (`sharesUserTooling`). There is no parallel agent calendar to migrate. The old chat Profile tab strip is retired.

Architecture: `docs/architecture/digital-you.md`. Naming: `docs/NAMING.md`.

It learns your voice and conventions. It guides you when you are here and stands in when you are not. It is distinct from Intelligence (platform growth) and from specialized or channel agents (focused execution).

Stand-in quality **compounds with use**: Reflection, profile and saved memories build a model of how you think and decide. It is usable immediately as a sounding board; it is not a finished auto-coverage product on day one. Deeper stand-in automation is tracked under roadmap #79.

## Where to open

Directory → **<firstName>** → **Digital <firstName>** (chat). Expand that row for Workflows / Hooks / Schedules / Events / Benchmarks / Knowledge. Tasks and Calendar are sibling rows on the personal plane.

## Agent notes

- Do not conflate the persona with Intelligence.
- Route personal judgment, voice and stand-in work here.
- Route platform setup, structure mutation and plugin build to Intelligence ([[intelligence]]).
- Treat replies as the user’s perspective draft, not irreversible authority without human/Authority bounds.
