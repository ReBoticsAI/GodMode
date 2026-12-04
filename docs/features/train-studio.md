---
slug: train-studio
title: "Train studio"
section: "Platform and agents"
location: "Directory → Plugins → Train → Studio (after pack install)"
summary: "One Directory Plugins studio for LoRA/QLoRA adapters and Autoresearch novel-model loops, backed by host AiTrainingManager."
---
# Train studio

Pack id: `godmode-plugin-train`. Source in core tree:
`apps/bridge/data/marketplace-plugins/godmode-plugin-train/`.

Train studio is a **Directory Plugins** surface, not Settings chrome. One package,
two tabs:

| Tab | Job |
|-----|-----|
| Adapters / LoRA | Enqueue LoRA/QLoRA jobs, watch progress, enable adapters for llama-server |
| Autoresearch | ResearchRun scaffolding and fixed-budget scratch iterations |

Wiki Notebook stays core Directory (not this pack).

## Host vs plugin

| Layer | Owns |
|-------|------|
| Bridge host | `AiTrainingManager`, `TrainerBackend` registry, datasets, adapters, `ai_research_runs`, LoRA serve, and the agent lifecycle tools |
| This pack | Studio UI, Directory Train → Studio structure, Phase 1 dry-run backends, backend-specific tools |

Public OSS core does not import Unsloth. Optional Local `unsloth_qlora` shells
`scripts/ai/unsloth-train.py` when present. See [LOCAL_LLM.md](../LOCAL_LLM.md#train--lora-studio-plugin).

## Install (Local dogfood)

1. Checkout a tip that includes the pack (Train branch or merged `feat/chat-first-shell`).
2. Marketplace → **Local** → register/install the folder  
   `apps/bridge/data/marketplace-plugins/godmode-plugin-train`  
   (or Intelligence `install_plugin` / `GODMODE_PLUGIN_PATH` pointing at that root).
3. Confirm Directory → **Plugins** lists **Train studio** (not "No plugins installed").
4. Open **Train studio → Studio** (the child page). The parent department node is a placeholder;
   the Studio child mounts Adapters / LoRA and Autoresearch in the shell drawer.
5. AI Settings → Adapters → **Open Train studio** should navigate to `/train/train-studio`.

Without step 2 the host APIs still work; the studio chrome never appears.

## Phase 1 backends

| Id | Role |
|----|------|
| `peft_qlora` | Pack dry-run for LoRA enqueue dogfood (replace with real PEFT/TRL later) |
| `scratch_budget` | Autoresearch dry-run with wall-clock budget + `metrics.json` |
| `unsloth_qlora` | Host optional Local script when `scripts/ai/unsloth-train.py` exists |

## Agent tools

Core agents control training through these tools:

- `list_training_backends` and `list_training_datasets` before starting.
- `start_training` (confirmation) with `adapterName` plus `datasetId` or `datasetPath`.
- `list_training_jobs`, `get_training_job`, and `cancel_training` for status and cancellation.

Rules:

- One trainer runs at a time. `start_training` rejects an unavailable backend before creating a job.
- `start_training` and `cancel_training` require confirmation.
- Plugins register a `TrainerBackend`; they do not duplicate the lifecycle tools.
- Pack-specific tools must still declare their capability in the Marketplace manifest.

## Related

See [[marketplace]], [[plugin-pipeline]], [[settings]], and [CHAT_FIRST_SHELL.md](../CHAT_FIRST_SHELL.md).
