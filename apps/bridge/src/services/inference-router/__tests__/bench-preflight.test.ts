import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  meta: new Map<string, string>(),
}));

vi.mock("../../../core-db.js", () => ({
  getCloudDb: () => ({}),
  getPlatformMeta: (_db: unknown, key: string) => state.meta.get(key) ?? null,
}));

vi.mock("../../holdings/crypto-box.js", () => ({
  decryptSecret: (enc: string) => enc,
}));

import {
  parseCohereQuota,
  parseOpenRouterQuota,
  parseRoutewayQuota,
  probeBenchQuota,
  recommendBenchThirdSeat,
  type BenchQuotaCandidate,
  type BenchQuotaProvider,
} from "../bench-preflight.js";

beforeEach(() => {
  state.meta.clear();
  state.meta.set(
    "godmode_inference.openrouter_api_key_enc",
    "openrouter-test-key"
  );
  state.meta.set(
    "godmode_inference.free_provider_keys_enc",
    JSON.stringify({
      cohere: "cohere-test-key",
      nvidia_nim: "nim-test-key",
      routeway: "routeway-test-key",
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function candidate(
  provider: BenchQuotaProvider,
  remaining: number | null,
  modelId: string | null = `${provider}-model`
): BenchQuotaCandidate {
  return {
    provider,
    ok: remaining != null && remaining > 0 && modelId != null,
    remaining,
    limit: 100,
    modelId,
    latencyMs: 10,
    detail: "",
  };
}

describe("bench live quota preflight", () => {
  it("parses OpenRouter free daily headroom", () => {
    expect(
      parseOpenRouterQuota({
        data: { free_model_daily_requests: { remaining: 37, limit: 50 } },
      })
    ).toEqual({ remaining: 37, limit: 50 });
    expect(parseOpenRouterQuota({})).toEqual({ remaining: null, limit: null });
  });

  it("parses Cohere trial headers without exposing keys", () => {
    const quota = parseCohereQuota(
      new Headers({
        "x-trial-endpoint-call-remaining": "19",
        "x-trial-endpoint-call-limit": "100",
        "x-endpoint-monthly-call-limit": "1000",
        authorization: "Bearer secret-should-not-appear",
      })
    );
    expect(quota).toEqual({
      remaining: 19,
      limit: 100,
      monthlyLimit: 1000,
    });
    expect(JSON.stringify(quota)).not.toContain("secret");
  });

  it("parses Routeway daily headroom without exposing keys", () => {
    const quota = parseRoutewayQuota(
      new Headers({
        "x-ratelimit-limit-day": "200",
        "x-ratelimit-remaining-day": "198",
        "x-ratelimit-limit-minute": "5",
        "x-ratelimit-remaining-minute": "3",
        authorization: "Bearer secret-should-not-appear",
      })
    );
    expect(quota).toEqual({
      remaining: 198,
      limit: 200,
      minuteRemaining: 3,
    });
    expect(JSON.stringify(quota)).not.toContain("secret");
  });

  it("prefers OpenRouter only with strictly more daily headroom", () => {
    expect(
      recommendBenchThirdSeat([
        candidate("cohere", 19, "north-mini-code-1.0"),
        candidate("openrouter", 50, "nvidia/nemotron-3-ultra-550b-a55b:free"),
        candidate("routeway", null, null),
      ])?.provider
    ).toBe("openrouter");
    expect(
      recommendBenchThirdSeat([
        candidate("cohere", 99, "north-mini-code-1.0"),
        candidate("openrouter", 50, "nvidia/nemotron-3-ultra-550b-a55b:free"),
        candidate("routeway", null, null),
      ])?.provider
    ).toBe("cohere");
    expect(
      recommendBenchThirdSeat([
        candidate("cohere", 99, "north-mini-code-1.0"),
        candidate("cohere", 99, "north-mini-code-1.0"),
        candidate("openrouter", null, null),
        candidate("routeway", null, null),
      ])?.provider
    ).toBe("cohere");
  });

  it("prefers the live provider with the largest daily headroom", () => {
    expect(
      recommendBenchThirdSeat([
        candidate("cohere", 11, "north-mini-code-1.0"),
        candidate("openrouter", 2, "nvidia/nemotron-3-ultra-550b-a55b:free"),
        candidate("routeway", 198, "minimax-m3.1-flash:free"),
      ])?.provider
    ).toBe("routeway");
  });

  it("recommends tool-verified NIM when counted seats cannot sustain ten trials", () => {
    const nim: BenchQuotaCandidate = {
      ...candidate("nvidia_nim", null, "stepfun-ai/step-5-preview"),
      ok: true,
      detail: "quota=not-exposed, toolCompletion=200, toolCalls=1",
    };
    expect(
      recommendBenchThirdSeat([
        candidate("cohere", 11, "north-mini-code-1.0"),
        candidate("openrouter", 1, "nvidia/nemotron-3-ultra-550b-a55b:free"),
        candidate("routeway", null, null),
        nim,
      ])?.provider
    ).toBe("nvidia_nim");
  });

  it("uses completion quota headers and verifies all model connections", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const target = String(url);
      if (target.includes("openrouter.ai/api/v1/key")) {
        return Response.json({
          data: { free_model_daily_requests: { remaining: 50, limit: 50 } },
        });
      }
      if (target.includes("openrouter.ai/api/v1/models")) {
        return Response.json({
          data: [{ id: "nvidia/nemotron-3-ultra-550b-a55b:free" }],
        });
      }
      if (target.includes("openrouter.ai/api/v1/chat/completions")) {
        return Response.json({ choices: [] });
      }
      if (target.includes("cohere.ai/compatibility/v1/models")) {
        // Stale header: the real remaining count comes from completion below.
        return Response.json(
          { data: [{ id: "north-mini-code-1.0" }] },
          { headers: { "x-trial-endpoint-call-remaining": "99" } }
        );
      }
      if (target.includes("cohere.ai/compatibility/v1/chat/completions")) {
        return Response.json(
          { choices: [] },
          {
            headers: {
              "x-trial-endpoint-call-remaining": "19",
              "x-trial-endpoint-call-limit": "100",
              "x-endpoint-monthly-call-limit": "1000",
            },
          }
        );
      }
      if (target.includes("integrate.api.nvidia.com/v1/models")) {
        return Response.json({
          data: [{ id: "stepfun-ai/step-5-preview" }],
        });
      }
      if (target.includes("integrate.api.nvidia.com/v1/chat/completions")) {
        return Response.json({
          choices: [{ message: { tool_calls: [{ id: "call-1" }] } }],
        });
      }
      if (target.includes("api.routeway.ai/v1/models")) {
        return Response.json({
          data: [{ id: "minimax-m3.1-flash:free" }],
        });
      }
      if (target.includes("api.routeway.ai/v1/chat/completions")) {
        return Response.json(
          { choices: [] },
          {
            headers: {
              "x-ratelimit-limit-day": "200",
              "x-ratelimit-remaining-day": "198",
              "x-ratelimit-remaining-minute": "3",
            },
          }
        );
      }
      throw new Error(`unexpected URL ${target}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const cohere = await probeBenchQuota("cohere");
    const nim = await probeBenchQuota("nvidia_nim");
    const openrouter = await probeBenchQuota("openrouter");
    const routeway = await probeBenchQuota("routeway");
    expect(cohere).toMatchObject({
      ok: true,
      remaining: 19,
      limit: 100,
      modelId: "north-mini-code-1.0",
    });
    expect(nim).toMatchObject({
      ok: true,
      remaining: null,
      modelId: "stepfun-ai/step-5-preview",
    });
    expect(openrouter).toMatchObject({
      ok: true,
      remaining: 50,
      limit: 50,
      modelId: "nvidia/nemotron-3-ultra-550b-a55b:free",
    });
    expect(routeway).toMatchObject({
      ok: true,
      remaining: 198,
      limit: 200,
      modelId: "minimax-m3.1-flash:free",
    });
    expect(
      recommendBenchThirdSeat([cohere, nim, openrouter, routeway])?.provider
    ).toBe("nvidia_nim");
    const authHeaders = fetchMock.mock.calls
      .map((call) => (call[1] as { headers?: Record<string, string> })?.headers)
      .filter(Boolean);
    expect(authHeaders.length).toBeGreaterThan(0);
    expect(
      authHeaders.every((h) => h?.Authorization?.startsWith("Bearer "))
    ).toBe(true);
    expect(
      JSON.stringify({ cohere, nim, openrouter, routeway })
    ).not.toContain("test-key");
  });

  it("reports missing supply keys safely", async () => {
    state.meta.delete("godmode_inference.free_provider_keys_enc");
    expect(await probeBenchQuota("cohere")).toMatchObject({
      ok: false,
      detail: "no supply key",
    });
    expect(await probeBenchQuota("nvidia_nim")).toMatchObject({
      ok: false,
      detail: "no supply key",
    });
    expect(await probeBenchQuota("routeway")).toMatchObject({
      ok: false,
      detail: "no supply key",
    });
  });
});
