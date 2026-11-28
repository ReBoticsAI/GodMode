import { beforeEach, describe, expect, it } from "vitest";
import {
  resetSystemOneCachesForTests,
  scoreSystemOneDecisions,
} from "../system-one.js";
import type { RosterEntry } from "../types.js";

/** Tiny fixed vectors so cosine is deterministic without a live embedder. */
function vec(seed: number, dim = 8): number[] {
  const out: number[] = [];
  for (let i = 0; i < dim; i++) {
    out.push(Math.sin(seed * 17 + i * 3) * 0.5 + 0.5);
  }
  return out;
}

const TEXT_VECS: Record<string, number[]> = {
  "hi there": vec(1),
  "trivial short FAQ greeting yes-no or one-line lookup": vec(1),
  "normal conversational chat dialogue explanation or advice": vec(2),
  "needs agent tools browser shell files workflows or multi-step actions":
    vec(3),
  "hard multi-step reasoning architecture refactor long context deep analysis":
    vec(4),
  "direct short answer without deep reasoning": vec(1),
  "needs deep careful step by step reasoning": vec(4),
  "plain conversation no tools needed": vec(1),
  "may need a light tool like browser navigate or ask user": vec(2),
  "needs browser shell mcp skills or multi-tool agent use": vec(3),
  "requires function calling or tool use": vec(3),
  "requires image or vision understanding": vec(5),
  "requires very long context large document": vec(6),
  "refactor the architecture with deep analysis": vec(4),
  "groq model llama-fast. Band trivial. Free.": vec(10),
  "google_ai model gemini-smart. Band hard. Free.": vec(4),
};

const roster: RosterEntry[] = [
  {
    id: "fast-row",
    provider: "groq",
    model: "llama-fast",
    band: "trivial",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 30 },
    capabilities: [],
    blurb: "groq model llama-fast. Band trivial. Free.",
  },
  {
    id: "smart-row",
    provider: "google_ai",
    model: "gemini-smart",
    band: "hard",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 20 },
    capabilities: ["tools"],
    blurb: "google_ai model gemini-smart. Band hard. Free.",
  },
];

async function mockEmbed(
  _base: string,
  text: string,
  _signal: AbortSignal
): Promise<number[]> {
  const key = text.trim();
  if (TEXT_VECS[key]) return TEXT_VECS[key]!;
  // Unknown blurbs / prompts: unique-ish from hash
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return vec(Math.abs(h % 97) + 7);
}

describe("scoreSystemOneDecisions", () => {
  beforeEach(() => {
    resetSystemOneCachesForTests();
  });

  it("scores band+knobs from prototypes and ranks rosterFit", async () => {
    const hard = await scoreSystemOneDecisions({
      userText: "refactor the architecture with deep analysis",
      heuristicBand: "chat",
      roster,
      embedFn: mockEmbed,
    });
    expect(hard.source).toBe("embeddings");
    expect(hard.band).toBe("hard");
    expect(hard.enableThinking).toBe(true);
    expect(hard.rosterFitTop[0]?.id).toBe("smart-row");
    expect(hard.bandAxis?.choice).toBe("hard");
  });

  it("abstains to heuristic floor when embed returns empty", async () => {
    const out = await scoreSystemOneDecisions({
      userText: "hi there",
      heuristicBand: "trivial",
      roster,
      embedFn: async () => [],
    });
    expect(out.source).toBe("heuristic");
    expect(out.band).toBe("trivial");
    expect(out.reasons.some((r) => r.includes("embed empty"))).toBe(true);
  });

  it("keeps hard-fact needCaps for vision even if soft scores disagree", async () => {
    const out = await scoreSystemOneDecisions({
      userText: "hi there",
      heuristicBand: "chat",
      roster,
      hasImages: true,
      embedFn: mockEmbed,
    });
    expect(out.needCaps).toContain("vision");
  });
});
