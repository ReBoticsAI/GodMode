# Chat-first shell (Graph UI retired)

Signed-in home is a Discord/Slack-style chat app, not The Graph.

## Layout

- Full-width brand header (GodMode + Apps)
- Below header (matched sidebars: `bg-sidebar`, `w-72`, titled Directory / Context):
  - Left / Directory: channels, DMs, agents
  - Center: conversation + simplified composer (`IntelligencePanel` `layout="shell"`)
  - Collaboration canvas (optional): docs, code, media, browser/computer use
  - Right / Context: Members, Knowledge, Approvals
- Narrow viewports (`< lg`): Directory and Context open as sheets from title-bar
  PanelLeft / PanelRight buttons (no bottom Context strip, no Conversations bar)
- Apps menu: Wiki, Tasks, Calendar, Vault, Settings, Structure, Marketplace, Admin

## Composer

- `+` opens attach / context / Open canvas
- Tool autonomy sits beside Send
- Model picker lives in the chat footer
- Agent / Plan / Ask is removed; Auto router chooses the path

## Entry

- [`apps/web/src/components/chat-shell/ChatAppShell.tsx`](../apps/web/src/components/chat-shell/ChatAppShell.tsx)
- Wired from [`AppShell`](../apps/web/src/App.tsx) when path is `/home` (or `/`)

## Graph

The 3D Graph canvas is **retired from primary chrome**. Isolation / SQLite-universe work continues without Graph-as-navigation. See [STATE_GRAPH_ISOLATION.md](./STATE_GRAPH_ISOLATION.md) for storage/compute layers (not the map UI).

Tracking: GitHub epic #867.
