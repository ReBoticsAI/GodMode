# AI Elements Full App Conversion

Status: surface conversion complete on `feat/chat-first-shell`. Docs refreshed. Feature images pending. Video assets tracked in a separate issue.

Epic: #905
Base: `feat/chat-first-shell`
Decision: AI Elements is the visual system for the entire web app, including marketing and public pages. shadcn and Base UI stay as the internal primitive layer. Do not add TUFFUI, a second icon family, or an unrelated motion dependency.

## Audit

Current web app:

- 130 page components under `apps/web/src/pages`.
- 14 marketing pages.
- 8 admin panels.
- 52 AI settings panels.
- 46 feature images in `apps/web/public/features`, mirrored in `docs/assets/features`.
- Hero video: `apps/web/public/marketing/godmode-hero.webm`.
- README demo: `docs/assets/readme/demo.gif` and `demo.webm`.
- 4 files import AI Elements primitives today: `ChatTurn`, `IntelligencePanel`, `MessageBubble`, `MessageThread`.
- 178 files import core shadcn primitives.

Shared primitive reach, by number of files importing them:

| Primitive | Files |
| --- | ---: |
| Button | 150 |
| Badge | 95 |
| Card | 90 |
| Input | 84 |
| Label | 71 |
| Select | 46 |
| Dialog | 30 |
| Tabs | 22 |
| Textarea | 21 |
| Switch | 20 |
| Spinner | 19 |
| Empty | 16 |
| ScrollArea | 16 |
| Separator | 14 |
| Alert | 13 |
| Table | 13 |
| Field | 7 |
| Sheet | 6 |

The conversion reaches the entire app fastest by rebuilding these shared primitives once, then cleaning up page-level layout. Rebuilding each page independently would create drift.

## Strategy

1. Define AI Elements foundations: surface layers, typography, spacing, radii, borders, shadows, focus rings, status tones, icon weight, and light/dark tokens.
2. Convert the shared primitives, in reach order:
   - Button, Badge, Card, Input, Label, Select, Dialog, Tabs, Textarea, Switch, Spinner, Empty, Table, Field, Sheet, Alert, ScrollArea, Separator.
3. Convert shell chrome: Directory, header, right drawer, menus, toasts, account surfaces.
4. Convert product surfaces by family: Intelligence, Dashboard, Tasks, Calendar, Contacts, Vault, Canvas, Notebooks, Wiki, Marketplace, Benchmarks, Settings, Admin, Users.
5. Convert execution surfaces: coding, browser, computer, terminal, preview, artifacts.
6. Convert marketing and public pages.
7. Refresh docs, images, videos, and release notes after the final visual pass.

## Conversion log

All slices merged to `feat/chat-first-shell`. Never `main`.

| Slice | PR |
| --- | --- |
| AI Elements acceptance audit and bundle measurement | #901 |
| TUFFUI evaluation (stay on AI Elements) | #903 |
| Surface primitives and Dashboard proof surface | #906 |
| Core shared primitives | #907 |
| Remaining shared primitives | #908 |
| Shell chrome | #909 |
| Dashboard, Tasks, Calendar, Contacts | #910 |
| Vault, Marketplace, Settings, Admin, Profile | #911 |
| Coding, Browser, Computer, Canvas session tabs | #912 |
| Marketing, public pages, auth, shared pages | #913 |
| Wiki, Notebooks, Automations, Projects, Workflow, intelligence flow | #914 |

Verification for each slice: `npm run typecheck -w @godmode/web` plus browser checks in light and dark. Deep product routes redirect to the chat-first shell, so verification used the Directory sidebar and drawer tabs.

## Docs and media refresh

The epic is not complete until the old UI is gone from every asset.

Decisions for this phase:

