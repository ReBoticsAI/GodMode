import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import type { AppDatabase } from "../../../db.js";
import {
  clearCliHarnessSessionId,
  extractSessionIdFromCliOutput,
  extractTextFromCliJsonOutput,
  getCliHarnessSessionId,
  setCliHarnessSessionId,
} from "../cli-session-store.js";

function openDb(): AppDatabase {
  const db = new Database(":memory:") as unknown as AppDatabase;
  db.exec(`
    CREATE TABLE ai_settings (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at TEXT
    );
  `);
  return db;
}

describe("cli-session-store", () => {
  it("persists and clears session ids per agent+chat", () => {
    const db = openDb();
    expect(getCliHarnessSessionId(db, "cli-opencode", "chat-1")).toBeNull();
    setCliHarnessSessionId(db, "cli-opencode", "chat-1", "ses_abc");
    expect(getCliHarnessSessionId(db, "cli-opencode", "chat-1")).toBe("ses_abc");
    expect(getCliHarnessSessionId(db, "cli-opencode", "chat-2")).toBeNull();
    clearCliHarnessSessionId(db, "cli-opencode", "chat-1");
    expect(getCliHarnessSessionId(db, "cli-opencode", "chat-1")).toBeNull();
  });

  it("extracts session id from OpenCode-style JSON lines", () => {
    const stdout = [
      `{"type":"start"}`,
      `{"type":"text","text":"hi"}`,
      `{"sessionID":"ses_xyz","type":"result"}`,
    ].join("\n");
    expect(extractSessionIdFromCliOutput(stdout)).toBe("ses_xyz");
  });

  it("extracts Antigravity conversation_id from stream-json init", () => {
    const stdout = [
      `{"event":"init","conversation_id":"conv_agy_1"}`,
      `{"event":"result","text":"done"}`,
    ].join("\n");
    expect(extractSessionIdFromCliOutput(stdout)).toBe("conv_agy_1");
  });

  it("extracts text from JSON stream", () => {
    const stdout = `{"type":"text","text":"one"}\n{"part":{"text":"two"}}`;
    expect(extractTextFromCliJsonOutput(stdout)).toContain("one");
  });
});
