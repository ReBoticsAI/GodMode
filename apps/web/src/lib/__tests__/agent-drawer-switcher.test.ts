import { describe, expect, it } from "vitest";
import {
  buildAgentDrawerSwitchOptions,
  filterAgentDrawerSwitchOptions,
} from "@/lib/agent-drawer-switcher";

const agents = [
  {
    id: "codex",
    name: "Codex",
    enabled: true,
    isTemplate: false,
  },
  {
    id: "claude-code",
    name: "Claude Code",
    enabled: true,
    isTemplate: false,
  },
  {
    id: "disabled-agent",
    name: "Disabled",
    enabled: false,
    isTemplate: false,
  },
  {
    id: "template-agent",
    name: "Template",
    enabled: true,
    isTemplate: true,
  },
  {
    id: "user-other",
    name: "Other Persona",
    enabled: true,
    isTemplate: false,
  },
  {
    id: "channel-general",
    name: "General",
    enabled: true,
    isTemplate: false,
  },
];

const members = [
  {
    id: "other-user",
    displayName: "Maya Chen",
    email: "maya@example.com",
  },
  {
    id: "email-only",
    displayName: "",
    email: "sam@example.com",
  },
  {
    id: "system-local",
    displayName: "Local User",
    email: "local@example.com",
  },
];

describe("agent drawer switch options", () => {
  it("builds agent and persona options for the narrow drawer", () => {
    const options = buildAgentDrawerSwitchOptions({
      agents,
      members,
      homeAgentId: "user-self",
      homeLabel: "Alex",
      currentAgentId: "codex",
    });

    expect(options[0]).toEqual({
      id: "codex",
      label: "Codex",
      kind: "agent",
    });
    expect(options).toContainEqual({
      id: "user-self",
      label: "Digital Alex",
      kind: "person",
    });
    expect(options).toContainEqual({
      id: "user-other-user",
      label: "Maya Chen",
      kind: "person",
    });
    expect(options).toContainEqual({
      id: "user-email-only",
      label: "sam",
      kind: "person",
    });
    expect(options).toContainEqual({
      id: "intelligence",
      label: "Intelligence",
      kind: "agent",
    });
    expect(
      options.findIndex((option) => option.id === "user-self")
    ).toBeLessThan(options.findIndex((option) => option.id === "intelligence"));
    expect(options.some((option) => option.id === "system-local")).toBe(false);
    expect(options.some((option) => option.id === "channel-general")).toBe(false);
    expect(options.some((option) => option.id === "disabled-agent")).toBe(false);
    expect(options.some((option) => option.id === "template-agent")).toBe(false);
    expect(options.some((option) => option.id === "user-other")).toBe(false);
  });

  it("filters by label or agent id", () => {
    const options = buildAgentDrawerSwitchOptions({
      agents,
      members,
      homeAgentId: "user-self",
      homeLabel: "Alex",
    });

    expect(
      filterAgentDrawerSwitchOptions(options, "maya").map((o) => o.id)
    ).toEqual(["user-other-user"]);
    expect(
      filterAgentDrawerSwitchOptions(options, "claude").map((o) => o.id)
    ).toEqual(["claude-code"]);
    expect(filterAgentDrawerSwitchOptions(options, "nobody")).toEqual([]);
  });
});
