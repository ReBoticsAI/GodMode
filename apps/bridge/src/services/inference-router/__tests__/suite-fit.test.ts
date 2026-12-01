import { describe, expect, it } from "vitest";
import {
  entryFitsBenchSuite,
  filterEntriesForBenchSuite,
  isNonAgentModalityModel,
  toolSetRequiresTools,
} from "../suite-fit.js";
import type { RosterEntry } from "../types.js";

function entry(partial: Partial<RosterEntry> & Pick<RosterEntry, "model">): RosterEntry {
  return {
    id: partial.id ?? `id-${partial.model}`,
    provider: partial.provider ?? "groq",
    model: partial.model,
    band: partial.band ?? "chat",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: {},
    capabilities: partial.capabilities ?? [],
    capabilityScore: partial.capabilityScore,
    tags: partial.tags,
    blurb: partial.blurb,
  };
}

describe("suite-fit", () => {
  it("flags non-agent modalities", () => {
    expect(isNonAgentModalityModel("flux.1-dev")).toBe(true);
    expect(isNonAgentModalityModel("embed-english-v3")).toBe(true);
    expect(isNonAgentModalityModel("north-small-translate-1.0")).toBe(true);
    expect(isNonAgentModalityModel("llama-3.2-11b-vision-instruct")).toBe(
      true
    );
    expect(isNonAgentModalityModel("bevformer")).toBe(true);
    expect(isNonAgentModalityModel("llama-3.1-8b-instant")).toBe(false);
  });

  it("requires tools for browser but not for none", () => {
    expect(toolSetRequiresTools("browser")).toBe(true);
    expect(toolSetRequiresTools("none")).toBe(false);
    const chatOnly = entry({ model: "chat-llm", band: "chat" });
    const tools = entry({
      model: "agent-llm",
      band: "tools",
      capabilities: ["tools"],
    });
    expect(entryFitsBenchSuite(chatOnly, "none")).toBe(true);
    expect(entryFitsBenchSuite(chatOnly, "browser")).toBe(false);
    expect(entryFitsBenchSuite(tools, "browser")).toBe(true);
  });

  it("keeps tool-capable models whose blurb also mentions vision", () => {
    const visionTools = entry({
      id: "routeway-minimax",
      provider: "routeway",
      model: "minimax-m3.1-flash:free",
      band: "tools",
      capabilities: ["tools", "vision", "long_context"],
      blurb: "Routeway model. Supports tools. Vision.",
    });
    const visionOnly = entry({
      id: "vision-only",
      model: "llama-3.2-11b-vision-instruct",
      capabilities: [],
      blurb: "Vision model",
    });
    expect(entryFitsBenchSuite(visionTools, "coding")).toBe(true);
    expect(entryFitsBenchSuite(visionOnly, "coding")).toBe(false);
  });

  it("ranks groq ahead of high-score nvidia_nim / opencode for browser", () => {
    const tools = { capabilities: ["tools"] as string[] };
    const list = filterEntriesForBenchSuite(
      [
        entry({
          id: "nim-hi",
          provider: "nvidia_nim",
          model: "nim-chat",
          capabilityScore: 0.99,
          ...tools,
        }),
        entry({
          id: "oc-hi",
          provider: "opencode_console",
          model: "oc-chat",
          capabilityScore: 0.98,
          ...tools,
        }),
        entry({
          id: "groq-lo",
          provider: "groq",
          model: "llama",
          capabilityScore: 0.4,
          ...tools,
        }),
      ],
      "browser"
    );
    expect(list.map((e) => e.id)).toEqual(["groq-lo", "nim-hi", "oc-hi"]);
  });

  it("prefer callback lifts Auto roster seats first", () => {
    const tools = { capabilities: ["tools"] as string[] };
    const list = filterEntriesForBenchSuite(
      [
        entry({
          id: "catalog",
          provider: "groq",
          model: "catalog-only",
          capabilityScore: 0.9,
          ...tools,
        }),
        entry({
          id: "roster",
          provider: "cohere",
          model: "roster-seat",
          capabilityScore: 0.2,
          ...tools,
        }),
      ],
      "browser",
      { prefer: (e) => e.id === "roster" }
    );
    expect(list[0]?.id).toBe("roster");
  });
});
