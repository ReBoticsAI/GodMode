import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Database from "better-sqlite3";

vi.mock("../../../core-db.js", () => {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE platform_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  return {
    getCloudDb: () => db,
    getPlatformMeta: (_db: unknown, key: string) => {
      const row = db
        .prepare(`SELECT value FROM platform_meta WHERE key=?`)
        .get(key) as { value: string } | undefined;
      return row?.value ?? null;
    },
    setPlatformMeta: (_db: unknown, key: string, value: string) => {
      db.prepare(
        `INSERT INTO platform_meta (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value=excluded.value`
      ).run(key, value);
    },
  };
});

vi.mock("../../godmode-inference-supply.js", () => ({
  resolveGodModeInferenceSupplyKey: (provider: string) =>
    provider === "groq" || provider === "local" ? "test-key" : null,
  supplyBaseUrlForProvider: () => "https://example.test/v1",
}));

vi.mock("../../user-inference-supply.js", () => ({
  resolveUserVaultSupplyKey: (provider: string, userId?: string | null) =>
    userId && provider === "groq" ? "user-vault-key" : null,
}));

const rosterEntries = [
  {
    id: "groq-ok",
    provider: "groq",
    model: "llama-ok",
    band: "tools" as const,
    capabilityScore: 0.9,
    costPer1kIn: 0,
    costPer1kOut: 0,
    capabilities: ["tools"],
  },
  {
    id: "groq-fail",
    provider: "groq",
    model: "llama-dead",
    band: "tools" as const,
    capabilityScore: 0.8,
    costPer1kIn: 0,
    costPer1kOut: 0,
    capabilities: ["tools"],
  },
];

vi.mock("../bench-candidates.js", () => ({
  listFreeCatalogBenchCandidates: () => rosterEntries,
}));

describe("model-accept-probe", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("marks ok on 200 + text and quarantines durable HTTP failures", async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        model?: string;
      };
      if (body.model === "llama-ok") {
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: "ok" } }],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          error: {
            message:
              "The model `llama-dead` does not exist or you do not have access to it.",
          },
        }),
        { status: 404 }
      );
    });

    const { runModelAcceptProbe } = await import("../model-accept-probe.js");
    const {
      isModelQuarantined,
      listModelQuarantine,
      resetModelQuarantineForTests,
    } = await import("../bench-model-quarantine.js");
    const { listBenchEvents, resetBenchEventsForTests } = await import(
      "../bench-events.js"
    );
    resetBenchEventsForTests({ plane: "platform" });
    resetModelQuarantineForTests({ plane: "platform" });

    const result = await runModelAcceptProbe({
      plane: "platform",
      concurrency: 2,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result.okCount).toBe(1);
    expect(result.failCount).toBe(1);
    expect(result.results.find((r) => r.model === "llama-ok")?.ok).toBe(true);
    expect(result.results.find((r) => r.model === "llama-dead")?.ok).toBe(
      false
    );
    expect(isModelQuarantined("groq", "llama-dead", { plane: "platform" })).toBe(
      true
    );
    expect(isModelQuarantined("groq", "llama-ok", { plane: "platform" })).toBe(
      false
    );
    expect(listModelQuarantine({ plane: "platform" }).length).toBeGreaterThan(0);

    const events = listBenchEvents({
      suiteId: "accept-probe",
      plane: "platform",
      limit: 20,
    });
    expect(events.some((e) => e.ok && e.model === "llama-ok")).toBe(true);
    expect(
      events.some((e) => !e.ok && e.kind === "provider_error")
    ).toBe(true);
  });

  it("uses User Vault keys on user plane", async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      expect(auth).toBe("Bearer user-vault-key");
      return new Response(
        JSON.stringify({ choices: [{ message: { content: "ok" } }] }),
        { status: 200 }
      );
    });

    const { runModelAcceptProbe } = await import("../model-accept-probe.js");
    const { resetBenchEventsForTests } = await import("../bench-events.js");
    resetBenchEventsForTests({ plane: "user", userId: "u1" });

    const result = await runModelAcceptProbe({
      plane: "user",
      userId: "u1",
      concurrency: 2,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.plane).toBe("user");
    expect(result.okCount).toBe(2);
    expect(fetchImpl).toHaveBeenCalled();
    expect(
      fetchImpl.mock.calls.every(([, init]) => {
        const auth = (init?.headers as Record<string, string>)?.Authorization;
        return auth === "Bearer user-vault-key";
      })
    ).toBe(true);
  });

  it("does not quarantine transient HTTP 429", async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        model?: string;
      };
      if (body.model === "llama-ok") {
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: "ok" } }],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({ error: { message: "Rate limit exceeded (429)" } }),
        { status: 429 }
      );
    });

    const { runModelAcceptProbe } = await import("../model-accept-probe.js");
    const { isModelQuarantined, resetModelQuarantineForTests } = await import(
      "../bench-model-quarantine.js"
    );
    const { resetBenchEventsForTests } = await import("../bench-events.js");
    resetBenchEventsForTests({ plane: "platform" });
    resetModelQuarantineForTests({ plane: "platform" });

    const result = await runModelAcceptProbe({
      plane: "platform",
      concurrency: 2,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.failCount).toBe(1);
    expect(
      isModelQuarantined("groq", "llama-dead", { plane: "platform" })
    ).toBe(false);
  });

  it("respects concurrency cap (at most N in flight)", async () => {
    let inFlight = 0;
    let peak = 0;
    const fetchImpl = vi.fn(async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 30));
      inFlight -= 1;
      return new Response(
        JSON.stringify({ choices: [{ message: { content: "ok" } }] }),
        { status: 200 }
      );
    });

    const { runModelAcceptProbe } = await import("../model-accept-probe.js");
    const { resetBenchEventsForTests } = await import("../bench-events.js");
    resetBenchEventsForTests({ plane: "platform" });

    await runModelAcceptProbe({
      plane: "platform",
      concurrency: 1,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      dryRun: true,
    });
    expect(peak).toBe(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
