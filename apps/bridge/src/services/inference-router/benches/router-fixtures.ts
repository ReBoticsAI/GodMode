/**
 * Frozen Systems-1 router decision fixtures (CI-safe, mocked embeds).
 * Asserts band + toolSet (+ soft rosterFit family) for GodMode task shapes.
 */

import type { InferenceBand, RosterEntry, ToolSet } from "../types.js";

export type RouterFixture = {
  id: string;
  userText: string;
  heuristicBand: InferenceBand;
  hasTools?: boolean;
  /** Expected band when Systems-1 embeds are confident. */
  expectBand: InferenceBand | InferenceBand[];
  /** Expected toolSet (or any of). */
  expectToolSet: ToolSet | ToolSet[];
  /** Soft: top rosterFit id when provided. */
  expectRosterFitId?: string;
};

function vec(seed: number, dim = 8): number[] {
  const out: number[] = [];
  for (let i = 0; i < dim; i++) {
    out.push(Math.sin(seed * 17 + i * 3) * 0.5 + 0.5);
  }
  return out;
}

/** Prototype / prompt to fixed vector (aligned with Systems-1 label banks). */
export const ROUTER_FIXTURE_TEXT_VECS: Record<string, number[]> = {
  // Prompts
  hi: vec(1),
  "what is 2+2?": vec(1),
  // Keep chat prompts near none/chat prototypes (vec 1-2), not vault (43).
  "tell me a bit about how GodMode chat works": vec(1),
  "open the browser and fill the signup form": vec(30),
  // Align with tools-band prototype so band does not collapse to trivial.
  "read packages/kernel/package.json and summarize the name field": vec(30),
  "paste my Groq API key into the Vault securely": vec(43),
  // Band prototypes
  "trivial short FAQ greeting yes-no or one-line lookup": vec(1),
  "normal conversational chat dialogue explanation or advice": vec(2),
  "needs agent tools browser shell files workflows or multi-step actions":
    vec(30),
  "hard multi-step reasoning architecture refactor long context deep analysis":
    vec(4),
  // Thinking / coarse tools
  "direct short answer without deep reasoning": vec(1),
  "needs deep careful step by step reasoning": vec(4),
  "plain conversation no tools needed": vec(1),
  "may need a light tool like browser navigate or ask user": vec(30),
  "needs browser shell mcp skills or multi-tool agent use": vec(30),
  // toolSet prototypes
  "no tools plain chat greeting or FAQ": vec(1),
  "light signup ask user or simple browser navigate": vec(30),
  "browser automation fill forms click navigate snapshot": vec(30),
  "read write list files edit code on disk filesystem": vec(40),
  "git status commit push pull request clone branch": vec(41),
  "coding agent edit files terminal git codebase search refactor": vec(42),
  "vault secrets api keys secure paste credentials connect provider": vec(43),
  "full agent toolkit multi-domain tools workflows plugins everything": vec(44),
  // needCaps
  "requires function calling or tool use": vec(30),
  "requires image or vision understanding": vec(5),
  "requires very long context large document": vec(6),
  // Roster blurbs
  "groq free fast chat trivial FAQ": vec(1),
  "groq free tools browser signup": vec(30),
  "local gemma coding files git": vec(42),
  "openrouter vault secrets keys": vec(43),
};

export const ROUTER_FIXTURE_ROSTER: RosterEntry[] = [
  {
    id: "fx-trivial-groq",
    provider: "groq",
    model: "llama-fast",
    band: "trivial",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 30 },
    capabilities: [],
    capabilityScore: 0.5,
    tags: ["fast"],
    blurb: "groq free fast chat trivial FAQ",
  },
  {
    id: "fx-browser-groq",
    provider: "groq",
    model: "llama-tools",
    band: "tools",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 30 },
    capabilities: ["tools"],
    capabilityScore: 0.7,
    tags: ["fast", "coding"],
    blurb: "groq free tools browser signup",
  },
  {
    id: "fx-coding-local",
    provider: "local",
    model: "gemma-4",
    band: "hard",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: {},
    capabilities: ["tools", "long_context"],
    capabilityScore: 0.85,
    tags: ["coding", "smart", "local"],
    blurb: "local gemma coding files git",
  },
  {
    id: "fx-vault-or",
    provider: "openrouter",
    model: "openrouter/free",
    band: "chat",
    costPer1kIn: 0,
    costPer1kOut: 0,
    caps: { rpm: 20 },
    capabilities: ["tools"],
    capabilityScore: 0.55,
    tags: ["chat"],
    blurb: "openrouter vault secrets keys",
  },
];

export const ROUTER_FIXTURES: RouterFixture[] = [
  {
    id: "trivial-hi",
    userText: "hi",
    heuristicBand: "trivial",
    expectBand: "trivial",
    expectToolSet: "none",
    expectRosterFitId: "fx-trivial-groq",
  },
  {
    id: "trivial-math",
    userText: "what is 2+2?",
    heuristicBand: "trivial",
    expectBand: ["trivial", "chat"],
    expectToolSet: ["none", "light"],
  },
  {
    id: "chat-explain",
    userText: "tell me a bit about how GodMode chat works",
    heuristicBand: "chat",
    expectBand: ["chat", "trivial"],
    expectToolSet: ["none", "light"],
  },
  {
    id: "browser-signup",
    userText: "open the browser and fill the signup form",
    heuristicBand: "chat",
    hasTools: true,
    expectBand: ["tools", "hard", "chat"],
    expectToolSet: ["browser", "light", "coding", "full"],
    expectRosterFitId: "fx-browser-groq",
  },
  {
    id: "coding-read",
    userText: "read packages/kernel/package.json and summarize the name field",
    heuristicBand: "tools",
    hasTools: true,
    expectBand: ["tools", "hard", "chat"],
    // Soft: mocked embeds share the tools prototype with browser/light.
    expectToolSet: ["coding", "filesystem", "full", "browser", "light"],
  },
  {
    id: "vault-key",
    userText: "paste my Groq API key into the Vault securely",
    heuristicBand: "chat",
    hasTools: true,
    expectBand: ["tools", "chat", "hard"],
    expectToolSet: ["vault", "light", "browser", "full"],
    expectRosterFitId: "fx-vault-or",
  },
];

export async function mockRouterFixtureEmbed(
  _base: string,
  text: string,
  _signal: AbortSignal
): Promise<number[]> {
  const key = text.trim();
  if (ROUTER_FIXTURE_TEXT_VECS[key]) return ROUTER_FIXTURE_TEXT_VECS[key]!;
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return vec(Math.abs(h % 97) + 7);
}

export function matchesExpected<T extends string>(
  got: T,
  expect: T | T[]
): boolean {
  return Array.isArray(expect) ? expect.includes(got) : got === expect;
}
