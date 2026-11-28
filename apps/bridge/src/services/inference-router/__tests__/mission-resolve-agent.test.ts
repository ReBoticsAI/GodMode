import { describe, expect, it, vi } from "vitest";

const workflows = new Map<
  string,
  {
    id: string;
    agent_id: string | null;
    name: string;
    config: { bench?: Record<string, unknown> };
  }
>();

vi.mock("../../ai-workflows.js", () => ({
  getWorkflow: (_db: unknown, id: string) => workflows.get(id) ?? null,
  listWorkflows: () => [...workflows.values()],
}));

vi.mock("../mission-score.js", () => ({
  dogfoodBuiltinContract: (id: string) => {
    if (id !== "dogfood-trivial-faq") return null;
    return {
      skillId: "trivial.faq",
      label: "Trivial FAQ",
      userMessage: "hi",
      toolSet: "none",
    };
  },
}));

describe("mission-resolve agent scope", () => {
  it("Intelligence lists builtins + intelligence-owned workflows only", async () => {
    workflows.clear();
    workflows.set("intel-mission", {
      id: "intel-mission",
      agent_id: "intelligence",
      name: "Intel",
      config: {
        bench: {
          skillId: "trivial.faq",
          userMessage: "intel",
          toolSet: "none",
          label: "Intel mission",
        },
      },
    });
    workflows.set("social-post", {
      id: "social-post",
      agent_id: "social-media",
      name: "Social",
      config: {
        bench: {
          skillId: "social.post",
          userMessage: "draft a post",
          toolSet: "none",
          label: "Social post",
        },
      },
    });

    const {
      listMissionSuiteIds,
      resolveMissionSuite,
    } = await import("../mission-resolve.js");

    const intelIds = listMissionSuiteIds({} as never, {
      agentId: "intelligence",
    });
    expect(intelIds).toContain("dogfood-trivial-faq");
    expect(intelIds).toContain("intel-mission");
    expect(intelIds).not.toContain("social-post");

    const socialIds = listMissionSuiteIds({} as never, {
      agentId: "social-media",
    });
    expect(socialIds).toEqual(["social-post"]);
    expect(
      resolveMissionSuite({} as never, "dogfood-trivial-faq", {
        agentId: "social-media",
      })
    ).toBeNull();
    expect(
      resolveMissionSuite({} as never, "social-post", {
        agentId: "social-media",
      })?.label
    ).toBe("Social post");
  });
});
