# Chat-first shell (Graph UI retired)

The signed-in shell is a Discord/Slack-style chat app, not The Graph.

## Layout

- Full-width brand header (GodMode, Directory toggle, right sidebar toggle,
  theme and account controls)
- Chat is always the primary pane (`IntelligencePanel` `layout="shell"`)
- **One** secondary drawer is shared by Context, Canvas, and Apps (mutual
  exclusion; never stacked sidebars or an Apps sheet over Canvas/Context)
- Aspect-aware split (`useShellPortrait`):
  - Portrait (taller than wide): drawer on top, chat on bottom
  - Landscape (wider than tall): chat left / drawer right (25% / 50% / 75%,
    cycled from the drawer header; Directory is a sheet while open)
- Directory (PanelLeft) and the right drawer (Context / Canvas / Apps) are
  independent: the PanelLeft button toggles Directory, and the PanelRight
  button opens or closes the right drawer while preserving its selected tab.
  Desktop Directory is a docked rail; mobile still uses a Directory sheet.
  Directory footer has the workspace switcher. Light/dark and account controls
  sit in the shell header.
- Directory planes: Visitors see **Home** (public GodMode resources: Overview,
  Features, Marketplace, Pricing, Downloads, Security, Contact, Terms,
  Refunds, Privacy, GitHub; feature details under Features, seller
  storefronts under Marketplace) above **You**. Signed-in sections read
  **Admin** (admins only), **You** (first name = persona twin chat, Dashboard,
  Profile, Bank, Notifications, and Contacts), **Platform** (Intelligence,
  Wiki, Structure, and platform pages), **Marketplace** (browse action plus the
  plugins installed in the active workspace), **People** (only members of the
  active workspace, with member search and add-by-email), **Agents**
  (specialized and coding agents), **Cloud** / **This install** (channels with
  tree-nested agent children: same slug + robot icon, plus channel-owned
  Documents).
  Profile groups Tasks, Calendar, Personal Vault, Coding, and Browser.
  Profile and its children open the chat Profile tab and leave the right
  drawer untouched. Category titles carry no owner descriptors. Directory
  grows as owned work accumulates. The tree, agent set, members, and installed
  plugins are refetched when the active workspace changes, because each
  workspace has its own structure rows, agents, memberships, and plugin
  installs. Contacts under You remain personal and are distinct from People.
- The drawer **Canvas** tab lists open collaboration tabs (Browser, Computer,
  Document, …) plus New / Browser / Computer shortcuts.
- The drawer **Canvas → Browser** embeds Browser stage (Playwright). The drawer
  **Canvas → Computer** embeds Computer Use (agent desktop + noVNC when Docker
  is up).
- Wiki in the drawer opens articles in-panel (not a full route). Expand opens a
  closable fullscreen modal.

- Apps surfaces / `godmode:open-*` events open into the same drawer via
  `ChatShellSurfaceHost` (Platform Vault included). Apps lists platform
  surfaces (Wiki, Structure, Vaults, Settings, Admin). Calendar and Tasks
  are not in Apps; they live on You → Profile (user SoR via the persona).

## Visitor shell

Unauthenticated `/` is a read-only public shell. It shows public Home
resources, one active Intelligence chat, read-only Cloud and This install
channel listings, and read-only Wiki and Marketplace. The only chat agent is
Intelligence, pinned to GodMode Inference - Auto. Channel rows do not open
conversations or channel agents. Visitors have no model picker and no chat
history surface.

Visitors do not get the `You` plane, the Digital You persona, coding agents,
channel-agent chat, model switching, chat history, People, private DMs,
Canvas, Structure, Vaults, Settings, Admin, seller flows, or general write
controls. Onboarding uses a dedicated host-restricted Browser stage and
secure key capture, not the general Canvas or Vault apps. Wiki and Marketplace
use existing shell renderers when they can be read-only. Otherwise they use
the migrated public resource renderers. Durable onboarding state lives in
kernel objects, not in visitor-visible transcript history.

Public visibility is enforced by Bridge as well as the UI. The visitor
capability resolver drives Directory rows, Apps entries, surface dispatch,
chat target selection, and route guards.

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
  fresh start, not the default.
- Visitor chat has no history surface. Only the active thread is visible. No
  previous threads are listed, restored, reopened, or imported into a new
  account.
- Tracking: #872 (under epic #867). OpenCode-parity compaction + lean Auto
  tools extend the same epic.

## Entry

- [`apps/web/src/components/chat-shell/ChatAppShell.tsx`](../apps/web/src/components/chat-shell/ChatAppShell.tsx)
- Wired from [`AppShell`](../apps/web/src/App.tsx) when path is `/home` (or `/`)

## Graph

The 3D Graph canvas is **retired from primary chrome**. Isolation / SQLite-universe work continues without Graph-as-navigation. See [STATE_GRAPH_ISOLATION.md](./STATE_GRAPH_ISOLATION.md) for storage/compute layers (not the map UI).

Tracking: GitHub epic #867.
