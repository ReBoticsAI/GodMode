import { describe, expect, it } from "vitest";
import {
  appendModelsDevFreeOnlyRows,
  enrichProbedModels,
  findModelsDevModel,
  freeFromModelsDevCost,
  modelsDevIdForProvider,
  resolveCatalogFree,
  MODELS_DEV_PROVIDER_MAP,
  type ModelsDevCatalog,
} from "../models-dev-catalog.js";

const sampleCatalog: ModelsDevCatalog = {
  groq: {
    name: "Groq",
    doc: "https://console.groq.com/docs/models",
    models: {
      "openai/gpt-oss-20b": {
        name: "GPT-OSS 20B",
        tool_call: true,
        reasoning: false,
        limit: { context: 131072, output: 65536 },
        cost: { input: 0.1, output: 0.5 },
        release_date: "2025-01-01",
      },
      "llama-3.1-8b-instant": {
        name: "Llama 3.1 8B",
        tool_call: false,
        limit: { context: 8192, output: 8192 },
        cost: { input: 0.05, output: 0.08 },
      },
    },
  },
  openrouter: {
    name: "OpenRouter",
    doc: "https://openrouter.ai/docs/models",
    models: {
      "meta-llama/llama-3.3-70b-instruct:free": {
        name: "Llama 3.3 70B Free",
        tool_call: true,
        limit: { context: 128000, output: 8192 },
        cost: { input: 0, output: 0 },
      },
    },
  },
  zai: {
    name: "Z.AI",
    doc: "https://docs.z.ai/guides/overview/pricing",
    models: {
      "glm-4.7-flash": {
        name: "GLM 4.7 Flash",
        tool_call: true,
        limit: { context: 128000, output: 8192 },
        cost: { input: 0, output: 0 },
      },
      "glm-5.3-flash": {
        name: "GLM 5.3 Flash",
        tool_call: true,
        limit: { context: 128000, output: 8192 },
        cost: { input: 0.15, output: 0.5 },
      },
    },
  },
};

describe("models-dev-catalog", () => {
  it("maps free-provider ids to models.dev keys", () => {
    expect(modelsDevIdForProvider("groq")).toBe("groq");
    expect(modelsDevIdForProvider("google_ai")).toBe("google");
    expect(modelsDevIdForProvider("together")).toBe("togetherai");
    expect(MODELS_DEV_PROVIDER_MAP.dashscope).toBe("alibaba-token-plan");
    expect(modelsDevIdForProvider("local")).toBe(null);
  });

  it("finds models by exact id and bare suffix", () => {
    const exact = findModelsDevModel(
      sampleCatalog,
      "groq",
      "openai/gpt-oss-20b"
    );
    expect(exact?.key).toBe("openai/gpt-oss-20b");
    expect(exact?.model.limit?.context).toBe(131072);

    const bare = findModelsDevModel(sampleCatalog, "groq", "gpt-oss-20b");
    expect(bare?.key).toBe("openai/gpt-oss-20b");
  });

  it("derives free from models.dev $0 cost when Probe leaves free unknown", () => {
    expect(freeFromModelsDevCost({ input: 0, output: 0 })).toBe(true);
    expect(freeFromModelsDevCost({ input: 0.15, output: 0.5 })).toBe(false);
    expect(resolveCatalogFree(true, { input: 0.15, output: 0.5 })).toBe(true);
    expect(resolveCatalogFree(null, { input: 0, output: 0 })).toBe(true);
  });

  it("enriches probe rows; probe context wins; models.dev fills free when unknown", () => {
    const rows = enrichProbedModels({
      providerId: "groq",
      providerLabel: "Groq",
      models: [
        {
          id: "openai/gpt-oss-20b",
          label: "oss-20b",
          contextLength: 99999,
          capabilities: ["chat"],
          free: true,
        },
        {
          id: "unknown-model",
          label: "unknown",
          capabilities: ["chat"],
          free: null,
        },
      ],
      rateLimits: {
        limitRequests: 30,
        remainingRequests: 28,
        limitTokens: 100000,
        remainingTokens: 90000,
        raw: {},
      },
      probedAt: "2026-11-26T18:00:00.000Z",
      catalog: sampleCatalog,
    });

    expect(rows).toHaveLength(2);
    const oss = rows.find((r) => r.modelId === "openai/gpt-oss-20b")!;
    expect(oss.context).toBe(99999);
    expect(oss.maxOutput).toBe(65536);
    expect(oss.costInputPerMillion).toBe(0.1);
    expect(oss.toolCall).toBe(true);
    expect(oss.free).toBe(true);
    expect(oss.source).toBe("both");
    expect(oss.rpmLimit).toBe(30);
    expect(oss.tpmRemaining).toBe(90000);
    expect(oss.docUrl).toContain("groq.com");

    const unknown = rows.find((r) => r.modelId === "unknown-model")!;
    expect(unknown.source).toBe("probe");
    expect(unknown.costInputPerMillion).toBe(null);
    expect(unknown.free).toBe(null);
  });

  it("marks Z.AI Flash free from models.dev $0 prices without a seed list", () => {
    const rows = enrichProbedModels({
      providerId: "zai",
      providerLabel: "Z.AI API key",
      models: [
        {
          id: "glm-4.7-flash",
          label: "glm-4.7-flash",
          capabilities: ["chat"],
          free: null,
        },
        {
          id: "glm-5.3-flash",
          label: "glm-5.3-flash",
          capabilities: ["chat"],
          free: null,
        },
      ],
      rateLimits: { raw: {} },
      probedAt: "2026-11-26T18:00:00.000Z",
      catalog: sampleCatalog,
    });
    expect(rows.find((r) => r.modelId === "glm-4.7-flash")?.free).toBe(true);
    expect(rows.find((r) => r.modelId === "glm-5.3-flash")?.free).toBe(false);
    expect(rows.find((r) => r.modelId === "glm-4.7-flash")?.costInputPerMillion).toBe(
      0
    );
  });

  it("unions models.dev $0 models omitted from Probe /models (Z.AI)", () => {
    const probed = enrichProbedModels({
      providerId: "zai",
      providerLabel: "Z.AI API key",
      models: [
        {
          id: "glm-5.3-flash",
          label: "glm-5.3-flash",
          capabilities: ["chat"],
          free: null,
        },
      ],
      rateLimits: { raw: {} },
      probedAt: "2026-11-26T18:00:00.000Z",
      catalog: sampleCatalog,
    });
    const rows = appendModelsDevFreeOnlyRows({
      providerId: "zai",
      providerLabel: "Z.AI API key",
      existing: probed,
      catalog: sampleCatalog,
      rateLimits: { raw: {} },
      probedAt: "2026-11-26T18:00:00.000Z",
    });
    expect(rows.map((r) => r.modelId).sort()).toEqual([
      "glm-4.7-flash",
      "glm-5.3-flash",
    ]);
    expect(rows.find((r) => r.modelId === "glm-4.7-flash")?.free).toBe(true);
    expect(rows.find((r) => r.modelId === "glm-4.7-flash")?.source).toBe(
      "models_dev"
    );
    expect(rows.find((r) => r.modelId === "glm-5.3-flash")?.free).toBe(false);
  });
});
