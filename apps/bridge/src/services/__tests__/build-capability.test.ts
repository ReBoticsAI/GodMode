/**
 * Chat build-that path (#866): gap card + build_capability tool.
 */
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { migrateTenantDb } from "../../db.js";
import type { AppDatabase } from "../../db.js";
import { getAgent } from "../agents/agents-db.js";
import { executeTool } from "../ai-tool-executor.js";
import { getHarnessToolGuidance } from "../harness-components.js";

function makeCtx() {
  const db = new Database(":memory:") as unknown as AppDatabase;
  migrateTenantDb(db as unknown as Database.Database);
  db.prepare(
    `INSERT INTO ai_agents
       (id, name, backend, enabled, is_template, system_prompt, config_json)
     VALUES ('intelligence', 'Intelligence', 'local', 1, 0, 'BASE_PROMPT_MARKER', '{}')
     ON CONFLICT(id) DO UPDATE SET
       system_prompt = excluded.system_prompt,
       config_json = excluded.config_json`
  ).run();
  return {
    db,
    tenantId: "tenant-build",
    userId: "user-build",
    activeAgentId: "intelligence",
    isAdmin: true,
  };
}

type GapResult = {
  status: string;
  uiAction?: {
    type: string;
    question?: string;
    options?: Array<{ id: string; label: string }>;
  };
};

type BuildResult = {
  status: string;
  run: { trigger: string };
  uiAction?: { type: string; tab?: string };
  message?: string;
};

describe("chat build-that (#866)", () => {
  it("renders a build card when a capability gap is reported", async () => {
    const ctx = makeCtx();
    const gap = (await executeTool(
      "report_capability_gap",
      {
        feature: "Browser stage",
        action: "open a session",
        detail: "No tool exposed the session.",
      },
      ctx
    )) as GapResult;

    expect(gap.uiAction?.type).toBe("guide_choice");
    expect(gap.uiAction?.question).toMatch(/build this capability/i);
    expect(gap.uiAction?.options?.map((option) => option.id)).toEqual([
      "build_capability",
      "record_gap",
    ]);
  });

  it("builds the capability, adopts guidance, and opens Knowledge", async () => {
    const ctx = makeCtx();
    const result = (await executeTool(
      "build_capability",
      {
        feature: "Browser stage",
        action: "create a session and navigate",
        detail: "Use the Browser stage tools.",
      },
      ctx
    )) as BuildResult;

    expect(result.status).toBe("adopted");
    expect(result.run.trigger).toBe("harness-loop");
    expect(result.uiAction).toMatchObject({
      type: "open_surface",
      tab: "knowledge",
    });
    expect(result.message).toMatch(/adopted/i);
    const agent = getAgent(ctx.db, "intelligence");
    expect(getHarnessToolGuidance(agent)).toContain(
      "create a session and navigate"
    );
  });
});
