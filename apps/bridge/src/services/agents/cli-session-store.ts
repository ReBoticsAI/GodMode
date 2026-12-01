/**
 * Persist CLI / ACP / cursor-agent session ids per GodMode chat thread
 * so follow-up turns can resume the same harness conversation.
 */
import type { AppDatabase } from "../../db.js";

const KEY_PREFIX = "cli_harness_session:";

function sessionKey(agentId: string, chatId: string): string {
  return `${KEY_PREFIX}${agentId}:${chatId}`;
}

export function getCliHarnessSessionId(
  db: AppDatabase,
  agentId: string,
  chatId: string | null | undefined
): string | null {
  if (!chatId?.trim() || !agentId.trim()) return null;
  try {
    const row = db
      .prepare(`SELECT value FROM ai_settings WHERE key = ?`)
      .get(sessionKey(agentId, chatId.trim())) as { value: string } | undefined;
    const v = row?.value?.trim();
    return v || null;
  } catch {
    return null;
  }
}

export function setCliHarnessSessionId(
  db: AppDatabase,
  agentId: string,
  chatId: string | null | undefined,
  sessionId: string
): void {
  if (!chatId?.trim() || !agentId.trim() || !sessionId.trim()) return;
  db.prepare(
    `INSERT INTO ai_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(sessionKey(agentId, chatId.trim()), sessionId.trim());
}

export function clearCliHarnessSessionId(
  db: AppDatabase,
  agentId: string,
  chatId: string | null | undefined
): void {
  if (!chatId?.trim() || !agentId.trim()) return;
  try {
    db.prepare(`DELETE FROM ai_settings WHERE key = ?`).run(
      sessionKey(agentId, chatId.trim())
    );
  } catch {
    /* optional during early migrate */
  }
}

/** Pull a session id from OpenCode `--format json` NDJSON / object output. */
export function extractSessionIdFromCliOutput(stdout: string): string | null {
  const trimmed = stdout.trim();
  if (!trimmed) return null;
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().startsWith("{"));
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      const obj = JSON.parse(lines[i]) as Record<string, unknown>;
      for (const key of [
        "sessionID",
        "sessionId",
        "session_id",
        "conversation_id",
        "conversationId",
        "id",
      ]) {
        const v = obj[key];
        if (typeof v === "string" && v.trim()) return v.trim();
      }
      // Antigravity stream-json init: { event: "init", conversation_id: "…" }
      if (obj.event === "init") {
        for (const key of ["conversation_id", "conversationId"]) {
          const v = obj[key];
          if (typeof v === "string" && v.trim()) return v.trim();
        }
      }
      const session = obj.session;
      if (session && typeof session === "object") {
        const sid = (session as { id?: unknown }).id;
        if (typeof sid === "string" && sid.trim()) return sid.trim();
      }
    } catch {
      /* keep scanning */
    }
  }
  return null;
}

/** Prefer a human text answer from OpenCode JSON stream when present. */
export function extractTextFromCliJsonOutput(stdout: string): string | null {
  const trimmed = stdout.trim();
  if (!trimmed) return null;
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().startsWith("{"));
  const texts: string[] = [];
  for (const line of lines) {
    try {
      const obj = JSON.parse(line) as Record<string, unknown>;
      if (typeof obj.text === "string" && obj.text.trim()) {
        texts.push(obj.text.trim());
        continue;
      }
      if (typeof obj.message === "string" && obj.message.trim()) {
        texts.push(obj.message.trim());
        continue;
      }
      const part = obj.part;
      if (part && typeof part === "object") {
        const t = (part as { text?: unknown }).text;
        if (typeof t === "string" && t.trim()) texts.push(t.trim());
      }
      if (obj.type === "text" && typeof obj.content === "string") {
        texts.push(obj.content.trim());
      }
    } catch {
      /* ignore */
    }
  }
  if (!texts.length) return null;
  return texts.join("\n\n");
}
