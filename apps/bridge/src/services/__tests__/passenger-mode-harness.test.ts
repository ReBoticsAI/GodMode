import { describe, expect, it } from "vitest";
import { getPassengerModeHarnessBlock } from "../harness-prompt.js";

describe("getPassengerModeHarnessBlock", () => {
  it("names Passenger and forbids takeover wording", () => {
    const block = getPassengerModeHarnessBlock();
    expect(block).toContain("<passenger_mode>");
    expect(block).toMatch(/Passenger is on/i);
    expect(block.toLowerCase()).not.toMatch(/\btake[\s-]?over\b/);
    expect(block).toMatch(/Drive/i);
  });
});
