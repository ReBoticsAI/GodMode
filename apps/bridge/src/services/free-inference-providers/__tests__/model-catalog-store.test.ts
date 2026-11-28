import { beforeEach, describe, expect, it, vi } from "vitest";
import Database from "better-sqlite3";

const mem = new Database(":memory:");
mem.exec(`
  CREATE TABLE platform_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT
  );
`);

vi.mock("../../../core-db.js", () => ({
  getCloudDb: () => mem,
  getPlatformMeta: (_db: unknown, key: string) => {
    const row = mem
      .prepare("SELECT value FROM platform_meta WHERE key=?")
      .get(key) as { value: string } | undefined;
    return row?.value ?? null;
  },
  setPlatformMeta: (_db: unknown, key: string, value: string) => {
    mem
      .prepare(
        `INSERT INTO platform_meta (key, value, updated_at) VALUES (?, ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=datetime('now')`
      )
      .run(key, value);
  },
}));

const {
  listCatalogModelRows,
  persistProbesAfterLive,
} = await import("../model-catalog-store.js");
const { persistProviderProbeSnapshot } = await import(
  "../model-catalog-store.js"
);
const { enrichProbedModels } = await import("../models-dev-catalog.js");

describe("model-catalog-store", () => {
  beforeEach(() => {
    mem.exec(`
      DELETE FROM platform_meta;
      DROP TABLE IF EXISTS godmode_inference_model_rows;
      DROP TABLE IF EXISTS godmode_inference_provider_probe;
    `);
  });

  it("persists enriched rows and lists them with free filter", async () => {
    const probedAt = "2026-11-26T18:00:00.000Z";
    const rows = enrichProbedModels({
      providerId: "groq",
      providerLabel: "Groq",
      models: [
        {
          id: "openai/gpt-oss-20b",
          label: "GPT-OSS 20B",
          capabilities: ["chat", "tools"],
          free: true,
        },
        {
          id: "other",
          label: "Other",
          capabilities: ["chat"],
          free: null,
        },
      ],
      rateLimits: {
        limitRequests: 30,
        remainingRequests: 29,
        raw: { "x-ratelimit-limit-requests": "30" },
      },
      probedAt,
      catalog: null,
    });

    persistProviderProbeSnapshot(
      {
        providerId: "groq",
        label: "Groq",
        ok: true,
        baseUrl: "https://api.groq.com/openai/v1",
        modelsUrl: "https://api.groq.com/openai/v1/models",
        latencyMs: 100,
        models: [
          {
            id: "openai/gpt-oss-20b",
            label: "GPT-OSS 20B",
            capabilities: ["chat"],
            free: true,
          },
          {
            id: "other",
            label: "Other",
            capabilities: ["chat"],
            free: null,
          },
        ],
        rateLimits: {
          limitRequests: 30,
          remainingRequests: 29,
          raw: {},
        },
        probedAt,
      },
      rows
    );

    const all = listCatalogModelRows();
    expect(all.map((r) => r.modelId).sort()).toEqual([
      "openai/gpt-oss-20b",
      "other",
    ]);
    expect(listCatalogModelRows({ freeOnly: true })).toHaveLength(1);
    expect(listCatalogModelRows({ providerId: "groq", freeOnly: true })[0]?.modelId).toBe(
      "openai/gpt-oss-20b"
    );
  });

  it("persistProbesAfterLive skips failed probes for model rows", async () => {
    await persistProbesAfterLive([
      {
        providerId: "groq",
        label: "Groq",
        ok: false,
        error: "No Admin supply key connected",
        baseUrl: "",
        modelsUrl: "",
        latencyMs: 1,
        models: [],
        rateLimits: { raw: {} },
        probedAt: new Date().toISOString(),
      },
    ]);
    expect(listCatalogModelRows({ providerId: "groq" })).toEqual([]);
  });
});
