/**
 * Per-tenant onboarding helpers (hub: Vault keys mark llmReady; env keys do not).
 */
process.env.DEPLOYMENT_MODE = "hub";

import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { describe, it } from "vitest";
import type { AppDatabase } from "../../db.js";
import type { LlmManager } from "../llm-manager.js";

const { getOnboardingStatus, markLlmReady, markOnboardingComplete, resetOnboarding } =
  await import("../onboarding.js");
const { upsertOpenAiApiKey } = await import("../openai-platform.js");
const { upsertAnthropicApiKey } = await import("../anthropic-platform.js");
const { upsertCursorApiKey } = await import("../cursor-subscription.js");

function emptyTenantDb(): AppDatabase {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE ai_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE ai_secrets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      value TEXT NOT NULL,
      agent_id TEXT,
      owner_kind TEXT NOT NULL DEFAULT 'platform'
        CHECK (owner_kind IN ('platform', 'user', 'agent')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  return db as unknown as AppDatabase;
}

const stubLlm = {
  getStatus: () => ({ state: "stopped" as const }),
} as unknown as LlmManager;

describe("onboarding-tenant", () => {
  it("tracks llmReady and completed flags per workspace", () => {
    const db = emptyTenantDb();
    const before = getOnboardingStatus(stubLlm, db);
    assert.equal(before.completed, false);
    assert.equal(before.llmReady, false);

    markLlmReady(db);
    const mid = getOnboardingStatus(stubLlm, db);
    assert.equal(mid.llmReady, true);
    assert.equal(mid.completed, false);

    markOnboardingComplete(db);
    const after = getOnboardingStatus(stubLlm, db);
    assert.equal(after.completed, true);
    assert.equal(after.llmReady, true);

    resetOnboarding(db);
    const reset = getOnboardingStatus(stubLlm, db);
    assert.equal(reset.completed, false);
    assert.equal(reset.llmReady, false);
  });

  it("does not inherit onboarding across workspaces", () => {
    const a = emptyTenantDb();
    const b = emptyTenantDb();
    markOnboardingComplete(a);
    markLlmReady(a);
    const statusB = getOnboardingStatus(stubLlm, b);
    assert.equal(statusB.completed, false);
    assert.equal(statusB.llmReady, false);
  });

  it("treats null tenant db as incomplete", () => {
    const none = getOnboardingStatus(stubLlm, null);
    assert.equal(none.completed, false);
    assert.equal(none.llmReady, false);
  });

  it("does not treat platform CURSOR_API_KEY as tenant llmReady on hub", () => {
    const prevKey = process.env.CURSOR_API_KEY;
    process.env.CURSOR_API_KEY = "test-platform-cursor-key";
    try {
      const db = emptyTenantDb();
      const status = getOnboardingStatus(stubLlm, db);
      assert.equal(status.cursorConnected, true);
      assert.equal(status.llmReady, false);
    } finally {
      if (prevKey === undefined) delete process.env.CURSOR_API_KEY;
      else process.env.CURSOR_API_KEY = prevKey;
    }
  });

  it("does not treat platform OPENAI_API_KEY as tenant llmReady on hub", () => {
    const prevKey = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = "test-platform-openai-key";
    try {
      const db = emptyTenantDb();
      assert.equal(getOnboardingStatus(stubLlm, db).llmReady, false);
    } finally {
      if (prevKey === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = prevKey;
    }
  });

  it("marks llmReady from Vault OpenAI / Anthropic / Cursor keys", () => {
    const openaiDb = emptyTenantDb();
    upsertOpenAiApiKey(openaiDb, "sk-test-openai-vault-key");
    assert.equal(getOnboardingStatus(stubLlm, openaiDb).llmReady, true);

    const anthropicDb = emptyTenantDb();
    upsertAnthropicApiKey(anthropicDb, "sk-ant-test-vault-key");
    assert.equal(getOnboardingStatus(stubLlm, anthropicDb).llmReady, true);

    const cursorDb = emptyTenantDb();
    upsertCursorApiKey(cursorDb, "cursor-test-vault-key");
    const cursorStatus = getOnboardingStatus(stubLlm, cursorDb);
    assert.equal(cursorStatus.cursorConnected, true);
    assert.equal(cursorStatus.llmReady, true);
  });
});
