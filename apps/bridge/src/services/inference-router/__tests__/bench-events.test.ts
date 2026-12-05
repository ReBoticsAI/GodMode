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
  appendBenchEvent,
  listBenchEvents,
  resetBenchEventsForTests,
} from "../bench-events.js";
import {
  isModelQuarantined,
  resetModelQuarantineForTests,
} from "../bench-model-quarantine.js";

describe("bench-events", () => {
  beforeEach(() => {
    meta.clear();
    resetBenchEventsForTests();
    resetModelQuarantineForTests();
  });

  it("logs provider errors and quality fails", () => {
    appendBenchEvent({
      rosterId: "a",
      provider: "google_ai",
      model: "m",
      suiteId: "bench-router-trivial",
      score: 0,
      ok: false,
      measuredAt: "2026-01-01T00:00:00.000Z",
      error: "HTTP 503: high demand",
    });
    appendBenchEvent({
      rosterId: "b",
      provider: "groq",
      model: "n",
      suiteId: "bench-router-trivial",
      score: 0,
      ok: false,
      measuredAt: "2026-01-01T00:01:00.000Z",
      gates: { hasFour: false, short: true },
    });
    const events = listBenchEvents({ limit: 10 });
    expect(events).toHaveLength(2);
    expect(events[0]!.kind).toBe("quality_fail");
    expect(events[1]!.kind).toBe("provider_error");
    expect(events[1]!.cause).toContain("503");
    // Transient 503 must not tombstone the model.
    expect(isModelQuarantined("google_ai", "m")).toBe(false);
  });

  it("quarantines durable provider errors and clears on ok", () => {
    appendBenchEvent({
      rosterId: "g",
      provider: "google_ai",
      model: "gemini-2.5-pro",
      suiteId: "dogfood-browser-light",
      score: 0,
      ok: false,
      measuredAt: "2026-01-01T00:03:00.000Z",
      error: "models/gemini-2.5-pro is not available to new users",
    });
    expect(isModelQuarantined("google_ai", "gemini-2.5-pro")).toBe(true);

    appendBenchEvent({
      rosterId: "g",
      provider: "google_ai",
      model: "gemini-2.5-pro",
      suiteId: "dogfood-browser-light",
      score: 1,
      ok: true,
      measuredAt: "2026-01-01T00:04:00.000Z",
    });
    expect(isModelQuarantined("google_ai", "gemini-2.5-pro")).toBe(false);
  });

  it("classifies dogfood tool gates separately", () => {
    appendBenchEvent({
      rosterId: "c",
      provider: "groq",
      model: "m",
      suiteId: "dogfood-browser-light",
      score: 0,
      ok: false,
      measuredAt: "2026-01-01T00:02:00.000Z",
      gates: { hasNav: false, hasSnap: true, chatId: "chat-x" },
    });
    const [event] = listBenchEvents({ limit: 1 });
    expect(event?.kind).toBe("tool_gate_fail");
    expect(event?.gates?.chatId).toBe("chat-x");
  });
});
