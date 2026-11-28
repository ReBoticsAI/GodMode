import { beforeEach, describe, expect, it, vi } from "vitest";

const meta = new Map<string, string>();

vi.mock("../../../core-db.js", () => ({
  getCloudDb: () => ({
    prepare: (sql: string) => ({
      run: (...args: unknown[]) => {
        if (String(sql).includes("DELETE FROM platform_meta")) {
          const key = String(args[0] ?? "");
          if (key.includes("%")) {
            const prefix = key.replace(/%$/, "");
            for (const k of [...meta.keys()]) {
              if (k.startsWith(prefix)) meta.delete(k);
            }
          } else {
            meta.delete(key);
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

import {
  classifyProviderError,
  clearModelQuarantine,
  hydrateModelQuarantineFromProviderErrors,
  isModelQuarantined,
  listModelQuarantine,
  noteDurableProviderError,
  resetModelQuarantineForTests,
} from "../bench-model-quarantine.js";

describe("bench-model-quarantine", () => {
  beforeEach(() => {
    meta.clear();
    resetModelQuarantineForTests();
  });

  it("classifies durable vs transient provider errors", () => {
    expect(
      classifyProviderError(
        "models/gemini-2.5-pro is not available to new users"
      )
    ).toBe("durable");
    expect(classifyProviderError("HTTP 410 Gone: EOL")).toBe("durable");
    expect(classifyProviderError("HTTP 404 model_not_found")).toBe("durable");
    expect(classifyProviderError("HTTP 404")).toBe("durable");
    expect(classifyProviderError("HTTP 503: high demand")).toBe("transient");
    expect(classifyProviderError("Invalid credential")).toBe("transient");
    expect(classifyProviderError("HTTP 429 rate limit")).toBe("transient");
    expect(
      classifyProviderError(
        'HTTP 429: {"type":"error","error":{"type":"FreeUsageLimitError","message":"Free usage limit reached. Free models work in OpenCode"}}'
      )
    ).toBe("durable");
    expect(
      classifyProviderError(
        "HTTP 410: Model crouton-alpha-free has been deprecated."
      )
    ).toBe("durable");
    expect(classifyProviderError("something odd")).toBe("unknown");
  });

  it("quarantines durable errors and skips transient", () => {
    expect(
      noteDurableProviderError({
        provider: "google_ai",
        model: "gemini-2.5-pro",
        error: "not available to new users",
      })
    ).not.toBeNull();
    expect(isModelQuarantined("google_ai", "gemini-2.5-pro")).toBe(true);

    expect(
      noteDurableProviderError({
        provider: "groq",
        model: "llama",
        error: "HTTP 503 high demand",
      })
    ).toBeNull();
    expect(isModelQuarantined("groq", "llama")).toBe(false);
  });

  it("clears quarantine after ok", () => {
    noteDurableProviderError({
      provider: "nvidia_nim",
      model: "old-model",
      error: "HTTP 410 Gone",
    });
    expect(clearModelQuarantine("nvidia_nim", "old-model")).toBe(true);
    expect(isModelQuarantined("nvidia_nim", "old-model")).toBe(false);
  });

  it("hydrates from provider_error log rows without duplicating hits", () => {
    const added = hydrateModelQuarantineFromProviderErrors([
      {
        provider: "google_ai",
        model: "gemma",
        error: "unavailable to new users",
        at: "2026-01-01T00:00:00.000Z",
      },
      {
        provider: "google_ai",
        model: "gemma",
        error: "unavailable to new users",
        at: "2026-01-01T00:01:00.000Z",
      },
      {
        provider: "groq",
        model: "x",
        error: "HTTP 503",
        at: "2026-01-01T00:02:00.000Z",
      },
    ]);
    expect(added).toBe(1);
    expect(listModelQuarantine()).toHaveLength(1);
    expect(listModelQuarantine()[0]?.hits).toBe(1);
  });
});
