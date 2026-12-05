# AI Elements Adoption

Status: implemented on `feat/chat-first-shell`, acceptance verified on `fix/896-ai-elements-acceptance`.

Issue: #896
Parent: #867

## Outcome

The primary chat, DM thread, coding agent surface, and Intelligence transcript render on source-owned shadcn AI Elements primitives. Markdown uses Streamdown and code uses Shiki. Kernel message contracts and streaming transport do not change.

## Primitives

Under `apps/web/src/components/ui`:

- `message.tsx`: group, message, avatar, content, header, footer.
- `bubble.tsx`: group, bubble, content, reactions.
- `marker.tsx`: inline markers and dividers.
- `trace.tsx`: trace, line, icon, title, description, collapsible sections.
- `code-block.tsx`: highlighted code, filename, language, copy, collapse.
- `message-scroller.tsx`: provider, scroller, viewport, content, item, jump button.
- `attachment.tsx`, `questionnaire.tsx`, `item.tsx`, `hover-card.tsx`: supporting surfaces.

## Adapters and surfaces

- `apps/web/src/components/intelligence/ChatTurn.tsx` maps kernel parts to message, bubble, trace, and code block primitives.
- `apps/web/src/components/messages/MessageThread.tsx` and `MessageBubble.tsx` use the message scroller and message primitives for DM and channel threads.
- `apps/web/src/components/intelligence/IntelligencePanel.tsx` uses the same transcript primitives.
- The coding agent surface reuses the Intelligence transcript, so it gets the same rendering without a second chat UI.
- `BenchmarksPanel` and `AgentDrawerPanel` keep shadcn card, tab, and table primitives. They are data surfaces, not chat transcripts.
- `packages/web-host/src/index.ts` exports the primitives for plugin surfaces.
- `apps/bridge/data/ai/skills-bootstrap/shadcn-ui/SKILL.md` documents the primitive vocabulary for agents.

## Out of scope

- No AI SDK runtime, `useChat`, assistant-ui, or new chat state layer.
- No `motion`, Radix, Phosphor, or second design system.
- No kernel message contract or streaming transport change.
- No non-AI app surfaces.

## Bundle delta

Built with `npm run build -w @godmode/web`.

| Build | Main JS | Main CSS | All assets |
| --- | ---: | ---: | ---: |
| Before, `cf91b79` | 5,083,608 | 184,189 | 5,445,463 |
| After, `86ae4bb` | 4,866,661 | 230,642 | 5,275,513 |
| Delta | -216,947 | +46,453 | -169,950 |

The main JS shrinks because the old syntax-highlighting path is replaced by Shiki and Streamdown chunking. CSS grows with the AI Elements tokens and variants. Total shipped assets are 169,950 bytes smaller.

## Verification

- `npm run typecheck` passes for every workspace.
- `npm run test:gate` passes after the local OSS audit skip and the Cloudflare probe test isolation.
- Browser dark and light checks:
  - Visitor Intelligence transcript: message, bubble, trace, message scroller.
  - Signed-in Intelligence transcript: message, bubble, trace, tool rows.
  - Persona DM thread: 11 message primitives, 8 bubbles, trace.
  - Coding agent surface: message scroller plus empty state.
  - Benchmarks and Agent drawer: card, tab, chart, and table primitives.
- Light and dark both verified on the transcripts and the benchmarks surface.

## Follow-ups

- #900 evaluates TUFFUI after this adoption.
- #872 covers the continuous agent thread and Active work gate.
