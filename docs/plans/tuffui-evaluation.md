# TUFFUI Evaluation

Status: evaluated on `feat/900-tuffui-evaluation`. Recommendation: stay on AI Elements for v2.0.0.

Issue: #900

## Decision

Do not migrate the v2.0.0 launch branch to TUFFUI. Keep AI Elements as the chat and agent UI layer. Reuse specific TUFFUI ideas only if a concrete AI Elements gap appears after launch.

## Why

TUFFUI is a strong, broad agent UI registry. It overlaps AI Elements on chat and goes wider into approvals, plans, subagents, observability, artifacts, and usage. It is also a second design system with different primitives, icons, motion, tokens, and visual density.

The cost is real:

- Adds `motion` and `@phosphor-icons/react`.
- Adds a second icon family beside lucide.
- Adds TUFFUI surface, brand, and status tokens beside the existing semantic tokens.
- Adds spring animation to surfaces that are currently static.
- Conflicts with the AI Elements scope that explicitly excluded `motion`, Radix, Phosphor, and a second design system.

## Stack fit

| Requirement | GodMode | TUFFUI |
| --- | --- | --- |
| React 19 | yes | yes |
| Tailwind CSS v4 | yes | yes |
| shadcn CLI | yes | yes |
| TypeScript | yes | yes |
| Icon family | lucide | Phosphor |
| Motion | none in chat primitives | required |
| Tokens | existing semantic tokens | adds surface, brand, status tokens |

## Component overlap

| Need | AI Elements | TUFFUI |
| --- | --- | --- |
| Chat transcript | message, bubble, message scroller | Chat Thread, Streaming Message |
| Reasoning and tools | trace, tool parts | Tool Call Block, Run Trace |
| Approvals | inline approval cards | Tool Approval Queue |
| Markdown | Streamdown | markdown slot in streaming message |
| Code | code block, Shiki | Code Block |
| Plans | todo and plan parts | Plan Editor |
| Data answers | shadcn cards, charts, tables | Stat Grid, Data Table, chart cards |
| Artifacts | Canvas surfaces | Artifact Panel |
| Usage | context meter | Context Window Meter, Usage Summary |

AI Elements already covers the chat core. TUFFUI is stronger on generated answers and observability, but those are not the v2.0.0 blocker.

## Prototype

Surface: Benchmarks summary and overall leaderboard.

- `apps/web/src/components/intelligence/BenchmarksTuffuiPreview.tsx`
- Reached from the live Benchmarks header with the `TUFFUI preview` button.
- Static representative data, not wired to the live dogfood store.
- Uses TUFFUI `Surface`, `StatGrid`, `DataTable`, `StatusPill`, `ProgressBar`, `RollingNumber`, and `ActionButton`.

Browser checks:

- Light mode renders the stat grid, progress bars, table, pagination, and prototype notes.
- Dark mode renders the same surfaces with TUFFUI tokens.
- Rolling numbers keep an `sr-only` text value, so the visual digit animation is hidden from assistive tech.
- The table keeps a text status pill, so pass or fail is not color-only.
- The preview is narrower than the live drawer because `StatGrid` caps itself at `max-w-2xl`. That is a good answer card, not a full-width operations panel.

## Bundle delta

Built with `npm run build -w @godmode/web`.

| Build | Main JS | Main CSS | All assets |
| --- | ---: | ---: | ---: |
| AI Elements | 4,866,661 | 230,642 | 5,275,513 |
| AI Elements + TUFFUI prototype | 5,113,636 | 246,400 | 5,538,246 |
| Delta | +246,975 | +15,758 | +262,733 |

The prototype adds about 263 KB to shipped assets before any additional TUFFUI screens are adopted.

## Recommendation

Stay on AI Elements for v2.0.0.

- It already covers chat, DM, coding, traces, tool cards, markdown, and code.
- It keeps one icon family, one motion policy, and one token set.
- It does not add 263 KB for a presentation-only surface.
- The current Benchmarks card, chart, and table already fit the drawer.

Revisit TUFFUI after launch if AI Elements gaps become painful in approvals, plans, or observability. If that happens, adopt one surface at a time with an explicit exception for `motion` and Phosphor, and measure the delta before merging.

## Artifacts

- Prototype branch: `feat/900-tuffui-evaluation`
- Prototype PR: do not merge into the launch branch.
- Evaluation doc: this file.
