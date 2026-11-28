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

import {
  applyBenchScoresToRoster,
  benchScoreForRoster,
  blendCapabilityScore,
  listBenchScores,
  recordBenchScore,
  resetBenchScoresForTests,
} from "../bench-scores.js";
import type { RosterEntry } from "../types.js";

describe("bench-scores", () => {
  beforeEach(() => {
    meta.clear();
    resetBenchScoresForTests();
  });

  it("blends catalog 0.4 + bench 0.6", () => {
    expect(blendCapabilityScore(0.5, 1)).toBeCloseTo(0.5 * 0.4 + 1 * 0.6);
    expect(blendCapabilityScore(0.5, null)).toBe(0.5);
  });

  it("records and averages fresh suite scores", () => {
    recordBenchScore({
      rosterId: "r1",
      provider: "groq",
      model: "m",
      suiteId: "bench-router-trivial",
      score: 1,
      ok: true,
    });
    recordBenchScore({
      rosterId: "r1",
      provider: "groq",
      model: "m",
      suiteId: "bench-router-browser-light",
      score: 0.5,
      ok: false,
    });
    expect(benchScoreForRoster("r1")).toBeCloseTo(0.75);
    expect(listBenchScores({ rosterId: "r1" })).toHaveLength(2);
  });

  it("excludes transport errors from Auto blend but keeps them listed", () => {
    recordBenchScore({
      rosterId: "r2",
      provider: "google_ai",
      model: "gemma",
      suiteId: "bench-router-trivial",
      score: 0,
      ok: false,
      error: "HTTP 503: high demand",
    });
    expect(listBenchScores({ rosterId: "r2" })).toHaveLength(1);
    expect(benchScoreForRoster("r2")).toBeNull();
  });

  it("applyBenchScoresToRoster only touches rows with benches", () => {
    recordBenchScore({
      rosterId: "a",
      provider: "groq",
      model: "m",
      suiteId: "bench-router-trivial",
      score: 1,
      ok: true,
    });
    const roster: RosterEntry[] = [
      {
        id: "a",
        provider: "groq",
        model: "m",
        band: "trivial",
        costPer1kIn: 0,
        costPer1kOut: 0,
        caps: {},
        capabilities: [],
        capabilityScore: 0.5,
      },
      {
        id: "b",
        provider: "local",
        model: "n",
        band: "chat",
        costPer1kIn: 0,
        costPer1kOut: 0,
        caps: {},
        capabilities: [],
        capabilityScore: 0.8,
      },
    ];
    const out = applyBenchScoresToRoster(roster);
    expect(out[0]!.capabilityScore).toBeCloseTo(0.5 * 0.4 + 1 * 0.6);
    expect(out[1]!.capabilityScore).toBe(0.8);
  });
});
