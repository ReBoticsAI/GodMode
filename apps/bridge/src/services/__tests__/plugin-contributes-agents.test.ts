import { describe, expect, it } from "vitest";
import { parseGodmodePluginManifest } from "@godmode/plugin-api";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

describe("contributes.agents manifest", () => {
  it("parses Official CLI harness pack manifest", () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const manifestPath = path.resolve(
      here,
      "../../../data/marketplace-plugins/godmode-cli-harness-agents/godmode.plugin.json"
    );
    const raw = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const parsed = parseGodmodePluginManifest(raw);
    expect(parsed.id).toBe("godmode-cli-harness-agents");
    expect(parsed.contributes?.agents?.map((a) => a.id).sort()).toEqual([
      "cli-claude",
      "cli-codex",
      "cli-cursor",
      "cli-gemini",
      "cli-opencode",
    ]);
    const oc = parsed.contributes?.agents?.find((a) => a.id === "cli-opencode");
    expect(oc?.backend).toBe("cli");
    expect(oc?.config?.cliHarnessId).toBe("opencode");
    expect(oc?.config?.model).toBe("opencode/big-pickle");
    const agy = parsed.contributes?.agents?.find((a) => a.id === "cli-gemini");
    expect(agy?.name).toBe("Antigravity");
    expect(agy?.config?.cliHarnessId).toBe("antigravity_cli");
    expect(agy?.config?.command).toBe("agy");
  });

  it("rejects invalid contributes.agents", () => {
    expect(() =>
      parseGodmodePluginManifest({
        id: "bad",
        version: "0.0.1",
        name: "Bad",
        contributes: { agents: [{ name: "x" }] },
      })
    ).toThrow(/contributes\.agents\[0\]\.id/);
  });
});
