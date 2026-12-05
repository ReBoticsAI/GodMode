# Metadata Kernel

Marketing name: **Metadata Kernel**. Internal: ObjectType kernel, `@godmode/kernel`.

Canonical contract: [OBJECTTYPE_KERNEL.md](../OBJECTTYPE_KERNEL.md). Parity: [AI_TOOL_KERNEL_PARITY.md](../AI_TOOL_KERNEL_PARITY.md).

## Purpose

Single durable mutation and discovery contract for web, agents, HTTP, and plugins.

```mermaid
flowchart LR
  Consumers[Web_agents_plugins]
  Kernel[ObjectType_registry]
  Adapters[Adapters_services]
  DB[(SQLite_planes)]
  Consumers --> Kernel --> Adapters --> DB
```

## Key paths

- `apps/bridge/src/kernel/`
- `packages/kernel/`
