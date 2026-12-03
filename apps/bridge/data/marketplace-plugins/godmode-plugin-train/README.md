# Train studio (`godmode-plugin-train`)

Directory Plugins studio for **Adapters / LoRA** and **Autoresearch** (same package, two tabs).

## Host vs plugin

| Layer | Owns |
|-------|------|
| Bridge host | `AiTrainingManager`, `TrainerBackend` registry, `ai_training_jobs`, `ai_research_runs`, datasets, adapter register/serve |
| This plugin | Studio UI, Directory structure, dry-run backends for Phase 1 dogfood, Intelligence tools |

Public OSS core does not import Unsloth. Optional Local `unsloth_qlora` shells `scripts/ai/unsloth-train.py` when present.

## Install (Local)

1. Build: Intelligence `build_plugin` against this folder, or Bridge esbuild.
2. Marketplace → Local (or Official when catalog-pinned) → install `godmode-plugin-train`.
3. Open Directory → Train → Studio, or AI Settings → Adapters → Open Train studio.

## Phase 1 scope

- Studio chrome with LoRA enqueue + Autoresearch ResearchRun scaffolding
- Dry-run `peft_qlora` / `scratch_budget` scripts under `scripts/`
- Real GPU trainers, Wiki/Vault dataset grants, and promote-to-roster UX come later
