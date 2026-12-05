---
slug: model-picker
title: "Model picker"
section: "Platform and agents"
location: "Chat composer"
summary: "Unified catalog: local GGUFs, Cursor subscription, cloud providers, and shared endpoints."
---
# Model picker

![Model picker screen in GodMode](/features/model-picker.png)

Architecture: `docs/architecture/inference-router.md`, `docs/architecture/harness-profiles.md`. Naming: `docs/NAMING.md`.

The composer model picker lists local GGUFs, Cursor subscription models, cloud providers, and shared/remote endpoints. Embedding-only GGUFs are excluded.

## Agent notes

Respect the user's selected model. Do not assume a cloud provider is configured without Vault credentials.
