import type { DmConversation, PublicChannelRow } from "@/api";

export type ConversationMemberRow = {
  id: string;
  label: string;
  detail: string | null;
  kind: "user" | "agent";
  role: "owner" | "member";
};

/**
 * Flatten a channel or DM member list for the narrow drawer. User rows prefer
 * display names and fall back to username, email, or the raw id. Agent rows
 * prefer their configured name.
 */
export function conversationMemberRows(
  conversation: DmConversation | null | undefined
): ConversationMemberRow[] {
  if (!conversation) return [];

  return conversation.members
    .map((member, index): ConversationMemberRow => {
      const agentName = member.agent?.name?.trim();
      const userName = member.user?.displayName?.trim();
      const username = member.user?.username?.trim();
      const email = member.user?.email?.trim();
      const label =
        member.memberKind === "agent"
          ? agentName || member.agentId || "Agent"
          : userName || username || email || member.userId || "User";
      const detail =
        member.memberKind === "agent"
          ? member.agentId || null
          : email || username || null;

      return {
        id:
          (member.memberKind === "agent"
            ? member.agentId
            : member.userId) ?? `member-${index}`,
        label,
        detail,
        kind: member.memberKind,
        role: member.role === "owner" ? "owner" : "member",
      };
    })
    .sort((a, b) => {
      if (a.role !== b.role) return a.role === "owner" ? -1 : 1;
      return a.label.localeCompare(b.label);
    });
}

/**
 * Cloud lobby channels live in the remote hub, so this install cannot read
 * their full member rows. Show the viewer and bound channel agent until a
 * remote member endpoint exists.
 */
export function publicChannelMemberRows(
  channel: PublicChannelRow | null | undefined,
  viewer:
    | {
        id?: string | null;
        displayName?: string | null;
        email?: string | null;
        username?: string | null;
      }
    | null
    | undefined
): ConversationMemberRow[] {
  if (!channel) return [];

  const rows: ConversationMemberRow[] = [];
  const viewerName =
    viewer?.displayName?.trim() ||
    viewer?.email?.trim() ||
    viewer?.username?.trim();
  if (viewerName) {
    rows.push({
      id: viewer?.id || "viewer",
      label: viewerName,
      detail: viewer?.email?.trim() || viewer?.username?.trim() || null,
      kind: "user",
      role: channel.viewerRole === "admin" ? "owner" : "member",
    });
  }
  if (channel.agentId) {
    rows.push({
      id: channel.agentId,
      label: `${channel.displayTitle || `#${channel.slug}`} Agent`,
      detail: channel.agentId,
      kind: "agent",
      role: "owner",
    });
  }
  return rows.sort((a, b) => {
    if (a.role !== b.role) return a.role === "owner" ? -1 : 1;
    return a.label.localeCompare(b.label);
  });
}
