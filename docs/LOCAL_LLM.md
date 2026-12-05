# Local LLM (llama.cpp)

GodMode can run Intelligence against a local **GGUF** via [llama.cpp](https://github.com/ggml-org/llama.cpp) `llama-server`, or attach to a server you already run on the host (typical for Docker hubs).

## Recommended reference profile

This is a community-tested starting point for a **single ~16 GB NVIDIA GPU** home server. Adjust MoE offload and context if your VRAM differs.

| Item | Recommendation |
|------|----------------|
| **GPU** | NVIDIA RTX class with **16 GB** VRAM (e.g. RTX 5060 Ti 16 GB) |
| **System RAM** | **32 GB+** when using MoE CPU offload |
| **Model** | **Gemma 4 26B Instruct Q4** GGUF (`gemma-4-26B*_q4_0*.gguf` or equivalent Q4) |
| **Model context** | Architectural max **256K** tokens for Gemma 4 26B A4B |

### llama-server flags

```bash
llama-server \
  -m /path/to/gemma-4-26B_q4_0-it.gguf \
  -ngl 99 \
  -c 262144 \
  -t 3 \
  -b 2048 \
  -ub 512 \
  -fa on \
  --jinja \
  --n-cpu-moe 14 \
  --host 0.0.0.0 \
  --port 8081
```

| Flag | Why |
|------|-----|
| `-ngl 99` | Full GPU layer offload |
| `-c 262144` | Full 256K context window |
| `-t 3` | Leave CPU headroom for other processes / agent work |
| `--n-cpu-moe 14` | Keep enough MoE experts on CPU so 256K KV fits in 16 GB VRAM with ~1+ GB free |
| `-fa on` / `--jinja` | Flash attention + chat templates |

**Speed vs headroom (same card, 256K ctx):** more `--n-cpu-moe` → slower but more free VRAM; less → faster but tighter. Around **14** is a good balance (~28 tok/s class on the reference GPU). Around **21** lands nearer ~20 tok/s with more spare VRAM. Below ~12 often OOMs at 256K on 16 GB.

Place the GGUF where GodMode can see it (`LLAMA_MODEL_DIRS`), or only on the host if you use external attach (below).

## Native install (Bridge spawns llama-server)

1. Build or install `llama-server` and set `LLAMA_SERVER_BIN`.
2. Put `.gguf` files under dirs listed in `LLAMA_MODEL_DIRS` (semicolon-separated on Windows).
3. First-run wizard → pick the model → **Start local model**.

Defaults and tuning: [CONFIGURATION.md](./CONFIGURATION.md).

## Docker hub + host llama-server

The Alpine GodMode image does **not** run CUDA inference. Run `llama-server` on the **host** (systemd, script, etc.), mount a models directory for discovery, and set:

| Variable | Example |
|----------|---------|
| `LLAMA_EXTERNAL` | `true` |
| `LLAMA_MODEL_DIRS` | `/models` |
| `LLAMA_SERVER_HOST` | `host.docker.internal` |
| `LLAMA_SERVER_PORT` | `8081` |
| `LLAMA_TOOL_MODE` | `native` (required for Gemma with host `--jinja`; grammar can loop on tools like `list_subagents`) |
| `EMBEDDINGS_ENABLED` | `true` |
| `EMBEDDINGS_EXTERNAL` | `true` |
| `EMBEDDINGS_SERVER_HOST` | `host.docker.internal` |
| `EMBEDDINGS_PORT` | `8082` |
| `EMBEDDINGS_MODEL_PATH` | host path to **EmbeddingGemma 2** GGUF (spawn only when not external) |
| `EMBEDDINGS_CODE_MODEL_PATH` | optional separate code-profile GGUF |
| `EMBEDDINGS_CODE_PORT` | optional separate code-profile port |
| `GODMODE_ROUTER_EMBED_BASE_URL` | same embedder (default `http://127.0.0.1:8082`) for Auto knob enrich |
| `GODMODE_ROUTER_EMBED_MODEL` | `embeddinggemma-2` (alias on the server) |

Also see [AGENT_MEMORY.md](./AGENT_MEMORY.md) for **memory** vs **code** embed profiles and hybrid `codebase_search`.

Host `llama-server` must use **`--jinja`** so chat/tool templates match. With `LLAMA_EXTERNAL=true`, Bridge defaults `LLAMA_TOOL_MODE` to **native** if unset.

When `LLAMA_EXTERNAL=true`, GodMode Inference Auto treats the attached server as free local supply (roster rows `local-gemma-*`) and resolves the **gemma-4** harness profile for those turns (not the OpenAI Platform profile).

### Host EmbeddingGemma 2 (knowledge + Auto router)

One CPU embedder on **:8082** does double duty: memory/wiki/code RAG and Auto router enrich. Prefer **EmbeddingGemma 2** (`embeddinggemma-2-Q8_0.gguf`) over the older 300M. Example (native or Docker `llama-server`):

```bash
llama-server \
  -m /path/to/embeddinggemma-2-Q8_0.gguf \
  --embeddings --pooling mean \
  -ngl 0 \
  -c 2048 -t 4 \
  --alias embeddinggemma-2 \
  --host 0.0.0.0 --port 8082
```

Bridge: `EMBEDDINGS_EXTERNAL=true` + `GODMODE_ROUTER_EMBED_BASE_URL=http://<host>:8082`. After upgrading from 300M, re-backfill memory/wiki vectors (dimension changes; old BLOBs are not compatible).

Memory layers and index-on-write: [AGENT_MEMORY.md](./AGENT_MEMORY.md).

## Model harness profiles (picker-driven)

Changing the model in the Intelligence picker does more than swap backends: Bridge resolves a **`ModelHarnessProfile`** and applies it on the next chat turn. Profiles encode NVIDIA-style harness engineering (tool mode, sampling, prompt delta, discovery-tool middleware) per model family — not one global Cursor-parity loop for every LLM.

Registry: [`apps/bridge/src/services/model-profiles/`](../apps/bridge/src/services/model-profiles/index.ts).

| Profile | When | Highlights |
|---------|------|------------|
| **`gemma-4`** | Local GGUF path/name matches `/gemma-4/i` | `toolMode: native`, sampling `1.0 / 0.95 / 64`, max 12 tool iterations, defer discovery + soft `remember` on greetings, harness delta: trust memory/wiki sections, no greeting remembers |
| **`cursor-auto`** | Cursor picker `auto` / empty | Native tools; trust memory/wiki; no discovery spam on greetings; Auto-bucket (Cursor picks) |
| **`cursor-composer`** | Cursor model matches `/composer/` | Coding-forward delta; higher iteration budget (48); thinking off by default |
| **`cursor-grok`** | Cursor model matches `/grok/i` | Broader STEM/knowledge delta; same native tools; defer discovery on greetings |
| **`cursor`** | Other Cursor subscription model ids | Fallback: native tools, Auto-like delta |
| **`openai` / `anthropic`** | Picker `source: provider` | Stub: provider-native tools |
| **`generic-local`** | Other local GGUFs | Conservative discovery deferral + simple-chat delta |
| **`remote`** | Shared marketplace model | Stub |

Cursor subscription setup (Vault API key, Auto vs pin): [CURSOR_SUBSCRIPTION.md](./CURSOR_SUBSCRIPTION.md).

Flow: picker → `POST /ai/select-model` → `resolveHarnessProfile` → store `config.harnessProfileId` (display) → each `/ai/chat` **re-derives** from the active model so the harness cannot drift.

### Gemma 4 card → profile

| HF / Google card | Profile setting |
|------------------|-----------------|
| Native function calling + jinja | `toolMode: "native"` (never grammar for this family) |
| `temperature=1.0`, `top_p=0.95`, `top_k=64` | Sampling overlay on chat |
| Thinking via `<\|think\|>` / channel thoughts | Default thinking off; strip channels before multi-turn history |
| Agentic but loops on discovery tools | Harness delta: no tools for greetings; defer `list_subagents` unless the user asks about agents |
| Memory / wiki already in prompt | Do not re-probe with tools; soft-defer `remember` on short greetings |
| Long tool loops | `maxChatIterations: 12` (+ existing identical-call breaker) |

Adding a new model later = add/fill a profile entry; picker wiring stays the same. Profiles are **not** plugins — see [PLUGIN_AUTHORING.md](./PLUGIN_AUTHORING.md).

## Train / LoRA studio (plugin)

Adapter training and Autoresearch novel-model loops live in the Directory Plugins pack `godmode-plugin-train` (one studio, two tabs). Bridge host APIs stay generic:

- `AiTrainingManager` job queue (`progress=NN%` stdout contract)
- `TrainerBackend` registry (`peft_qlora`, optional Local `unsloth_qlora`, `scratch_budget`)
- `ai_datasets` / `ai_adapters` / `ai_training_jobs` / `ai_research_runs`
- llama-server LoRA scales via adapter register

Public OSS core does not import Unsloth. Install the pack from Marketplace (Local path under `apps/bridge/data/marketplace-plugins/godmode-plugin-train`), then open Directory → Train → Studio, or AI Settings → Adapters → Open Train studio.

## Onboarding

See [ONBOARDING.md](./ONBOARDING.md). Each workspace must complete the LLM step; hub tenants do not share that flag.
