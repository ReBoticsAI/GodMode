import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { migrateTenantDb } from "../../db.js";
import type { AppDatabase } from "../../db.js";
import {
  LEGACY_PERSONAL_DIGITAL_YOU_TOOL_NAMES,
  personalDigitalYouToolNames,
} from "../ai-tools-registry.js";
import { getAgent, updateAgent } from "../agents/agents-db.js";
import { ensureUserAgent, userAgentIdForUserId } from "../agents/user-agent.js";

function makeDb(): AppDatabase {
  const db = new Database(":memory:") as unknown as AppDatabase;
  migrateTenantDb(db as unknown as Database.Database);
  return db;
}

const user = {
  id: "persona-tools-user",
  email: "persona-tools@example.com",
  display_name: "Persona Tools",
};

describe("personal persona tool allowlist", () => {
  it("grants browser, computer, and ask-user tools by default", () => {
    const names = new Set(personalDigitalYouToolNames());
    for (const name of [
      "ask_user_choice",
      "ask_user_secure",
      "browser_session_create",
      "browser_session_pause",
      "browser_session_takeover",
      "browser_session_resume",
      "computer_session_create",
      "computer_session_takeover",
    ]) {
      expect(names.has(name)).toBe(true);
    }
  });

  it("repairs a persona agent still on the legacy allowlist", () => {
    const db = makeDb();
    ensureUserAgent(db, user);
    const agentId = userAgentIdForUserId(user.id);
    const created = getAgent(db, agentId);
    expect(created?.toolAllow).toContain("browser_session_create");

    updateAgent(db, agentId, {
      // The 9-tool default shipped before open_surface was added.
      toolAllow: [...LEGACY_PERSONAL_DIGITAL_YOU_TOOL_NAMES].filter(
        (name) => name !== "open_surface"
      ),
    });
    ensureUserAgent(db, user);
    const repaired = getAgent(db, agentId);
    expect(repaired?.toolAllow).toContain("browser_session_create");
    expect(repaired?.toolAllow).toContain("browser_session_pause");
    expect(repaired?.toolAllow).toContain("computer_session_create");
    expect(repaired?.toolAllow).toContain("ask_user_secure");
  });
});
