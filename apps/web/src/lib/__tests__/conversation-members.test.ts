import { describe, expect, it } from "vitest";
import type { DmConversation } from "@/api";
import {
  conversationMemberRows,
  publicChannelMemberRows,
} from "@/lib/conversation-members";

const conversation = {
  id: "conv-1",
  kind: "public",
  title: "general",
  createdByUserId: "owner-1",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  lastMessageAt: null,
  lastMessagePreview: null,
  unreadCount: 0,
  displayTitle: "#general",
  members: [
    {
      memberKind: "user",
      userId: "member-2",
      role: "member",
      joinedAt: "2026-01-01T00:00:00Z",
      lastReadAt: null,
      user: {
        id: "member-2",
        email: "maya@example.com",
        displayName: "Maya Chen",
        username: "maya",
        avatarUrl: null,
        online: false,
      },
      agentId: null,
      agentTenantId: null,
      agent: null,
    },
    {
      memberKind: "agent",
      userId: null,
      role: "owner",
      joinedAt: "2026-01-01T00:00:00Z",
      lastReadAt: null,
      user: null,
      agentId: "channel-general",
      agentTenantId: "tenant-1",
      agent: {
        id: "channel-general",
        tenantId: "tenant-1",
        name: "#general Agent",
        icon: null,
        username: null,
      },
    },
  ],
} as DmConversation;

describe("conversationMemberRows", () => {
  it("returns an empty list without a conversation", () => {
    expect(conversationMemberRows(null)).toEqual([]);
  });

  it("formats and orders channel members for the drawer", () => {
    expect(conversationMemberRows(conversation)).toEqual([
      {
        id: "channel-general",
        label: "#general Agent",
        detail: "channel-general",
        kind: "agent",
        role: "owner",
      },
      {
        id: "member-2",
        label: "Maya Chen",
        detail: "maya@example.com",
        kind: "user",
        role: "member",
      },
    ]);
  });

  it("falls back to viewer and channel agent rows for cloud channels", () => {
    expect(
      publicChannelMemberRows(
        {
          id: "cloud-1",
          slug: "general",
          title: "general",
          plane: "cloud",
          kind: "public",
          agentId: "channel-general",
          viewerRole: "admin",
          lastMessageAt: null,
          lastMessagePreview: null,
          displayTitle: "#general",
          unreadCount: 0,
        },
        {
          id: "user-1",
          displayName: "Alex",
          email: "alex@example.com",
          username: "Alex",
        }
      )
    ).toEqual([
      {
        id: "channel-general",
        label: "#general Agent",
        detail: "channel-general",
        kind: "agent",
        role: "owner",
      },
      {
        id: "user-1",
        label: "Alex",
        detail: "alex@example.com",
        kind: "user",
        role: "owner",
      },
    ]);
  });
});
