import { describe, expect, it } from "vitest";
import {
  PASSENGER_MODE_LABEL,
  passengerBannerText,
} from "../passenger-mode";

describe("passenger-mode", () => {
  it("labels the mode Passenger, never takeover", () => {
    expect(PASSENGER_MODE_LABEL).toBe("Passenger");
    expect(PASSENGER_MODE_LABEL.toLowerCase()).not.toContain("takeover");
    expect(PASSENGER_MODE_LABEL.toLowerCase()).not.toContain("take-over");
  });

  it("builds a watch-oriented banner", () => {
    const text = passengerBannerText("Intelligence");
    expect(text).toContain("Passenger");
    expect(text).toContain("Intelligence");
    expect(text.toLowerCase()).not.toMatch(/take\s*-?\s*over/);
  });
});
