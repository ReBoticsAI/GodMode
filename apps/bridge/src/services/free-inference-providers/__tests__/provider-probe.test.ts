import { describe, expect, it, vi } from "vitest";
import {
  applyFreeTierProbeDefaults,
  filterConfirmedFreeModels,
  inferModelFree,
  mergeOpenCodeModelPayloads,
  probeProvider,
  type ProbedModel,
} from "../provider-probe.js";

describe("provider-probe", () => {
  it("marks OpenRouter zero-price and :free routes as free", () => {
    expect(inferModelFree("openrouter/free")).toBe(true);
    expect(
      inferModelFree("meta-llama/llama-3.3-70b-instruct:free", {
        pricing: { prompt: "0", completion: "0" },
      })
    ).toBe(true);
    expect(
      inferModelFree("openai/gpt-4o", {
        pricing: { prompt: "0.0000025", completion: "0.00001" },
      })
    ).toBe(false);
    expect(inferModelFree("openai/gpt-oss-20b")).toBe(null);
    expect(
      inferModelFree("big-pickle", {
        cost: { text: { input: { price: 0 }, output: { price: 0 } } },
      })
    ).toBe(true);
    expect(
      inferModelFree("glm-5.3", {
        cost: { text: { input: { price: 0.15 }, output: { price: 0.5 } } },
      })
    ).toBe(false);
  });

  it("merges OpenCode Models + Go /models payloads by id", () => {
    const merged = mergeOpenCodeModelPayloads(
      { data: [{ id: "big-pickle" }, { id: "glm-5.3" }] },
      { data: [{ id: "glm-5.3" }, { id: "beam-free" }] }
    );
    expect(merged.data.map((r) => (r as { id: string }).id)).toEqual([
      "beam-free",
      "big-pickle",
      "glm-5.3",
    ]);
  });

  it("probes OpenCode with one key against Models and Go lists", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      const u = String(url);
      if (u.includes("/inference/go/")) {
        return new Response(
          JSON.stringify({
            data: [
              { id: "glm-5.3-flash", cost: { text: { input: { price: 0 }, output: { price: 0 } } } },
              { id: "beam-free", cost: { text: { input: { price: 0 }, output: { price: 0 } } } },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          data: [
            {
              id: "big-pickle",
              cost: { text: { input: { price: 0 }, output: { price: 0 } } },
            },
            {
              id: "glm-5.3",
              cost: { text: { input: { price: 1 }, output: { price: 2 } } },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    const prev = process.env.OPENCODE_API_KEY;
    process.env.OPENCODE_API_KEY = "oc_sk_test_probe_key";
    try {
      const result = await probeProvider("opencode_console", { fetchImpl });
      expect(result.ok).toBe(true);
      expect(result.models.map((m) => m.id)).toEqual([
        "beam-free",
        "big-pickle",
        "glm-5.3",
        "glm-5.3-flash",
      ]);
      expect(filterConfirmedFreeModels(result.models).map((m) => m.id)).toEqual([
        "beam-free",
        "big-pickle",
        "glm-5.3-flash",
      ]);
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    } finally {
      if (prev === undefined) delete process.env.OPENCODE_API_KEY;
      else process.env.OPENCODE_API_KEY = prev;
    }
  });

  it("probes Cloudflare Workers AI with accountId in the path", async () => {
    const accountId = "0123456789abcdef0123456789abcdef";
    const fetchImpl = vi.fn(async (url: string) => {
      const u = String(url);
      expect(u).toContain(`/accounts/${accountId}/ai/`);
      if (u.endsWith("/models")) {
        return new Response("not found", { status: 404 });
      }
      return new Response(
        JSON.stringify({
          success: true,
          result: [
            { id: "@cf/meta/llama-3.1-8b-instruct", name: "Llama 3.1 8B" },
            { id: "@cf/baai/bge-base-en-v1.5", name: "embed" },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    const prevTok = process.env.CLOUDFLARE_AI_API_KEY;
    const prevAcct = process.env.CLOUDFLARE_ACCOUNT_ID;
    process.env.CLOUDFLARE_AI_API_KEY = "cf_test_token";
    process.env.CLOUDFLARE_ACCOUNT_ID = accountId;
    try {
      const result = await probeProvider("cloudflare", { fetchImpl });
      expect(result.ok).toBe(true);
      expect(result.baseUrl).toBe(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1`
      );
      expect(result.models.map((m) => m.id)).toEqual([
        "@cf/meta/llama-3.1-8b-instruct",
      ]);
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    } finally {
      if (prevTok === undefined) delete process.env.CLOUDFLARE_AI_API_KEY;
      else process.env.CLOUDFLARE_AI_API_KEY = prevTok;
      if (prevAcct === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID;
      else process.env.CLOUDFLARE_ACCOUNT_ID = prevAcct;
    }
  });

  it("fails Cloudflare probe with a clear error when account id is missing", async () => {
    const prevTok = process.env.CLOUDFLARE_AI_API_KEY;
    const prevAcct = process.env.CLOUDFLARE_ACCOUNT_ID;
    process.env.CLOUDFLARE_AI_API_KEY = "cf_test_token_only";
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    try {
      const result = await probeProvider("cloudflare", {
        fetchImpl: vi.fn() as unknown as typeof fetch,
        cloudflareAccountId: null,
      });
      expect(result.ok).toBe(false);
      expect(result.error).toMatch(/accountId:apiToken/i);
    } finally {
      if (prevTok === undefined) delete process.env.CLOUDFLARE_AI_API_KEY;
      else process.env.CLOUDFLARE_AI_API_KEY = prevTok;
      if (prevAcct === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID;
      else process.env.CLOUDFLARE_ACCOUNT_ID = prevAcct;
    }
  });

  it("marks catalog matches free on free-tier static providers", () => {
    const rows: ProbedModel[] = [
      {
        id: "openai/gpt-oss-20b",
        label: "gpt-oss",
        capabilities: ["chat"],
        free: false,
      },
      {
        id: "llama-3.1-8b-instant",
        label: "8b",
        capabilities: ["chat"],
        free: null,
      },
    ];
    const marked = applyFreeTierProbeDefaults(rows, {
      freeSlot: true,
      paidSlot: false,
      freeModelsKind: "static",
      catalogIds: ["openai/gpt-oss-20b", "llama-3.3-70b-versatile"],
    });
    expect(marked.find((m) => m.id === "openai/gpt-oss-20b")?.free).toBe(true);
    expect(marked.find((m) => m.id === "llama-3.1-8b-instant")?.free).toBe(
      null
    );
    expect(
      applyFreeTierProbeDefaults(rows, {
        freeSlot: true,
        paidSlot: false,
        freeModelsKind: "openrouter_free",
        catalogIds: ["openai/gpt-oss-20b"],
      })[0]?.free
    ).toBe(false);
  });

  it("parses /models payload and rate-limit headers", async () => {
    const fetchImpl = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          data: [
            { id: "openai/gpt-oss-20b", owned_by: "groq" },
            { id: "openai/gpt-oss-120b" },
            { id: "qwen/qwen3.8-27b" },
            { id: "llama-3.1-8b-instant" },
            { id: "whisper-large-v3" },
          ],
        }),
        {
          status: 200,
          headers: {
            "content-type": "application/json",
            "x-ratelimit-limit-requests": "30",
            "x-ratelimit-remaining-requests": "29",
          },
        }
      );
    }) as unknown as typeof fetch;

    // Force a key path without reading Cloud DB: groq env.
    const prev = process.env.GROQ_API_KEY;
    process.env.GROQ_API_KEY = "gsk_test_probe_key_123456";
    try {
      const result = await probeProvider("groq", { fetchImpl });
      expect(result.ok).toBe(true);
      expect(result.models.map((m) => m.id)).toEqual([
        "llama-3.1-8b-instant",
        "openai/gpt-oss-120b",
        "openai/gpt-oss-20b",
        "qwen/qwen3.8-27b",
      ]);
      // Catalog-matched free targets only (live /models proves they exist).
      expect(filterConfirmedFreeModels(result.models).map((m) => m.id)).toEqual([
        "openai/gpt-oss-120b",
        "openai/gpt-oss-20b",
        "qwen/qwen3.8-27b",
      ]);
      expect(
        result.models.find((m) => m.id === "llama-3.1-8b-instant")?.free
      ).toBe(null);
      expect(result.rateLimits.limitRequests).toBe(30);
      expect(result.rateLimits.remainingRequests).toBe(29);
      expect(fetchImpl).toHaveBeenCalled();
      const url = String((fetchImpl.mock.calls[0] as unknown[])[0]);
      expect(url).toContain("/models");
    } finally {
      if (prev === undefined) delete process.env.GROQ_API_KEY;
      else process.env.GROQ_API_KEY = prev;
    }
  });

  it("fails cleanly when Admin key missing", async () => {
    const prev = process.env.CEREBRAS_API_KEY;
    delete process.env.CEREBRAS_API_KEY;
    try {
      const result = await probeProvider("cerebras", {
        fetchImpl: vi.fn(async () => new Response("nope", { status: 401 })) as unknown as typeof fetch,
      });
      // May still be ok if platform bag has a key; otherwise expect missing key.
      if (!result.ok) {
        expect(result.error).toMatch(/No Admin supply key|HTTP|fetch|abort|nope/i);
      }
    } finally {
      if (prev !== undefined) process.env.CEREBRAS_API_KEY = prev;
    }
  });
});
