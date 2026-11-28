import { beforeEach, describe, expect, it } from "vitest";
import {
  matchesExpected,
  mockRouterFixtureEmbed,
  ROUTER_FIXTURE_ROSTER,
  ROUTER_FIXTURES,
} from "../benches/router-fixtures.js";
import {
  resetSystemOneCachesForTests,
  scoreSystemOneDecisions,
} from "../system-one.js";

describe("Systems‑1 router fixtures", () => {
  beforeEach(() => {
    resetSystemOneCachesForTests();
  });

  for (const fx of ROUTER_FIXTURES) {
    it(`${fx.id}: band/toolSet (+ rosterFit)`, async () => {
      const out = await scoreSystemOneDecisions({
        userText: fx.userText,
        heuristicBand: fx.heuristicBand,
        roster: ROUTER_FIXTURE_ROSTER,
        hasTools: fx.hasTools,
        embedFn: mockRouterFixtureEmbed,
      });
      expect(matchesExpected(out.band, fx.expectBand)).toBe(true);
      expect(matchesExpected(out.toolSet, fx.expectToolSet)).toBe(true);
      if (fx.expectRosterFitId) {
        expect(out.rosterFitTop[0]?.id).toBe(fx.expectRosterFitId);
      }
      if (fx.hasTools) {
        expect(out.toolSet).not.toBe("none");
      }
    });
  }
});
