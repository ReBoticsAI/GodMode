/**
 * Cloud isolation first slice (#780 disposable jobs / #781 per-user boxes).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { config } from "../../config.js";
import {
  ALLOWED_JOB_ARGV_HEADS,
  assertJobThrowawayReady,
  attachAgentsToUserBox,
  getIsolationStatus,
  getUserBox,
  listOpenJobThrowaways,
  normalizeJobArgv,
  normalizeJobKind,
  provisionUserBox,
  reclaimUserBox,
  resetJobThrowawaysForTests,
  resetUserBoxRegistryForTests,
  startJobThrowaway,
} from "../isolation/index.js";

describe("cloud isolation #780/#781", () => {
  const prevBox = config.userBoxMode;
  const prevJob = config.jobThrowawayMode;
  const prevUrl = config.codingBuildSupervisorUrl;
  const prevToken = config.codingBuildSupervisorToken;

  afterEach(() => {
    (config as { userBoxMode: string }).userBoxMode = prevBox;
    (config as { jobThrowawayMode: string }).jobThrowawayMode = prevJob;
    (config as { codingBuildSupervisorUrl: string }).codingBuildSupervisorUrl =
      prevUrl;
    (config as { codingBuildSupervisorToken: string }).codingBuildSupervisorToken =
      prevToken;
    resetUserBoxRegistryForTests();
    resetJobThrowawaysForTests();
  });

  it("fails closed when modes are off", () => {
    (config as { userBoxMode: string }).userBoxMode = "off";
    (config as { jobThrowawayMode: string }).jobThrowawayMode = "off";
    expect(() => provisionUserBox({ userId: "u1" })).toThrow(/fail closed|disabled/i);
    expect(() => assertJobThrowawayReady()).toThrow(/fail closed|disabled/i);
  });

  it("provisions one user box and lets agents inherit it", () => {
    (config as { userBoxMode: string }).userBoxMode = "registry";
    const box = provisionUserBox({
      userId: "user_a",
      workspaceIds: ["ws1"],
      agentIds: ["agent_1"],
    });
    expect(box.boxId).toMatch(/^ubox_/);
    expect(box.mountPolicy.userShard).toBe("users/user_a.sqlite");
    expect(
      box.mountPolicy.forbiddenHostPaths.some((p) => p.includes("docker.sock"))
    ).toBe(true);
    expect(provisionUserBox({ userId: "user_a" }).boxId).toBe(box.boxId);
    expect(attachAgentsToUserBox("user_a", ["agent_2"]).agentIds).toEqual([
      "agent_1",
      "agent_2",
    ]);
    reclaimUserBox("user_a");
    expect(getUserBox("user_a")?.status).toBe("stopped");
  });

  it("allowlists job argv and runs stub throwaways under a user box", async () => {
    expect(normalizeJobKind("noop")).toBe("noop");
    expect(normalizeJobArgv("shell", ["node", "-e", "1"])).toEqual([
      "node",
      "-e",
      "1",
    ]);
    expect(() => normalizeJobArgv("shell", ["bash", "-c", "evil"])).toThrow(
      /not allowed/i
    );
    expect(ALLOWED_JOB_ARGV_HEADS).toContain("npm");

    (config as { jobThrowawayMode: string }).jobThrowawayMode = "stub";
    (config as { userBoxMode: string }).userBoxMode = "registry";
    const job = await startJobThrowaway({
      userId: "user_b",
      kind: "shell",
      argv: ["echo", "hi"],
    });
    expect(job.status).toBe("succeeded");
    expect(job.backend).toBe("stub");
    expect(job.boxId).toMatch(/^ubox_/);
    expect(listOpenJobThrowaways()).toHaveLength(0);
  });

  it("enforces one open throwaway per user (supervisor in-flight)", async () => {
    (config as { jobThrowawayMode: string }).jobThrowawayMode = "supervisor";
    (config as { codingBuildSupervisorUrl: string }).codingBuildSupervisorUrl =
      "http://127.0.0.1:8792";
    (config as { codingBuildSupervisorToken: string }).codingBuildSupervisorToken =
      "test-token";

    let resolveFetch: ((v: Response) => void) | null = null;
    const fetchImpl = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );

    const pending = startJobThrowaway(
      { userId: "user_f", kind: "noop" },
      { fetchImpl: fetchImpl as unknown as typeof fetch }
    );
    await vi.waitFor(() => {
      expect(listOpenJobThrowaways().some((j) => j.userId === "user_f")).toBe(
        true
      );
    });

    await expect(
      startJobThrowaway(
        { userId: "user_f", kind: "noop" },
        { fetchImpl: fetchImpl as unknown as typeof fetch }
      )
    ).rejects.toThrow(/one per burst|already has an open/i);

    resolveFetch?.(
      new Response(
        JSON.stringify({
          exitCode: 0,
          stdout: "ok",
          stderr: "",
          timedOut: false,
          durationMs: 5,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    const done = await pending;
    expect(done.status).toBe("succeeded");
  });

  it("fails closed when supervisor mode lacks token", () => {
    (config as { jobThrowawayMode: string }).jobThrowawayMode = "supervisor";
    (config as { codingBuildSupervisorUrl: string }).codingBuildSupervisorUrl =
      "http://127.0.0.1:8792";
    (config as { codingBuildSupervisorToken: string }).codingBuildSupervisorToken =
      "";
    expect(() => assertJobThrowawayReady()).toThrow(/fail closed|TOKEN/i);
  });

  it("exposes isolation status for platform admin", () => {
    (config as { userBoxMode: string }).userBoxMode = "registry";
    (config as { jobThrowawayMode: string }).jobThrowawayMode = "stub";
    provisionUserBox({ userId: "user_g" });
    const snap = getIsolationStatus();
    expect(snap.userBoxMode).toBe("registry");
    expect(snap.jobThrowawayMode).toBe("stub");
    expect(snap.boxCount).toBeGreaterThanOrEqual(1);
    expect(snap.notes.some((n) => /not bank-grade/i.test(n))).toBe(true);
  });
});
