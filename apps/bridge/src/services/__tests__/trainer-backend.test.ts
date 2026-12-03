import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  clearTrainerBackends,
  createExternalScriptBackend,
  createPeftQloraStubBackend,
  createScratchBudgetStubBackend,
  getTrainerBackend,
  listTrainerBackends,
  registerTrainerBackend,
} from "../trainer-backend.js";

afterEach(() => {
  clearTrainerBackends();
});

describe("TrainerBackend registry", () => {
  it("registers and lists backends", () => {
    registerTrainerBackend(createPeftQloraStubBackend());
    registerTrainerBackend(createScratchBudgetStubBackend());
    const ids = listTrainerBackends().map((b) => b.id).sort();
    expect(ids).toEqual(["peft_qlora", "scratch_budget"]);
  });

  it("peft stub refuses spawn with a clear error", () => {
    const backend = createPeftQloraStubBackend();
    expect(backend.info.available).toBe(false);
    expect(() =>
      backend.resolveSpawn({
        jobId: "j1",
        spec: {
          adapterId: "a",
          adapterDbId: "db",
          outputDir: "/tmp",
          baseModel: "m",
          datasetPath: "/tmp/x.jsonl",
          epochs: 1,
          learningRate: 1e-4,
          loraRank: 8,
          adapterName: "a",
          specFile: "/tmp/spec.json",
        },
        pythonBin: "python3",
        repoRoot: "/tmp",
      })
    ).toThrow(/not configured/i);
  });

  it("external script backend resolves python argv", () => {
    const script = path.join(os.tmpdir(), `trainer-backend-${Date.now()}.py`);
    fs.writeFileSync(script, "print('ok')\n", "utf8");
    try {
      const backend = createExternalScriptBackend({
        id: "unsloth_qlora",
        kind: "unsloth_qlora",
        label: "Unsloth",
        scriptPath: script,
        available: true,
      });
      registerTrainerBackend(backend);
      const plan = getTrainerBackend("unsloth_qlora")!.resolveSpawn({
        jobId: "j1",
        spec: {
          adapterId: "a",
          adapterDbId: "db",
          outputDir: "/tmp",
          baseModel: "m",
          datasetPath: "/tmp/x.jsonl",
          epochs: 1,
          learningRate: 1e-4,
          loraRank: 8,
          adapterName: "a",
          specFile: "/tmp/spec.json",
        },
        pythonBin: "python3",
        repoRoot: "/repo",
      });
      expect(plan.command).toBe("python3");
      expect(plan.args).toEqual([script, "/tmp/spec.json"]);
      expect(plan.cwd).toBe("/repo");
    } finally {
      fs.unlinkSync(script);
    }
  });
});
