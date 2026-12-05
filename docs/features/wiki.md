---
slug: wiki
title: "Wiki"
section: "Productivity"
location: "Directory → Wiki"
summary: "Markdown knowledge base with spaces, visibility, backlinks, and RAG."
---
# Wiki

![Wiki screen in GodMode](/features/wiki.png)

Architecture: `docs/architecture/memory-rag.md`. Naming: `docs/NAMING.md`.

Wiki is the markdown knowledge base with spaces, internal/external visibility, and backlinks. Hybrid wiki snippets can inject into chat when RAG is enabled.

Pages are stored in the **Workspace** database (system of record), not on the host Cloud plane.

Built-in product docs also appear in the in-app **platform** wiki space, so GodMode stays aligned with this catalog.
