# Chat-first shell (Graph UI retired)

The signed-in shell is a Discord/Slack-style chat app, not The Graph.

## Visual system

AI Elements is the visual vocabulary for the whole web app: signed-in surfaces, marketing, and public pages. shadcn and Base UI remain the internal primitive layer. Conversions land once in `apps/web/src/components/ui/*` and `apps/web/src/components/ui/surface.tsx`, so pages inherit the same surface, border, radius, and typography tokens.

- Surface family: `Surface`, inset panels, and section headers in `surface.tsx`.
- Primitives: Button, Badge, Card, Input, Label, Select, Dialog, Tabs, Textarea, Switch, Spinner, Empty, Table, Field, Sheet, Alert, ScrollArea, Separator.
- Tokens: `rounded-2xl` shells, `border-border/70` dividers, `bg-card/40` surfaces, `text-2xl font-semibold tracking-tight` page titles.
- Light and dark are both first-class. No TUFFUI, second icon family, or unrelated motion dependency.

Conversion history and the media refresh plan live in [plans/ai-elements-full-app-conversion.md](./plans/ai-elements-full-app-conversion.md).

## Agent navigation

Signed-in agents call `open_surface` to open any Directory surface or Canvas stage (Write, Browser, Computer, Terminal). The client applies the returned `uiAction` and opens the shell drawer or canvas. `force: true` marks an explicit agent request, so it opens even when Visual chat is off. Passenger uses the same path, and phone still shows a tappable toast instead of swapping the surface.

## Layout

- Full-width brand header (GodMode, Directory toggle, right sidebar toggle,
  theme and account controls)
- Chat is always the primary pane (`IntelligencePanel` `layout="shell"`)
- **One** secondary drawer is shared by the page, Context, and Canvas tabs
  (mutual exclusion; never stacked sidebars)
- Aspect-aware split (`useShellPortrait`):
  - Portrait (taller than wide): drawer on top, chat on bottom
  - Landscape (wider than tall): chat left / drawer right (25% / 50% / 75%,
    cycled from the drawer header; Directory is a sheet while open)
- Directory (PanelLeft) and the right drawer (page / Context / Canvas) are
  independent: the PanelLeft button toggles Directory, and the PanelRight
  button opens or closes the right drawer while preserving its selected tab.
  Desktop Directory is a docked rail; mobile still uses a Directory sheet.
  Workspace selection and creation live in the top-right account menu beside
  Sign out. Light/dark controls stay in the shell header.
- Directory planes: Visitors see **Home** (public GodMode resources: Overview,
  Features, Marketplace, Pricing, Downloads, Security, Contact, Terms,
  Refunds, Privacy, GitHub; feature details under Features, seller
  storefronts under Marketplace). Signed-in sections read **Admin** (admins
  first), **${firstName}** (brain icon), **Platform**, **Plugins**,
  **People**, **Agents**, and **Chat**.
  **${firstName}** holds Dashboard, **Digital ${firstName}** (bot icon),
  Tasks, Calendar, Vault, Canvas, and Contacts. Canvas opens the kind strip,
  where **Write** embeds the Coding workspace file tree. The Digital subtree
  holds Workflows, Hooks, Schedules, Events, Benchmarks, and Knowledge. Wiki is a top-level
  Platform row beside Settings, not a child of Intelligence.   **Plugins** lists
  the plugins installed in the active workspace (Browse Marketplace lives under
  Platform). Example Local pack: **Train studio** (`godmode-plugin-train`) for
  LoRA adapters and Autoresearch ([features/train-studio.md](./features/train-studio.md)).
  People comes only from active
  tenant memberships; Contacts under the personal plane remain distinct.
  **Chat** folds Cloud and Local channels into one Directory group with
  tree-nested agent children (same slug + robot icon, plus channel-owned
  Documents). The built-in
  `#thegame` channel and its bot are removed. Category titles carry no owner
  descriptors. Directory grows as owned work accumulates. The tree, agent set,
  members, and installed plugins are refetched when the active workspace
  changes, because each workspace has its own structure rows, agents,
  memberships, and plugin installs.
  Every expand/collapse control uses a right-aligned chevron. Profile, the
  chat-window tab strip, Structure, and Support UI are retired; the `#support`
  channel and Support agent remain data.
- The notification bell sits in the header between the theme toggle and the
  account menu. It opens Notifications in the unified right drawer. The list
  combines durable hub notifications with a local mirror of every toast, and
  the bell badge counts unread rows from both. Server notification toasts carry
  their row id so they are not counted twice.
- Boot migrations v40-v48 backfill owners and converge existing workspaces on
  the canonical tree. v45 reapplies the final reshape for tenants that
  recorded v44 early; v46 retires the old Notifications Directory row. v47
  folds the account vault row into the single Vault row under the personal
  plane. v48 promotes Wiki, retires the standalone Coding / Browser / Bank and
  Platform API keys rows, and adds Canvas. v51 folds the old Write child into
  the Canvas kind strip. No secret data moves.
