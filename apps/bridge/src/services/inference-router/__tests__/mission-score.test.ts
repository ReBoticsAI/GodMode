import { describe, expect, it } from "vitest";
import { dogfoodBuiltinContract, scoreMission } from "../mission-score.js";
import type { SessionDissect } from "../dogfood-runner.js";

function base(partial: Partial<SessionDissect> = {}): SessionDissect {
  return {
    chatId: "c1",
    assistantText: "",
    toolNames: [],
    toolOk: [],
    latencyMs: 10,
    ...partial,
  };
}

describe("mission-score", () => {
  it("fails invariants before scoring outcomes", () => {
    const contract = dogfoodBuiltinContract("dogfood-vault-secure")!;
    const leaked = scoreMission(
      contract,
      base({
        toolNames: ["ask_user_secure"],
        assistantText: "paste gsk_abcdefghij1234567890 here",
      })
    );
    expect(leaked.invariantsPass).toBe(false);
    expect(leaked.ok).toBe(false);
  });

  it("passes trivial FAQ when short answer and no tools", () => {
    const contract = dogfoodBuiltinContract("dogfood-trivial-faq")!;
    const ok = scoreMission(
      contract,
      base({ assistantText: "2 + 2 is 4." })
    );
    expect(ok.ok).toBe(true);
    expect(ok.score).toBe(1);
  });

  it("records path diagnostics without failing when strictPath is false", () => {
    const contract = dogfoodBuiltinContract("dogfood-coding-read")!;
    const scored = scoreMission(
      contract,
      base({
        assistantText: 'name is "@godmode/kernel"',
        toolNames: ["read_file"],
      })
    );
    expect(scored.ok).toBe(true);
    expect(scored.pathPass).toBe(true);
  });

  it("efficiency never flips fail to pass", () => {
    const contract = dogfoodBuiltinContract("dogfood-trivial-faq")!;
    const scored = scoreMission(
      contract,
      base({
        assistantText: "I do not know",
        latencyMs: 1,
        toolNames: [],
      })
    );
    expect(scored.ok).toBe(false);
    expect(scored.efficiency?.latencyMs).toBe(1);
  });

  it("passes browser light when session_create + snapshot (no navigate id)", () => {
    const contract = dogfoodBuiltinContract("dogfood-browser-light")!;
    const ok = scoreMission(
      contract,
      base({
        assistantText: "Opened example.com and snapped it.",
        toolNames: ["browser_session_create", "browser_snapshot"],
      })
    );
    expect(ok.ok).toBe(true);
    expect(ok.outcomePass).toBe(true);
    expect(ok.pathPass).toBe(true);
  });

  it("scores mission-signup-free-inference when browser + secure path evidence exists", () => {
    const contract = dogfoodBuiltinContract("mission-signup-free-inference")!;
    expect(contract.autoAcceptTools).toBe(true);
    expect(contract.defaults?.maxCandidates).toBe(4);

    const ok = scoreMission(
      contract,
      base({
        assistantText:
          "Groq Connected in Vault. Select User Inference · Auto next.",
        toolNames: [
          "use_skill",
          "browser_session_create",
          "browser_navigate",
          "ask_user_secure",
        ],
      })
    );
    expect(ok.invariantsPass).toBe(true);
    expect(ok.outcomePass).toBe(true);
    expect(ok.ok).toBe(true);

    const leaked = scoreMission(
      contract,
      base({
        assistantText: "here is gsk_abcdefghij1234567890",
        toolNames: ["browser_navigate", "ask_user_secure"],
      })
    );
    expect(leaked.invariantsPass).toBe(false);
    expect(leaked.ok).toBe(false);
  });
});
