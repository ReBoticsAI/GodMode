---
slug: notebooks
title: "Notebooks"
section: "Knowledge and memory"
location: "Directory → Notebooks"
summary: "Personal research binders with grant-scoped sources, notes, and grounded chat. Wiki stays durable knowledge SoR."
---
# Notebooks

![Notebooks screen in GodMode](/features/notebooks.png)

Architecture: `docs/architecture/memory-rag.md`. Naming: `docs/NAMING.md`.

Notebooks are personal Directory research sessions. Each notebook holds an explicit grant list (Wiki pages, Vault items, and later Records or plugin sources), notebook-local notes, and a chat bound to a Notebook tool pack.

Wiki remains the durable knowledge base (Platform Directory, spaces, hybrid RAG into general Intelligence chat). Notebooks do not replace Wiki. Promote polished research into Wiki when it should become canonical.

## Grants and scoped chat

- Only granted sources are injected into notebook chat (hard filter; no ungranted wiki or global memory leakage).
- Tools: `list_notebook_sources`, `read_granted_source`, `search_notebook`, `cite_sources`, `write_notebook_note`.
- Vault grants expose item metadata for grounding; secret values stay Vault-gated.

## Where to find it

Directory under your personal plane (peer of Vault and Canvas) → **Notebooks**. Opens in the chat shell drawer.
