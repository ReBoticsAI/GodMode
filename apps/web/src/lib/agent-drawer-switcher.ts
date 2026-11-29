import type { AiAgent } from "@/api";
import { isChatTargetAgent } from "@/lib/chat-target-agents";
import {
  isChannelAgentId,
  isPersonaAgent,
  fallbackAgentLabel,
} from "@/lib/focus-chrome";
import { userAgentIdForUser } from "@/lib/structure-agents";

export type AgentDrawerSwitchOption = {
  id: string;
  label: string;
  kind: "agent" | "person";
};

type SwitcherAgent = Pick<
  AiAgent,
  "id" | "name" | "enabled" | "isTemplate"
>;

type SwitcherMember = {
  id: string;
  displayName: string | null;
  email: string | null;
};

function firstNonEmpty(value: string | null | undefined): string {
  return value?.trim() ?? "";
}

function memberLabel(member: SwitcherMember): string {
  const fromName = firstNonEmpty(member.displayName);
  if (fromName) return fromName;
  const fromEmail = firstNonEmpty(member.email).split("@")[0]?.trim();
  return fromEmail || "Person";
}

/**
 * Agent and person choices shown in the right drawer's Agent tab. Person rows
 * target their deterministic persona agent so the same agent-owned surfaces
 * stay in one tab.
 */
export function buildAgentDrawerSwitchOptions({
  agents,
  members,
  homeAgentId,
  homeLabel,
  currentAgentId,
}: {
  agents: SwitcherAgent[];
  members: SwitcherMember[];
  homeAgentId: string | null;
  homeLabel: string;
  currentAgentId?: string | null;
}): AgentDrawerSwitchOption[] {
  const options = new Map<string, AgentDrawerSwitchOption>();

  if (homeAgentId) {
    const label = firstNonEmpty(homeLabel);
    options.set(homeAgentId, {
      id: homeAgentId,
      label: label && label !== "You" ? `Digital ${label}` : "Digital You",
      kind: "person",
    });
  }

  for (const member of members) {
    if (member.id === "system-local") continue;
    const id = userAgentIdForUser(member.id);
    if (options.has(id)) continue;
    options.set(id, { id, label: memberLabel(member), kind: "person" });
  }

  options.set("intelligence", {
    id: "intelligence",
    label: "Intelligence",
    kind: "agent",
  });

  for (const agent of agents) {
    if (!agent.enabled || agent.isTemplate) continue;
    if (!isChatTargetAgent(agent)) continue;
    if (isPersonaAgent(agent.id) || isChannelAgentId(agent.id)) continue;
    if (options.has(agent.id)) continue;
    options.set(agent.id, {
      id: agent.id,
      label: firstNonEmpty(agent.name) || fallbackAgentLabel(agent.id),
      kind: "agent",
    });
  }

  return [...options.values()].sort((a, b) => {
    const aCurrent = a.id === currentAgentId ? 0 : 1;
    const bCurrent = b.id === currentAgentId ? 0 : 1;
    if (aCurrent !== bCurrent) return aCurrent - bCurrent;
    if (a.kind !== b.kind) return a.kind === "person" ? -1 : 1;
    return a.label.localeCompare(b.label);
  });
}

export function filterAgentDrawerSwitchOptions(
  options: AgentDrawerSwitchOption[],
  query: string
): AgentDrawerSwitchOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return options;
  return options.filter(
    (option) =>
      option.label.toLowerCase().includes(q) ||
      option.id.toLowerCase().includes(q)
  );
}