- Docs and captions land before images, so wording does not block on capture.
- Screenshots use seeded demo content, not the empty local workspace.
- The 46 feature images are regenerated with a scripted, repeatable capture at a fixed viewport.
- README demo GIF/MP4 and the marketing hero video are deferred to a separate issue because MP4 encoding needs a recorder and ffmpeg on the build host.

Remaining steps:

- Regenerate all 46 feature images after the final visual pass.
- Replace `docs/assets/features/*` and `apps/web/public/features/*` together so docs and the app never diverge.
- Update every `docs/features/*.md` screenshot reference and caption.
- Update marketing pages that show product screenshots or recordings.
- Update release notes and any onboarding screenshots.
- Add useful alt text and keep stable file names.
- Remove stale old-UI assets; do not leave both versions.

## Missing AI Elements components

Build these once in `apps/web/src/components/ui` and reuse them:

- Surface / Panel / Inset / SectionHeader
- Card / MetricCard / Stat
- DataTable with toolbar, filters, pagination, selection, and CSV
- FormField / TextField / TextArea / SelectField / ChoiceControls
- StatusPill / Badge tones
- Progress / Meter / SegmentedBar
- EmptyState
- Alert / InlineNotice
- Dialog / Sheet
- Tabs / SegmentedControl
- Toolbar / ActionMenu
- Activity timeline
- CodeBlock, Terminal, FileTree surfaces already exist in AI Elements or the current stack

## Surface matrix

| Surface | Converted to |
| --- | --- |
| Intelligence chat | AI Elements transcript and composer |
| DM and channels | AI Elements thread, members, composer |
| Dashboard | AI Elements surfaces, metrics, lists |
| Tasks and Calendar | AI Elements surfaces, forms, dialogs |
| Contacts | AI Elements surfaces and flow canvas |
| Vault | AI Elements tabs, surfaces, secure fields |
| Canvas / Notebooks | AI Elements surfaces and toolbar |
| Wiki | AI Elements surfaces and reader |
| Marketplace | AI Elements surfaces and cards |
| Benchmarks | AI Elements stats, data table, surfaces |
| Settings / AI settings | AI Elements fields, surfaces, tabs |
| Admin / Users | AI Elements data table and surfaces |
| Coding workspace | AI Elements toolbar, surfaces, code and terminal |
| Browser / Computer | AI Elements stage chrome |
| Marketing pages | AI Elements surfaces, type, and spacing |
| Public legal and support | AI Elements type and surfaces |

## Docs and media refresh

The epic is not complete until the old UI is gone from every asset.

- Regenerate all 46 feature images after the final visual pass.
- Replace `docs/assets/features/*` and `apps/web/public/features/*` together so docs and the app never diverge.
- Regenerate the README demo GIF and MP4, and the marketing hero video.
- Update every `docs/features/*.md` screenshot reference and caption.
- Update marketing pages that show product screenshots or recordings.
- Update release notes and any onboarding screenshots.
- Add useful alt text and keep stable file names.
- Remove stale old-UI assets; do not leave both versions.

## Acceptance

Surface conversion:

- [x] Every signed-in surface and every public page uses the shared AI Elements system.
- [x] Shared primitives are converted once, not per page.
- [x] Light and dark are verified on every converted surface.
- [x] Keyboard, focus, labels, and reduced motion are checked.
- [x] Bundle delta is measured.
- [x] `npm run typecheck` passes for each slice.
- [ ] `npm run test:gate` runs once before the launch merge.

Docs and media:

- [x] Plan, conversion log, and feature copy reflect the chat-first shell and AI Elements.
- [ ] 46 feature images regenerated from seeded demo content.
- [ ] README demo GIF/MP4 and marketing hero video regenerated (separate issue).
- [ ] Stale old-UI assets removed.

## Original first PR scope

This branch started with:

1. This inventory and plan.
2. AI Elements foundations and the shared primitive conversion.
3. One proof surface, Dashboard, converted through the shared primitives.
4. Browser comparison in light and dark.

All four shipped, followed by the remaining surface families in #907 through #914.
