# AI Elements Full App Conversion

Status: in progress on `feat/905-ai-elements-full-app`.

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
- Hero video: `apps/web/public/marketing/godmode-hero.mp4`.
- README demo: `docs/assets/readme/demo.gif` and `demo.mp4`.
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

| Surface | Current | Target |
| --- | --- | --- |
| Intelligence chat | AI Elements + shadcn | AI Elements transcript and composer |
| DM and channels | AI Elements messages | AI Elements thread, members, composer |
| Dashboard | shadcn cards | AI Elements surfaces, metrics, lists |
| Tasks and Calendar | shadcn cards, dialogs | AI Elements surfaces, forms, dialogs |
| Contacts | shadcn cards, tables | AI Elements surfaces and data table |
| Vault | shadcn tabs, cards | AI Elements tabs, surfaces, secure fields |
| Canvas / Notebooks | custom chrome | AI Elements surfaces and toolbar |
| Wiki | custom markdown + cards | AI Elements surfaces and reader |
| Marketplace | shadcn cards, dialogs | AI Elements surfaces and cards |
| Benchmarks | shadcn cards, tables, charts | AI Elements stats, data table, surfaces |
| Settings / AI settings | shadcn forms and cards | AI Elements fields, surfaces, tabs |
| Admin / Users | shadcn tables, dialogs | AI Elements data table and surfaces |
| Coding workspace | custom pane chrome | AI Elements toolbar, surfaces, code and terminal |
| Browser / Computer | custom stage | AI Elements stage chrome |
| Marketing pages | custom marketing CSS | AI Elements surfaces, type, and spacing |
| Public legal and support | custom marketing CSS | AI Elements type and surfaces |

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

- Every signed-in surface and every public page uses the shared AI Elements system.
- Shared primitives are converted once, not per page.
- Light and dark are verified on every surface.
- Keyboard, focus, labels, and reduced motion are checked.
- Bundle delta is measured.
- `npm run typecheck` and `npm run test:gate` pass.
- Docs, feature images, README media, marketing images, and videos are regenerated and current.

## First PR scope

This branch starts with:

1. This inventory and plan.
2. AI Elements foundations and the shared primitive conversion.
3. One proof surface, Dashboard, converted through the shared primitives.
4. Browser comparison in light and dark.

Later PRs convert the remaining surface families and regenerate media.
