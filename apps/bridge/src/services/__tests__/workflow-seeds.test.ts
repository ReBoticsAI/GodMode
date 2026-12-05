import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { migrateTenantDb } from "../../db.js";

describe("workflow seeds (#635)", () => {
  it("seeds signup-opencode-console via boot migration v33", () => {
    const db = new Database(":memory:");
    migrateTenantDb(db);

    const row = db
      .prepare(
        `SELECT id, name, enabled, agent_id, config_json FROM ai_workflows WHERE id = 'signup-opencode-console'`
      )
      .get() as
      | {
          id: string;
          name: string;
          enabled: number;
          agent_id: string | null;
          config_json: string;
        }
      | undefined;

    expect(row).toBeTruthy();
    expect(row!.name).toBe("Signup OpenCode Console (Big Pickle)");
    expect(row!.enabled).toBe(1);
    expect(row!.agent_id).toBe("intelligence");
    expect(
      (
        db
          .prepare(`SELECT name FROM schema_version WHERE version = 33`)
          .get() as { name: string } | undefined
      )?.name
    ).toBe("signup_opencode_console_workflow_v1");

    const graph = JSON.parse(row!.config_json) as {
      nodes: Array<{ id: string; type: string; config?: { tool?: string } }>;
      edges: Array<{ from: string; to: string; label?: string }>;
    };
    expect(graph.nodes.map((n) => n.id)).toEqual([
      "trigger",
      "load_skill",
      "signup_browser",
      "mint_and_vault",
      "verify",
      "done",
    ]);
    expect(graph.nodes.find((n) => n.id === "load_skill")?.config?.tool).toBe(
      "use_skill"
    );
    expect(graph.nodes.some((n) => n.type === "pause")).toBe(false);
    expect(row!.config_json).toMatch(/attempt first|Auto accept|Vaulted/i);
    expect(
      graph.edges.some(
        (e) => e.from === "signup_browser" && e.to === "mint_and_vault"
      )
    ).toBe(true);
  });

  it("seeds signup-groq and fill-user-inference via boot migration v34/v38", () => {
    const db = new Database(":memory:");
    migrateTenantDb(db);

    expect(
      (
        db
          .prepare(`SELECT name FROM schema_version WHERE version = 34`)
          .get() as { name: string } | undefined
      )?.name
    ).toBe("fill_user_inference_workflows_v1");
    expect(
      (
        db
          .prepare(`SELECT name FROM schema_version WHERE version = 35`)
          .get() as { name: string } | undefined
      )?.name
    ).toBe("ask_user_secure_signup_workflows_v1");
    expect(
      (
        db
          .prepare(`SELECT name FROM schema_version WHERE version = 38`)
          .get() as { name: string } | undefined
      )?.name
    ).toBe("autonomous_signup_free_inference_v1");

    const groq = db
      .prepare(
        `SELECT id, name, enabled, config_json FROM ai_workflows WHERE id = 'signup-groq'`
      )
      .get() as {
      id: string;
      name: string;
      enabled: number;
      config_json: string;
    } | undefined;
    expect(groq?.name).toBe("Signup Groq (Free Inference)");
    expect(groq?.enabled).toBe(1);
    expect(groq?.config_json).toContain("ask_user_secure");
    expect(groq?.config_json).toMatch(/signup_browser|attempt first|Auto accept/i);
    expect(groq?.config_json).not.toContain("human_auth");
    const groqGraph = JSON.parse(groq!.config_json) as {
      nodes: Array<{ id: string; type: string }>;
    };
    expect(groqGraph.nodes.map((n) => n.id)).toEqual([
      "trigger",
      "load_skill",
      "signup_browser",
      "mint_and_vault",
      "verify",
      "done",
    ]);
    expect(groqGraph.nodes.some((n) => n.type === "pause")).toBe(false);

    const fill = db
      .prepare(
        `SELECT id, name, config_json FROM ai_workflows WHERE id = 'fill-user-inference'`
      )
      .get() as { id: string; name: string; config_json: string } | undefined;
    expect(fill?.name).toBe("Fill User Inference · Auto");
    const graph = JSON.parse(fill!.config_json) as {
      nodes: Array<{ id: string; type: string }>;
    };
    expect(graph.nodes.map((n) => n.id)).toEqual([
      "trigger",
      "load_skill",
      "run_groq",
      "after_groq",
      "run_opencode",
      "after_opencode",
      "more_free",
      "done",
    ]);
    expect(graph.nodes.some((n) => n.type === "pause")).toBe(false);

    const mission = db
      .prepare(
        `SELECT id, name, config_json FROM ai_workflows WHERE id = 'mission-signup-free-inference'`
      )
      .get() as { id: string; name: string; config_json: string } | undefined;
    expect(mission?.name).toBe("Mission: Signup free Inference (Groq)");
    expect(mission?.config_json).toContain("autoAcceptTools");
    expect(mission?.config_json).toMatch(/connect:groq|signup-groq/i);
  });

  it("seeds Scaffold domain plugin via boot migration v26", () => {
    const db = new Database(":memory:");
    migrateTenantDb(db);

    const row = db
      .prepare(
        `SELECT id, name, enabled, agent_id, config_json FROM ai_workflows WHERE id = 'scaffold-domain-plugin'`
      )
      .get() as
      | {
          id: string;
          name: string;
          enabled: number;
          agent_id: string | null;
          config_json: string;
        }
      | undefined;

    expect(row).toBeTruthy();
    expect(row!.name).toBe("Scaffold domain plugin");
    expect(row!.enabled).toBe(1);
    expect(row!.agent_id).toBe("intelligence");
    expect(
      (
        db
          .prepare(`SELECT name FROM schema_version WHERE version = 26`)
          .get() as { name: string } | undefined
      )?.name
    ).toBe("scaffold_domain_plugin_workflow_v1");
    expect(
      (
        db
          .prepare(`SELECT name FROM schema_version WHERE version = 27`)
          .get() as { name: string } | undefined
      )?.name
    ).toBe("scaffold_domain_plugin_workflow_ot_v2");
    expect(
      (
        db
          .prepare(`SELECT name FROM schema_version WHERE version = 28`)
          .get() as { name: string } | undefined
      )?.name
    ).toBe("scaffold_domain_plugin_workflow_dogfood_v3");
    expect(
      (
        db
          .prepare(`SELECT name FROM schema_version WHERE version = 29`)
          .get() as { name: string } | undefined
      )?.name
    ).toBe("scaffold_domain_plugin_workflow_run_tools_v4");
    expect(
      (
        db
          .prepare(`SELECT name FROM schema_version WHERE version = 30`)
          .get() as { name: string } | undefined
      )?.name
    ).toBe("scaffold_domain_plugin_ui_verify_v5");
    expect(
      (
        db
          .prepare(`SELECT name FROM schema_version WHERE version = 31`)
          .get() as { name: string } | undefined
      )?.name
    ).toBe("scaffold_domain_plugin_prefer_tools_v6");

    const graph = JSON.parse(row!.config_json) as {
      nodes: Array<{
        type: string;
        config?: {
          tool?: string;
          args?: Record<string, unknown>;
          system?: string;
          maxIterations?: number;
          timeoutMs?: number;
        };
      }>;
    };
    expect(
      graph.nodes.some((n) => n.type === "tool" && n.config?.tool === "use_skill")
    ).toBe(true);
    expect(
      graph.nodes.some(
        (n) =>
          n.type === "tool" &&
          n.config?.tool === "scaffold_plugin" &&
          n.config?.args?.template === "domain"
      )
    ).toBe(true);
    expect(
      graph.nodes.some((n) => n.type === "tool" && n.config?.tool === "build_plugin")
    ).toBe(true);
    expect(
      graph.nodes.some(
        (n) => n.type === "tool" && n.config?.tool === "install_plugin"
      )
    ).toBe(true);
    const prove = graph.nodes.find((n) =>
      n.config?.system?.includes("generated ObjectType tools first")
    );
    expect(prove?.config?.system).toMatch(/list_structure|Welcome/i);
    expect(prove?.config?.system).toMatch(/generated ObjectType tools first/i);
    expect(prove?.config?.maxIterations).toBe(10);
    const implement = graph.nodes.find((n) =>
      n.config?.system?.includes("RecordAdapter") ||
      n.config?.system?.includes("openPluginDb")
    );
    expect(implement?.config?.system).toMatch(/ObjectType|openPluginDb/i);
    expect(implement?.config?.system).toMatch(/blocked|stop|time budget/i);
    expect(
      implement?.config?.maxIterations ??
        (implement?.config as { maxIterations?: number } | undefined)?.maxIterations
    ).toBe(12);
    expect(
      implement?.config?.timeoutMs ??
        (implement?.config as { timeoutMs?: number } | undefined)?.timeoutMs
    ).toBe(300_000);

    // Idempotent: remigrate does not duplicate (v26/v27/v28 already applied).
    migrateTenantDb(db);
    expect(
      (
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM ai_workflows WHERE id = 'scaffold-domain-plugin'`
          )
          .get() as { c: number }
      ).c
    ).toBe(1);

    db.close();
  });

  it("applies v26 on tenants that already stopped before scaffold seed", () => {
    const db = new Database(":memory:");
    migrateTenantDb(db);
    db.prepare(`DELETE FROM ai_workflows WHERE id = 'scaffold-domain-plugin'`).run();
    db.prepare(`DELETE FROM schema_version WHERE version = 26`).run();

    migrateTenantDb(db);

    const row = db
      .prepare(
        `SELECT id, agent_id FROM ai_workflows WHERE id = 'scaffold-domain-plugin'`
      )
      .get() as { id: string; agent_id: string | null } | undefined;
    expect(row?.id).toBe("scaffold-domain-plugin");
    expect(row?.agent_id).toBe("intelligence");

    db.close();
  });
});