- The drawer **Canvas** tab exposes kind tabs for Write, Image, Video, Audio,
  Browser, Computer, and Terminal. Document and Code are removed; artifacts and
  code open **Write** instead.
- The drawer **Canvas → Write** embeds the Coding workspace file tree with
  Files, Preview, and Git tabs. Terminal lives one level up as its own Canvas
  kind, so the embedded workspace does not duplicate it. **Canvas
  → Browser** embeds Browser stage (Playwright). **Canvas → Computer** embeds
  Computer Use (agent desktop + noVNC when Docker is up). **Canvas → Terminal**
  embeds the shared PTY terminal. Legacy `tab=write` and `godmode:open-write`
  links open the Write kind inside Canvas.
- Wiki in the drawer opens articles in-panel (not a full route). Expand opens a
  closable fullscreen modal.
- Kernel-owned Directory rows open product surfaces in the same drawer via
  `ChatShellSurfaceHost`. Inference supply, Shared, Records, Wiki, the Agents
  overview, Workflows, Hooks, Schedules, Events, Benchmarks, and Knowledge are
  durable rows. `godmode:open-*` events and deep links resolve to those same
  surfaces. Calendar, Tasks, and Vault are top-level rows under the personal
  plane. Inference API keys live in Vault, not as a Platform Directory row.
  Workflows, Hooks, Schedules, and Events open the Automations surface on the
  matching subtab scoped to the persona agent.

## Visitor shell

Unauthenticated `/` is a read-only public shell. It shows public Home
resources, one active Intelligence chat, and read-only Wiki and Marketplace.
The only chat agent is Intelligence, pinned to `godmode/auto`. Visitors have
no channel listings, model picker, or chat history surface.

Visitors do not get the owner tree, the Digital You persona, coding agents,
channels, channel-agent chat, model switching, chat history, People, private
DMs, Canvas, chat Profile tabs, the notification bell, Vault, Settings,
Admin, seller flows, or general write controls. Onboarding uses a dedicated host-restricted Browser stage and
secure key capture, not the general Canvas or Vault surfaces. Wiki and
Marketplace use existing shell renderers when they can be read-only.
Otherwise they use the migrated public resource renderers. Durable onboarding
state lives in kernel objects, not in visitor-visible transcript history.

Public visibility is enforced by Bridge as well as the UI. The visitor
capability resolver drives Directory rows, surface dispatch, chat target
selection, and route guards. The old Graph canvas, action menus, game
surfaces, Structure graph, and Support UI are retired; Agents and Contacts
domain graphs remain. The `#support` Cloud Chat channel and Support agent
stay available as data and chat targets.

## Composer

- `+` opens attach / context / Open canvas
- Tool autonomy sits beside Send
- Model picker lives in the chat footer for signed-in sessions
  - Visitors do not see it and stay on GodMode Inference - Auto
- Agent / Plan / Ask is removed; Auto router chooses the path
- Chat-first still posts `chatMode: agent` by default, but Auto does **not**
  treat that as tool intent. Short chat / profile questions get
  `toolPolicy: none` (no native tool schemas). Explicit browse/shell/MCP
  language raises tools. See `isToolishUserText` + `planLlmKnobs`.

## Agent threads

- Default: one continuous ChatSession per (user, agent). Opening Intelligence
  resumes the latest thread. Compaction (`session-compaction.ts`) prunes old
  tool outputs, then near the usable window (capped working context, not raw
  262k llama `ctxSize`) summarizes older turns and keeps ~15k recent tokens
  beside the summary. Full history stays in `ai_messages`; the model-view
  boundary is on `ai_chats.compaction_json`.
- History remains an archive of older threads. New conversation is an explicit
  fresh start, not the default. The fresh-start marker is persisted per agent so
  a reload does not silently resume the old thread before the first new message.
- Auto can use an attached local GGUF through `LLAMA_EXTERNAL` as free supply,
  in addition to zero-cost hosted catalog keys. A local install can therefore
  keep chatting without a paid provider key when the attached model is healthy.
- Visitor chat has no history surface. Only the active thread is visible. No
  previous threads are listed, restored, reopened, or imported into a new
  account.
- Tracking: #872 (under epic #867). OpenCode-parity compaction + lean Auto
  tools extend the same epic.

## Entry

- [`apps/web/src/components/chat-shell/ChatAppShell.tsx`](../apps/web/src/components/chat-shell/ChatAppShell.tsx)
- Wired from [`AppShell`](../apps/web/src/App.tsx) at `/` (and the `/home` alias)

## Graph

The 3D Graph canvas is **retired from primary chrome**. Isolation / SQLite-universe work continues without Graph-as-navigation. See [STATE_GRAPH_ISOLATION.md](./STATE_GRAPH_ISOLATION.md) for storage/compute layers (not the map UI).

Tracking: GitHub epic #867.
