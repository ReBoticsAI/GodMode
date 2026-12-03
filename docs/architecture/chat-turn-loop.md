# Chat turn loop

## Purpose

One user message through Systems‑1 → Inference Router → Prompt assembly → agent backend → tools → persistence / WebSocket.

## Key paths

- `apps/bridge/src/services/ai-chat-turn.ts`
- `ai-tool-executor.ts`, `chat-turn-state.ts`, `chat-ws.ts`
- `apps/bridge/src/routes/ai.ts`
