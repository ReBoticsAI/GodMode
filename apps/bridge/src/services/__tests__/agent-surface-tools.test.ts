import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import {
  AGENT_OPEN_SURFACE_IDS,
  AGENT_OPEN_SURFACE_TARGETS,
  resolveAgentOpenSurface,
} from "../agent-surface-tools.js";
import { AI_TOOL_REGISTRY } from "../ai-tools-registry.js";
import { executeTool } from "../ai-tool-executor.js";
import type { AppDatabase } from "../../db.js";

describe("agent open_surface", () => {
  it("resolves every target to an explicit forced open action", () => {
    for (const target of AGENT_OPEN_SURFACE_TARGETS) {
      const resolved = resolveAgentOpenSurface({ surface: target.id });
      expect(resolved.ok).toBe(true);
      if (!resolved.ok) continue;
      expect(resolved.uiAction).toMatchObject({
        type: "open_surface",
        tab: target.id,
        label: target.label,
        force: true,
      });
    }
  });

  it("resolves aliases and normalizes spaces and underscores", () => {
    expect(resolveAgentOpenSurface({ surface: "vault" })).toMatchObject({
      ok: true,
      uiAction: { tab: "personal-vault" },
    });
    expect(resolveAgentOpenSurface({ surface: "personal_vault" })).toMatchObject({
      ok: true,
      uiAction: { tab: "personal-vault" },
    });
    expect(resolveAgentOpenSurface({ surface: "profile" })).toMatchObject({
      ok: true,
      uiAction: { tab: "users" },
    });
    expect(resolveAgentOpenSurface({ surface: "bench" })).toMatchObject({
      ok: true,
      uiAction: { tab: "benchmarks" },
    });
    expect(resolveAgentOpenSurface({ surface: "computer use" })).toMatchObject({
      ok: true,
      uiAction: { tab: "computer" },
    });
  });

  it("carries Vault detail and a custom label", () => {
    const resolved = resolveAgentOpenSurface({
      surface: "platform-vault",
      vault: "inference",
      sub: "subscriptions",
      label: "Inference subscriptions",
    });
    expect(resolved).toMatchObject({
      ok: true,
      message: "Opened Inference subscriptions.",
      uiAction: {
        tab: "platform-vault",
        vault: "inference",
        sub: "subscriptions",
        label: "Inference subscriptions",
        force: true,
      },
    });
  });

  it("rejects missing and unknown surfaces with the allowed list", () => {
    expect(resolveAgentOpenSurface({})).toMatchObject({ ok: false });
    const unknown = resolveAgentOpenSurface({ surface: "nope" });
    expect(unknown.ok).toBe(false);
    if (unknown.ok) return;
    expect(unknown.error).toContain("Unknown surface");
    expect(unknown.error).toContain("tasks");
  });

  it("only exposes tabs the shell actually registers", () => {
    const web = fs.readFileSync(
      path.resolve("apps/web/src/lib/graph-floating-surfaces.ts"),
      "utf8"
    );
    const registered = new Set(
      [...web.matchAll(/^\s+tab: "([^"]+)"/gm)].map((match) => match[1])
    );
    // Dashboard, chat, and the Canvas stages are handled by dedicated events
    // rather than GRAPH_FLOATING_SURFACES.
    const dedicated = new Set([
      "dashboard",
      "chat",
      "computer",
      "terminal",
      "image",
      "video",
      "audio",
    ]);
    for (const id of AGENT_OPEN_SURFACE_IDS) {
      if (dedicated.has(id)) continue;
      expect(registered.has(id), `${id} has no shell surface event`).toBe(true);
    }
  });

  it("advertises open_surface with every target in the enum", () => {
    const tool = AI_TOOL_REGISTRY.find((candidate) => candidate.name === "open_surface");
    expect(tool).toBeTruthy();
    const surface = tool?.parameters.properties?.surface as
      | { enum?: string[] }
      | undefined;
    expect(surface?.enum).toEqual([...AGENT_OPEN_SURFACE_IDS]);
  });

  it("executes through the tool executor and returns the UI action", async () => {
    const db = new Database(":memory:") as unknown as AppDatabase;
    const result = (await executeTool(
      "open_surface",
      { surface: "notebooks", label: "Notebooks" },
      { db, tenantId: "t1", userId: "u1" }
    )) as {
      ok?: boolean;
      uiAction?: { type?: string; tab?: string; force?: boolean };
    };
    expect(result.ok).toBe(true);
    expect(result.uiAction).toMatchObject({
      type: "open_surface",
      tab: "notebooks",
      force: true,
    });
  });
});
