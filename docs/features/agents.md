---
slug: agents
title: "Agents"
section: "Platform and agents"
location: "Directory → Agents / agent threads"
summary: "Agent lineup: Intelligence (platform), Digital You (twin), and specialized agents."
---
# Agents

![Agents screen in GodMode](/features/agents.png)

Architecture: `docs/architecture/agent-system.md`. Naming: `docs/NAMING.md`.

| Agent | Role |
|-------|------|
| **Intelligence** | Platform agent: grows the Command Center from chat |
| **Digital <firstName>** | Your twin: learns your voice, guides you here and stands in when you are not |
| **Specialized agents** | Focused agents: own a job, attach to a Directory region, and execute |
| **Custom agents** | Workflow or domain specific |

## CLI harness agents

OpenCode, Claude Code, Cursor, Codex, and Antigravity (`agy`) can appear as Directory Agents backed by their CLIs (Local Bridge). Multi-turn chats resume the CLI session. See [[cli-harness-agents]].

## Where to open

Directory → **Agents** for agent threads and the lineup. Legacy `/agents` redirects into the chat-first shell.

Configure models, tools, rules, and profiles under **Directory → Agents → Pipeline** (agent drawer).

Attach an agent to a Directory tree node so opening that row can auto-open the right chat.
