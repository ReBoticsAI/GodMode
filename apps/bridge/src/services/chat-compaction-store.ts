/**
 * Persist OpenCode-style compaction boundaries on ai_chats.compaction_json.
 */
import type { AppDatabase } from "../db.js";
import {
  parseCompactionBoundary,
  type ChatCompactionBoundary,
} from "./session-compaction.js";

export function readChatCompactionBoundary(
  db: AppDatabase,
  chatId: string
): ChatCompactionBoundary | null {
  try {
    const row = db
      .prepare(`SELECT compaction_json FROM ai_chats WHERE id = ?`)
      .get(chatId) as { compaction_json?: string | null } | undefined;
    return parseCompactionBoundary(row?.compaction_json);
  } catch {
    // Column may be missing on very old DBs before migrate; treat as none.
    return null;
  }
}

export function writeChatCompactionBoundary(
  db: AppDatabase,
  chatId: string,
  boundary: ChatCompactionBoundary | null
): void {
  try {
    db.prepare(
      `UPDATE ai_chats SET compaction_json = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(boundary ? JSON.stringify(boundary) : null, chatId);
  } catch (err) {
    console.warn("[compaction] failed to persist boundary", err);
  }
}
