# Naming glossary (internal ↔ marketing)

Internal source of truth for public vs code names. Marketing, README Overview, and feature **titles** use the **Marketing name**. Architecture pages and code comments may show both: `Marketing name` (`internal`).

Keep in sync with [`apps/web/src/lib/product-copy.ts`](../apps/web/src/lib/product-copy.ts).

| Marketing name | Internal name(s) | Code paths / identifiers | UI labels today | README/Overview? | Notes |
|---|---|---|---|---|---|
| **Command Center** | Control Center (legacy), Digital Body (retired sell metaphor) | `GODMODE_CATEGORY`, `GODMODE_POSITIONING` | Overview / README hero | Yes | Noun before the manifesto. Prefer Command Center in all new public copy. |
| **Manifesto verbs** | `GODMODE_MANIFESTO` | `product-copy.ts` | Hero description | Yes | Exact: Create, Edit, Organize, Connect, Monitor, Execute, Validate and Govern yourself, your people and your agents. Do not shorten. |
| **Inference Router** | `inference-router`, GodMode/User Auto planes, roster, quota ledger | `apps/bridge/src/services/inference-router/`, `routes/godmode-inference.ts` | Admin → GodMode Inference; Vault → Inference | Yes (name only) | Multi-provider Inference *supply*. |
| **Systems‑1 Prompt Router** | Systems‑1 Auto router, `system-one`, toolSet packs, rosterFit | `inference-router/system-one.ts`, `tool-packs.ts` | Often buried as “Systems‑1 Auto router” | Yes (name only) | Turn labels before the model call. Not a separate product from Systems‑1. |
| **Prompt assembly** | `prompt-assembler`, harness prompt | `services/prompt-assembler.ts`, `harness-prompt.ts` | Rarely labeled in UI | Architecture only | Context packing / section order. |
| **Recursive Self Improvement (RSI)** | dogfood, bench-tuning, Reflection proposals | `dogfood-runner.ts`, `bench-tuning.ts`, `reflection` feature | Reflection, Benchmarks | Yes (name only) | Benchmarks → priors → human-approved memory/skills/rules. |
| **Metadata Kernel** | ObjectType kernel, `@godmode/kernel` | `apps/bridge/src/kernel/`, `packages/kernel/` | ObjectTypes / Records | Architecture + Features | Public: Metadata Kernel. Code: ObjectType. |
| **Digital You** | persona agent `user-{id}`, `sharesUserTooling` | Directory personal plane, `focus-chrome.ts` | Digital \<firstName\> | Yes | Twin; shared Calendar/Tasks/Vault. Not “Digital Body”. |
| **Intelligence** | platform root agent | `seedIntelligenceAgent`, Directory Platform | Intelligence | Yes | Grows the platform from chat. |
| **Chat-first shell** | Directory + drawer + Canvas, `ChatAppShell` | `apps/web/src/components/chat-shell/`, `CHAT_FIRST_SHELL.md` | Home shell | Yes (concept) | Primary UX. 3D Graph is not nav. |
| **Directory** | Structure tree, `structure_nodes`, shell resources | `structure.ts`, `shell-resources.ts` | Left rail | Yes | Durable tree drives nav. |
| **Canvas** | Collaboration canvas kinds (Write, Browser, Computer, …) | `ChatCollaborationCanvas.tsx` | Drawer → Canvas | Features | Write = coding workspace. |
| **Plugin platform** | plugin lifecycle, `@godmode/plugin-api` | `plugin-lifecycle.ts`, `PLUGIN_AUTHORING.md` | Marketplace / Installed | Features | Discover → build → install → ObjectTypes. |
| **Agent system** | agents backends, CLI harnesses | `services/agents/*` | Agents plane | Features | Intelligence, Digital You, department, channel, CLI. |
| **You** | User (objectType/API) | Graph/product “You”; API `User` | You / account | Soft | Product: You. API: User. |
| **Hub** | Heart (legacy path) | some `heart/` paths | Hub | Soft | Product: Hub. Paths may still say heart. |
| **Graph projection** | 3D Graph chrome (retired as nav) | `graph-projection.ts`, `GRAPH_CHROME.md` | Retired | No as primary | Map/architecture only; not first land. |

## Retired public metaphors

- **Digital Body** / nervous system / muscles / anatomy essays: do not use on README or marketing Overview.
- **Control Center** as product title: replace with **Command Center** in new public copy.
- **Graph-first land**: chat-first Directory is first land.

## Parity checklist

- [x] `product-copy.ts` exports Command Center + manifesto + public feature names
- [x] README and Overview use Command Center + full manifesto
- [ ] Feature titles use marketing names (Inference Router, Systems‑1 Prompt Router, RSI, Metadata Kernel)
- [x] Architecture hub shows marketing name + internal alias
- [x] No Digital Body umbrella on sell surfaces
