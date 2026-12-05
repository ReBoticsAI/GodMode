import { beforeEach, describe, expect, it } from "vitest";
import {
  resetSystemOneCachesForTests,
  scoreSystemOneDecisions,
} from "../system-one.js";
import type { RosterEntry } from "../types.js";

function vec(seed: number, dim = 8): number[] {
  const out: number[] = [];
  for (let i = 0; i < dim; i++) {
    out.push(Math.sin(seed * 17 + i * 3) * 0.5 + 0.5);
  }
  return out;
}

const TEXT_VECS: Record<string, number[]> = {
  "open the browser and fill the signup form": vec(30),
  "browser automation fill forms click navigate snapshot": vec(30),
  "no tools plain chat greeting or FAQ": vec(1),
  "hi": vec(1),
  "trivial short FAQ greeting yes-no or one-line lookup": vec(1),
  "normal conversational chat dialogue explanation or advice": vec(2),
  "needs agent tools browser shell files workflows or multi-step actions":
    vec(30),
  "hard multi-step reasoning architecture refactor long context deep analysis":
    vec(4),
  "direct short answer without deep reasoning": vec(1),
  "needs deep careful step by step reasoning": vec(4),
  "plain conversation no tools needed": vec(1),
  "may need a light tool like browser navigate or ask user": vec(30),
  "needs browser shell mcp skills or multi-tool agent use": vec(30),
  "light signup ask user or simple browser navigate": vec(30),
  "read write list files edit code on disk filesystem": vec(40),
  "git status commit push pull request clone branch": vec(41),
  "coding agent edit files terminal git codebase search refactor": vec(42),
  "vault secrets api keys secure paste credentials connect provider": vec(43),
  "full agent toolkit multi-domain tools workflows plugins everything": vec(44),
  "requires function calling or tool use": vec(30),
  "requires image or vision understanding": vec(5),
  "requires very long context large document": vec(6),
};

const roster: RosterEntry[] = [
  {
    id: "r1",
    provider: "groq",
    model: "x",
    band: "tools",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: {},
    capabilities: ["tools"],
    blurb: "groq free tools",
  },
];

async function mockEmbed(
  _base: string,
  text: string,
  _signal: AbortSignal
): Promise<number[]> {
  const key = text.trim();
  if (TEXT_VECS[key]) return TEXT_VECS[key]!;
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return vec(Math.abs(h % 97) + 7);
}

describe("system-one toolSet", () => {
  beforeEach(() => {
    resetSystemOneCachesForTests();
  });

  it("scores browser toolSet for browserish prompts", async () => {
    const out = await scoreSystemOneDecisions({
      userText: "open the browser and fill the signup form",
      heuristicBand: "chat",
      roster,
      hasTools: true,
      embedFn: mockEmbed,
    });
    expect(out.toolSet).not.toBe("none");
    expect(["browser", "light", "coding", "full"]).toContain(out.toolSet);
  });

  it("hard-fact hasTools refuses none", async () => {
    const out = await scoreSystemOneDecisions({
      userText: "hi",
      heuristicBand: "trivial",
      roster,
      hasTools: true,
      embedFn: mockEmbed,
    });
    expect(out.toolSet).not.toBe("none");
  });
});
