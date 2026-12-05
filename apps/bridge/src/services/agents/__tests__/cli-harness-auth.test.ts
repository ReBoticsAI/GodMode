import Database from "better-sqlite3";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppDatabase } from "../../../db.js";
import {
  buildHarnessSpawnEnv,
  clearCliHarnessProbeCachesForTests,
} from "../cli-harness-auth.js";
import { getCliHarness } from "../cli-harness-catalog.js";

vi.mock("../../cursor-subscription.js", () => ({
  resolveCursorApiKey: () => null,
  probeCursorCliAuth: async () => ({ ok: false, detail: "not logged in" }),
}));

function openDb(): AppDatabase {
  return new Database(":memory:") as unknown as AppDatabase;
}

describe("cli-harness-auth", () => {
  afterEach(() => {
    clearCliHarnessProbeCachesForTests();
    delete process.env.OPENCODE_API_KEY;
  });

  it("injects Vault secret into empty env keys only", () => {
    const entry = getCliHarness("opencode")!;
    process.env.OPENCODE_API_KEY = "ambient";
    const env = buildHarnessSpawnEnv({
      db: openDb(),
      entry,
      agentId: "cli-opencode",
    });
    expect(env.OPENCODE_API_KEY).toBe("ambient");
  });

  it("leaves env unchanged when no secret", () => {
    const entry = getCliHarness("codex")!;
    const before = process.env.OPENAI_API_KEY;
    const env = buildHarnessSpawnEnv({
      db: openDb(),
      entry,
      agentId: "cli-codex",
    });
    expect(env.OPENAI_API_KEY).toBe(before);
  });
});
