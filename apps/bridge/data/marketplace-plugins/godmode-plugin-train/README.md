# Train studio (`godmode-plugin-train`)

Directory Plugins studio for **Adapters / LoRA** and **Autoresearch** (same package, two tabs).

Docs: [`docs/features/train-studio.md`](../../../../../docs/features/train-studio.md),
[`docs/LOCAL_LLM.md`](../../../../../docs/LOCAL_LLM.md#train--lora-studio-plugin),
[`docs/CHAT_FIRST_SHELL.md`](../../../../../docs/CHAT_FIRST_SHELL.md).

## Host vs plugin

| Layer | Owns |
|-------|------|
| Bridge host | `AiTrainingManager`, `TrainerBackend` registry, `ai_training_jobs`, `ai_research_runs`, datasets, adapter register/serve |
| This plugin | Studio UI, Directory structure, dry-run backends for Phase 1 dogfood, Intelligence tools |

Public OSS core does not import Unsloth. Optional Local `unsloth_qlora` shells `scripts/ai/unsloth-train.py` when present.

## Install (required for Directory chrome)

Host training APIs work without this pack. **Studio tabs do not.**

1. From repo root, install this folder via Marketplace → Local, or:

```text
Intelligence install_plugin
  path: apps/bridge/data/marketplace-plugins/godmode-plugin-train
```

Or set `GODMODE_PLUGIN_PATH` to that absolute path and install for the tenant.

2. Confirm Directory → **Plugins** shows **Train studio** (not "No plugins installed").
3. Open **Train → Studio** (`/train/train-studio`).
4. Optional: AI Settings → Adapters → **Open Train studio**.

Committed `bundle/bridge.js` + `bundle/web.js` are ready to load. Rebuild from `src/` with Bridge `build_plugin` / esbuild when editing TypeScript.

## Phase 1 scope

- Studio chrome with LoRA enqueue + Autoresearch ResearchRun scaffolding
- Dry-run `peft_qlora` / `scratch_budget` scripts under `scripts/`
- Real GPU trainers, Wiki/Vault dataset grants, and promote-to-roster UX come later

## Dogfood checklist

1. Dataset registered (Adapters legacy panel or host Dataset APIs).
2. LoRA tab: enqueue `peft_qlora`; job appears with progress/log.
3. Autoresearch tab: create ResearchRun; start scratch_budget iteration.
4. Capture screenshots under Project store `media/dogfood/train-*.png` and link them in the PR body after PASS.
