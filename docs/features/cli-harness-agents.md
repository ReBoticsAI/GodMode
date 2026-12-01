---
slug: cli-harness-agents
title: "CLI harness agents"
section: "Platform and agents"
location: "/agents"
summary: "OpenCode, Claude Code, Grok Build, Codex, and Antigravity as full Directory Agents with Local Bridge spawn, Vault auth, and multi-turn session resume."
---
# CLI harness agents

GodMode can treat coding CLIs as **full Agents** in Directory → Agents (OpenCode, Claude Code, Grok Build, Codex, Antigravity). You chat them like any other agent. The CLI owns tools and subscription spend; GodMode owns Directory, Chat history, Vault, and workspace binding.

## Install

1. On local/dev, Bridge seeds the five agents on boot.
2. Or install the free Official pack **CLI harness agents** (`godmode-cli-harness-agents`) from Marketplace. Install creates the same Directory agents.
3. Install the matching CLI on the machine that runs **Local Bridge** (`opencode`, `claude` / Claude Code, `cursor-agent` for Grok Build, `codex`, `agy` for Antigravity; legacy `gemini` still works as an alias).
4. Authenticate: run the CLI's own login, or Connect the matching secret in Vault (for example `opencode_console_api_key`, `cursor_api_key`).

Cloud SaaS can install the pack into Directory. Turns that spawn a CLI still need a Local Bridge signed into the same account. SaaS web alone does not run personal CLIs in this pass.

## Chat and resume

Open the agent from Directory or the Chat picker and talk normally. Follow-up turns resume the harness session for that chat thread (`opencode run -s`, Grok Build / `cursor-agent` `--resume`, ACP session id). If the session expired, GodMode starts a fresh one once and continues.

## Doctor

On the agent's Backend settings: pick a **CLI harness**, then use **Detect login**. Status badges:

| Badge | Meaning |
|-------|---------|
| Connected | Binary present and local login or Vault key looks usable |
| Needs Vault | Binary present; Connect Vault or run CLI login |
| Not installed | CLI binary not found on the Local Bridge PATH |

## OpenCode free models

Use the **OpenCode CLI** with a model such as `opencode/big-pickle`. Do not rely on OpenCode HTTP Console free-tier for these agents.

## Related

See [[agents]], [[marketplace]], and [[vault]].
