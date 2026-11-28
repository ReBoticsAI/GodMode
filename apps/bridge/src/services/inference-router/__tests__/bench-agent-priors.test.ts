import { beforeEach, describe, expect, it, vi } from "vitest";

const meta = new Map<string, string>();

vi.mock("../../../core-db.js", () => ({
  getCloudDb: () => ({
    prepare: (sql: string) => ({
      run: (...args: unknown[]) => {
        if (sql.includes("DELETE FROM platform_meta WHERE key=?")) {
          meta.delete(String(args[0]));
        }
        if (sql.includes("DELETE FROM platform_meta WHERE key LIKE ?")) {
          const like = String(args[0]).replace(/%/g, "");
          for (const k of [...meta.keys()]) {
            if (k.startsWith(like)) meta.delete(k);
          }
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
      model: "fast",
      band: "trivial",
      capabilityScore: 0.5,
      costPer1kIn: 0,
      costPer1kOut: 0,
    },
  ],
  listAvailableRosterEntries: () => [
    {
      id: "groq:fast",
      provider: "groq",
      model: "fast",
      band: "trivial",
      capabilityScore: 0.5,
      costPer1kIn: 0,
      costPer1kOut: 0,
    },
  ],
}));

describe("per-agent bench priors", () => {
  beforeEach(() => {
    meta.clear();
  });

  it("specialized agent scores do not write Intelligence keys", async () => {
    const {
      recordBenchSkillScore,
      skillScoreForRoster,
      resetBenchSkillsForTests,
    } = await import("../bench-skills.js");

    resetBenchSkillsForTests();
    recordBenchSkillScore(
      {
        rosterId: "groq:fast",
        provider: "groq",
        model: "fast",
        skillId: "social.post",
        score: 0.91,
        ok: true,
      },
      { plane: "platform", agentId: "social-media" }
    );

    expect(
      skillScoreForRoster("groq:fast", "social.post", {
        plane: "platform",
        agentId: "social-media",
      })
    ).toBe(0.91);
    expect(
      skillScoreForRoster("groq:fast", "social.post", {
        plane: "platform",
        agentId: "intelligence",
      })
    ).toBeNull();
    expect(meta.has("godmode_inference.bench_skills_v1_json")).toBe(false);
    expect(
      meta.has("godmode_inference.agent_bench_skills_v1_json:social-media")
    ).toBe(true);
  });
});
