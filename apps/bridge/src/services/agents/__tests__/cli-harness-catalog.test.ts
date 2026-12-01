import { describe, expect, it } from "vitest";
import {
  CLI_HARNESS_CATALOG,
  getCliHarness,
  getCliHarnessByAgentId,
  interpolateHarnessArgs,
  listCliHarnesses,
} from "../cli-harness-catalog.js";

describe("cli-harness-catalog", () => {
  it("lists five harnesses with stable ids", () => {
    const ids = listCliHarnesses().map((h) => h.id);
    expect(ids).toEqual([
      "opencode",
      "claude_code",
      "cursor",
      "codex",
      "antigravity_cli",
    ]);
    expect(CLI_HARNESS_CATALOG).toHaveLength(5);
  });

  it("defaults OpenCode model to big-pickle via provider/model", () => {
    const oc = getCliHarness("opencode");
    expect(oc?.defaultModel).toBe("opencode/big-pickle");
    expect(oc?.backend).toBe("cli");
    expect(oc?.agentId).toBe("cli-opencode");
    expect(oc?.agentName).toBe("OpenCode");
  });

  it("resolves Antigravity as agy with legacy gemini_cli alias", () => {
    const agy = getCliHarness("antigravity_cli");
    expect(agy?.command).toBe("agy");
    expect(agy?.agentId).toBe("cli-gemini");
    expect(agy?.agentName).toBe("Antigravity");
    expect(agy?.argsTemplate.join(" ")).toContain("--print");
    expect(agy?.resumeArgsTemplate?.join(" ")).toContain("--conversation");
    expect(getCliHarness("gemini_cli")?.id).toBe("antigravity_cli");
    expect(getCliHarnessByAgentId("cli-gemini")?.id).toBe("antigravity_cli");
  });

  it("resolves by agent id", () => {
    expect(getCliHarnessByAgentId("cli-cursor")?.id).toBe("cursor");
    expect(getCliHarnessByAgentId("missing")).toBeNull();
  });

  it("interpolates prompt model and session", () => {
    const args = interpolateHarnessArgs(
      ["run", "-s", "{{session}}", "-m", "{{model}}", "{{prompt}}"],
      { session: "ses_1", model: "opencode/big-pickle", prompt: "hello" }
    );
    expect(args).toEqual([
      "run",
      "-s",
      "ses_1",
      "-m",
      "opencode/big-pickle",
      "hello",
    ]);
  });

  it("includes resume templates for opencode, cursor, and antigravity", () => {
    expect(getCliHarness("opencode")?.resumeArgsTemplate?.join(" ")).toContain(
      "{{session}}"
    );
    expect(getCliHarness("cursor")?.resumeArgsTemplate?.join(" ")).toContain(
      "{{session}}"
    );
    expect(
      getCliHarness("antigravity_cli")?.resumeArgsTemplate?.join(" ")
    ).toContain("{{session}}");
  });
});
