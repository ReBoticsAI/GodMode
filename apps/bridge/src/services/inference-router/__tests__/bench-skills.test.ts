import { beforeEach, describe, expect, it, vi } from "vitest";

const meta = new Map<string, string>();

vi.mock("../../../core-db.js", () => ({
  getCloudDb: () => ({
    prepare: (sql: string) => ({
      run: (...args: unknown[]) => {
        if (String(sql).includes("DELETE FROM platform_meta")) {
          meta.delete(String(args[0]));
        }
      },
    }),
  }),
  getPlatformMeta: (_db: unknown, key: string) => meta.get(key) ?? null,
  setPlatformMeta: (_db: unknown, key: string, value: string) => {
    meta.set(key, value);
  },
}));

vi.mock("../roster.js", () => ({
  getInferenceRoster: () => [
    {
      id: "groq:fast",
      provider: "groq",
      model: "llama-fast",
      band: "trivial",
      capabilities: ["tools"],
      costPer1kIn: 0,
      costPer1kOut: 0,
      capabilityScore: 0.4,
      tags: ["fast"],
    },
    {
      id: "openrouter:smart",
      provider: "openrouter",
      model: "smart",
      band: "tools",
      capabilities: ["tools"],
      costPer1kIn: 0.1,
      costPer1kOut: 0.2,
      capabilityScore: 0.9,
      tags: ["smart"],
    },
  ],
  listAvailableRosterEntries: (
    roster: Array<{ id: string }> | undefined
  ) => roster ?? [],
}));

import {
  AUTO_BENCH_ROSTER_ID,
  getBestRosterForSkill,
  listBenchSkillScores,
  recordBenchSkillScore,
  resetBenchSkillsForTests,
  skillIdFromToolSet,
  skillScoreForRoster,
} from "../bench-skills.js";
import { rankScore } from "../select.js";
import type { RosterEntry } from "../types.js";

describe("bench-skills", () => {
  beforeEach(() => {
    meta.clear();
    resetBenchSkillsForTests();
  });

  it("maps toolSet / band to skill ids", () => {
    expect(skillIdFromToolSet("none", "trivial")).toBe("trivial.faq");
    expect(skillIdFromToolSet("browser")).toBe("browser.light");
    expect(skillIdFromToolSet("light")).toBe("browser.light");
    expect(skillIdFromToolSet("coding")).toBe("coding.read");
    expect(skillIdFromToolSet("filesystem")).toBe("coding.read");
    expect(skillIdFromToolSet("vault")).toBe("vault.secure");
    expect(skillIdFromToolSet("full")).toBeNull();
  });

  it("stores per-skill scores and excludes transport errors from prior", () => {
    recordBenchSkillScore({
      rosterId: "groq:fast",
      provider: "groq",
      model: "llama-fast",
      skillId: "trivial.faq",
      score: 1,
      ok: true,
      chatId: "chat-1",
    });
    recordBenchSkillScore({
      rosterId: "openrouter:smart",
      provider: "openrouter",
      model: "smart",
      skillId: "trivial.faq",
      score: 0,
      ok: false,
      error: "HTTP 429",
    });
    expect(skillScoreForRoster("groq:fast", "trivial.faq")).toBe(1);
    expect(skillScoreForRoster("openrouter:smart", "trivial.faq")).toBeNull();
    expect(listBenchSkillScores({ skillId: "trivial.faq" })).toHaveLength(2);
  });

  it("getBestRosterForSkill prefers bench over catalog when fresh", () => {
    recordBenchSkillScore({
      rosterId: "groq:fast",
      provider: "groq",
      model: "llama-fast",
      skillId: "browser.light",
      score: 0.95,
      ok: true,
    });
    const ranked = getBestRosterForSkill("browser.light", {
      plane: "platform",
      limit: 5,
    });
    expect(ranked[0]?.rosterId).toBe("groq:fast");
    expect(ranked[0]?.source).toBe("bench");
    expect(ranked[1]?.source).toBe("catalog");
  });

  it("isolates user bench scores from the platform prior", () => {
    recordBenchSkillScore(
      {
        rosterId: "groq:fast",
        provider: "groq",
        model: "llama-fast",
        skillId: "trivial.faq",
        score: 1,
        ok: true,
      },
      { plane: "user", userId: "user-a" }
    );
    expect(
      skillScoreForRoster("groq:fast", "trivial.faq", {
        plane: "user",
        userId: "user-a",
      })
    ).toBe(1);
    expect(skillScoreForRoster("groq:fast", "trivial.faq")).toBeNull();
    expect(
      listBenchSkillScores({ skillId: "trivial.faq" }).some(
        (r) => r.rosterId === "groq:fast" && r.score === 1
      )
    ).toBe(false);
    expect(
      listBenchSkillScores({
        skillId: "trivial.faq",
        plane: "user",
        userId: "user-a",
      })
    ).toHaveLength(1);
    expect(
      skillScoreForRoster("groq:fast", "trivial.faq", {
        plane: "user",
        userId: "user-b",
      })
    ).toBeNull();
  });

  it("excludes scaffold and auto rows from Auto skill priors", () => {
    recordBenchSkillScore({
      rosterId: "groq:fast",
      provider: "groq",
      model: "llama-fast",
      skillId: "trivial.faq",
      score: 0.2,
      ok: true,
      experiment: "scaffold",
      mode: "pinned",
    });
    recordBenchSkillScore({
      rosterId: AUTO_BENCH_ROSTER_ID,
      provider: "godmode",
      model: "auto",
      skillId: "trivial.faq",
      score: 1,
      ok: true,
      experiment: "fresh",
      mode: "auto",
    });
    recordBenchSkillScore({
      rosterId: "groq:fast",
      provider: "groq",
      model: "llama-fast",
      skillId: "trivial.faq",
      score: 0.9,
      ok: true,
      experiment: "fresh",
      mode: "pinned",
    });
    expect(skillScoreForRoster("groq:fast", "trivial.faq")).toBe(0.9);
    expect(skillScoreForRoster(AUTO_BENCH_ROSTER_ID, "trivial.faq")).toBeNull();
    expect(
      listBenchSkillScores({
        skillId: "trivial.faq",
        experiment: "scaffold",
      })
    ).toHaveLength(1);
  });

  it("rankScore applies skill prior without erasing catalog", () => {
    const entry = {
      id: "groq:fast",
      provider: "groq",
      model: "m",
      band: "trivial",
      capabilities: [],
      costPer1kIn: 0,
      costPer1kOut: 0,
      capabilityScore: 0.5,
      tags: ["fast"],
    } as RosterEntry;
    const base = rankScore(entry, "trivial");
    const withSkill = rankScore(entry, "trivial", undefined, {
      "groq:fast": 1,
    });
    expect(withSkill).toBeGreaterThan(base);
    expect(withSkill - base).toBeCloseTo(3.5);
  });
});
