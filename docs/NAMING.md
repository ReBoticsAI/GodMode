# Naming

Internal and marketing names for the same product concepts, plus the few terms that must not drift in public copy.

## Product and shell

| Public name | Code and internal name | Where |
|-------------|------------------------|-------|
| GodMode | app, platform | Repository, installers |
| Command Center | chat-first shell, `ChatAppShell` | Primary UX, [CHAT_FIRST_SHELL.md](CHAT_FIRST_SHELL.md) |
| Directory | structure, `StructureNode` | Left navigation tree |
| Drawer | right sidebar, shell surface | Unified panel for tasks, records, knowledge |
| Canvas | canvas, stage | Write, Browser, Computer, Terminal, Image, Video, Audio |
| Passenger | agent-driven shell mode | The product word is Passenger. Never call it takeover in public copy. |
| You | the signed-in person | Capital Y in prose. Code and APIs use `User`, `userId`, `owner_user_id`. |

## Agents and knowledge

| Public name | Code and internal name | Where |
|-------------|------------------------|-------|
| Intelligence | platform agent, `intelligence` | Platform agent that grows the workspace |
| Digital You | persona agent, `user-<id>` | The person's twin. Public copy may also say Digital \<firstName\>. |
| Agent | agent, backend, harness | Scoped agent, CLI harness, or Cloud agent |
| Knowledge | knowledge tabs | Rules, Skills, Memory, Artifacts, Reflection, Harness, Tools |
| Harness components | harness components | Eight editable surfaces: prompt, guardrails, memory, skills, tool guidance, scripts, subagents, plugins |
| Reflection | reflection proposals | Staged memory, rule, and skill changes |
| Recursive Self Improvement (RSI) | RSI, autonomy loop, dogfood | Bench, reflect, apply, roll back |
| Memory | `ai_memories`, Memory ObjectType | Durable facts and preferences |
| Rule | `ai_rules`, Rule ObjectType | Guardrails injected into prompts |
| Skill | `ai_skills`, Skill ObjectType | Reusable playbooks |
| Notebook | notebook, `ai_notebooks` | Sources, notes, grant-scoped chat |
| Wiki | wiki, `WikiPage` | Internal and published pages |

## Inference and routing

| Public name | Code and internal name | Where |
|-------------|------------------------|-------|
| Inference Router | inference router, roster, supply | Provider and model routing |
| Systems-1 Prompt Router | Systems-1, prompt router, classifier | Per-turn band, thinking, tool set, roster fit |
| GodMode Inference | platform supply, `platform_meta` keys | GodMode-run model supply |
| User Inference | BYOK, personal vault supply | The person's own keys |
| Auto | auto route | Router chooses the model |
| Model roster | roster, catalog | Available provider and model rows |
| Bench | bench suite, dogfood suite | Scored routing and agent tests |
| Mission | mission suite | Task-shaped dogfood run |

## Kernel, data, and security

| Public name | Code and internal name | Where |
|-------------|------------------------|-------|
| Metadata Kernel | kernel, ObjectType kernel | Durable record, action, adapter, audit |
| ObjectType | ObjectType, Record, action | Kernel contract |
| Workspace | tenant, `tenantId` | Isolation boundary |
| Vault | vault, secrets, connections | Platform Vault and User Vault |
| Audit | operation runs, events, action log | Who changed what |
| Protocol exception | protocol exception | Wire-level route that is not Record CRUD |

## Marketplace and Cloud

| Public name | Code and internal name | Where |
|-------------|------------------------|-------|
| Marketplace | marketplace, catalog | Official and Community packs |
| Official | official catalog | GodMode-reviewed listings |
| Community | community listings | Third-party listings |
| Seller | seller, Sell seat | Earn on Community Marketplace |
| Pack | plugin, skill pack, surface pack | Installable extension |
| Plugin | plugin, `@godmode-plugin-*` | Runtime extension |
| Connector | connector | Hardware or host-bound plugin |
| GodMode Cloud | Cloud, SaaS, hub | Hosted workspace |
| Self-hosted | Local, private hub | Runs on the person's machine or server |
| Train studio | training, trainer backend | Optional local or plugin trainer |

## Rules

- Public copy uses **Command Center**, **Inference Router**, **Systems-1 Prompt Router**, **Recursive Self Improvement (RSI)**, and **Metadata Kernel**.
- Code, logs, and APIs use ObjectType, tenant, agentId, record, and roster. Do not expose those words as the public name.
- Capitalize **You** for the person and **Passenger** for the mode. Never write "takeover" in product copy; the code may use takeover internally.
- Say **Digital You** or **Digital \<firstName\>**, not "the twin" in first-contact copy.
- Say **GodMode Inference** for platform supply and **User Inference** or **BYOK** for the person's keys.
- Say **Self-hosted** or **Cloud**, not "local mode" or "SaaS mode" in product copy.

## Sources of truth

- Architecture: [architecture/index.md](architecture/index.md)
- Features: [FEATURES.md](FEATURES.md) and [features/](features/)
- Roadmap: [ROADMAP.md](ROADMAP.md)
- Positioning: [POSITIONING.md](POSITIONING.md)
