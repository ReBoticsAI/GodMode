# GodMode architecture

GodMode is the **Command Center** where you Create, Edit, Organize, Connect, Monitor, Execute, Validate and Govern yourself, your people and your agents.

This hub is the **how it works** map. User-facing “where to click” lives in [`../features/`](../features/). Naming (marketing vs code) lives in [`../NAMING.md`](../NAMING.md).

## How everything connects

```mermaid
flowchart TB
  shell[ChatFirstShell]
  directory[Directory_Structure]
  agents[AgentSystem]
  turn[ChatTurnLoop]
  s1[Systems1_PromptRouter]
  prompt[PromptAssembly]
  infer[InferenceRouter]
  kernel[MetadataKernel_ObjectType]
  plugins[PluginPlatform]
  stages[Coding_Browser_Computer]
  knowledge[Memory_RAG_Wiki]
  rsi[RSI_Reflection]
  data[SQLitePlanes_DataRouter]
  vault[Vault_Connect]
  market[Marketplace]

  shell --> directory
  shell --> agents
  agents --> turn
  turn --> s1
  turn --> prompt
  s1 --> infer
  prompt --> infer
  turn --> kernel
  plugins --> kernel
  stages --> turn
  knowledge --> prompt
  rsi --> knowledge
  rsi --> infer
  kernel --> data
  vault --> infer
  market --> plugins
```

## Layers

| Layer | Technology | Role |
|-------|------------|------|
| Web | React + Vite | Chat-first Command Center UI |
| Bridge | Node.js + Express + SQLite | API, auth, AI orchestration |
| Metadata Kernel | `@godmode/kernel` + Bridge `kernel/` | ObjectTypes → adapters → durable effects |
| Plugins | npm / marketplace | Domain extensions at Bridge + Web boot |
| Connector | optional Node | Hardware-bound marketplace plugins |

## One chat turn (three “routers”)

```mermaid
sequenceDiagram
  participant User
  participant Shell as ChatFirstShell
  participant S1 as Systems1_PromptRouter
  participant Infer as InferenceRouter
  participant Prompt as PromptAssembly
  participant Backend as AgentBackend
  participant Tools as ToolExecutor
  participant Kernel as MetadataKernel

  User->>Shell: Message
  Shell->>S1: Band thinking toolSet rosterFit
  S1->>Infer: Pack + knobs
  Infer->>Infer: Roster quota pick
  Infer->>Prompt: Assemble trimmed context
  Prompt->>Backend: Completions
  Backend->>Tools: Tool calls
  Tools->>Kernel: Durable mutations
  Backend->>Shell: Reply stream
```

1. **Systems‑1 Prompt Router** — local EmbeddingGemma labels (band, thinking, toolPolicy, toolSet).
2. **Inference Router** — multi-provider supply, roster, quotas, failover.
3. **Prompt assembly** — ordered/trimmed system sections for the chosen pack.

## As-shipped vs target (data)

| Concern | As shipped | Target |
|---------|------------|--------|
| SQLite | Cloud + Users + User + Workspace planes | Per-actor / per-surface universe ([SQLITE_UNIVERSE.md](../SQLITE_UNIVERSE.md)) |
| Data Router | Phase 1 chat list/get digests | Broader digest consumers ([DATA_ISOLATION.md](../DATA_ISOLATION.md)) |
| Nav map | Chat-first Directory | 3D Graph projection remains an architecture map API only |

## System breakdowns

### Intelligence stack

- [Systems‑1 Prompt Router](systems-1-prompt-router.md)
- [Inference Router](inference-router.md)
- [Prompt assembly](prompt-assembly.md)
- [Chat turn loop](chat-turn-loop.md)
- [Recursive Self Improvement](rsi.md)
- [Embeddings](embeddings.md)
- [Model harness profiles](harness-profiles.md)

### Kernel, data, auth

- [Metadata Kernel](metadata-kernel.md) (canonical contract: [OBJECTTYPE_KERNEL.md](../OBJECTTYPE_KERNEL.md))
- [SQLite planes](sqlite-planes.md)
- [Data Router](data-router.md)
- [Auth and tenancy](auth-tenancy.md)

### Agents and knowledge

- [Agent system](agent-system.md)
- [Agent capability path](agent-capability-path.md)
- [Digital You](digital-you.md)
- [Memory and RAG](memory-rag.md) (detail: [AGENT_MEMORY.md](../AGENT_MEMORY.md))

### Shell and structure

- [Chat-first shell](chat-first-shell.md) (contract: [CHAT_FIRST_SHELL.md](../CHAT_FIRST_SHELL.md))
- [Structure and Directory](directory-structure.md)
- [Graph projection](graph-projection.md) (not primary nav)

### Actuation and extension

- [Plugin platform](plugin-platform.md) (authoring: [PLUGIN_AUTHORING.md](../PLUGIN_AUTHORING.md))
- [Flow-core compiler](flow-core.md)
- [Coding stage](coding-stage.md)
- [Browser stage](browser-stage.md)
- [Computer stage](computer-stage.md)
- [CLI harness agents](cli-harness.md)
- [Automations](automations.md)

### Commerce and ops

- [Marketplace](marketplace.md) (detail: [MARKETPLACE.md](../MARKETPLACE.md))
- [Shared federation](federation.md)
- [Releases](releases.md)

## OSS scope

Public core stays free of private domain plugin residue. See [CORE_VS_PLUGINS.md](../CORE_VS_PLUGINS.md).

## Legacy entry

The older single-file [architecture.md](../architecture.md) redirects here for new readers; historical sections remain for contributors until fully migrated.
