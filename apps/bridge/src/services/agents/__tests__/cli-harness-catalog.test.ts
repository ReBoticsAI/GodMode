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
      "gemini_cli",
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

  it("resolves by agent id", () => {
    expect(getCliHarnessByAgentId("cli-cursor")?.id).toBe("cursor");
    expect(getCliHarnessByAgentId("missing")).toBeNull();
  });

  it("labels Grok Build and Antigravity with stable ids", () => {
    const cursor = getCliHarness("cursor");
    expect(cursor?.label).toBe("Grok Build");
    expect(cursor?.agentName).toBe("Grok Build");
    expect(cursor?.command).toBe("cursor-agent");
    expect(cursor?.agentId).toBe("cli-cursor");

    const agy = getCliHarness("gemini_cli");
    expect(agy?.label).toBe("Antigravity");
    expect(agy?.agentName).toBe("Antigravity");
    expect(agy?.command).toBe("agy");
    expect(agy?.commandAliases).toEqual(["gemini"]);
    expect(agy?.agentId).toBe("cli-gemini");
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

  it("includes resume templates for opencode and cursor", () => {
    expect(getCliHarness("opencode")?.resumeArgsTemplate?.join(" ")).toContain(
      "{{session}}"
    );
    expect(getCliHarness("cursor")?.resumeArgsTemplate?.join(" ")).toContain(
      "{{session}}"
    );
  });
});
