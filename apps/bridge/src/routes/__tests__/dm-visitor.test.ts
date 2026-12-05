/**
 * Visitor access to DM routes is read-only at the Bridge boundary.
 * The UI hiding the same routes is presentation only.
 */
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const multi = () => (_req: unknown, _res: unknown, next: () => void) => next();
  const multerMock = Object.assign(() => ({ single: multi }), {
    memoryStorage: () => ({}),
  });
  return { multerMock };
});

vi.mock("multer", () => ({ default: mocks.multerMock }));

vi.mock("../../host-users-db.js", () => ({
  getHostUsersDb: () => ({}),
}));

vi.mock("../../services/auth/middleware.js", () => ({
  attachAuthContext: (_req: unknown, _res: unknown, next: () => void) => next(),
  requireAuth: (_req: unknown, _res: unknown, next: () => void) => next(),
  resolveTenant: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock("../../services/dm-service.js", () => {
  class DmError extends Error {
    constructor(message: string, readonly status = 400) {
      super(message);
    }
  }
  return {
    DmError,
    ensureAgentDirectConversation: () => ({ id: "visitor-agent-dm" }),
    getConversationForUser: () => ({ id: "private-conversation" }),
    getPublicChannelRole: () => "visitor",
    isConversationMember: () => false,
    listConversationMemberUserIds: () => [],
    listConversationsForUser: () => [{ id: "private-conversation" }],
    listDmContacts: () => [],
    listMessages: () => [],
    setPublicChannelMemberRole: () => undefined,
    softDeleteMessage: () => ({ id: "message-1" }),
    totalUnreadForUser: () => 3,
    userCanAccessBlob: () => true,
  };
});

vi.mock("../../services/public-channels.js", () => ({
  canSendToPublicConversation: () => false,
  cloudLobbyIsLocal: () => true,
  fetchRemoteCloudLobbyChannels: async () => [],
  fetchRemoteCloudLobbyMessages: async () => [],
  getPublicChatEntitlement: () => ({ intelligenceOnly: true }),
  isCloudLobbySlug: () => true,
  isPublicConversation: () => true,
  listCloudLobbyChannels: () => [{ id: "cloud-general", slug: "general" }],
  listInstallPublicChannels: () => [{ id: "install-local", slug: "local" }],
  publicSendDeniedMessage: () => "Read-only channel",
  seedPublicChannelCatalog: () => undefined,
}));

vi.mock("../../services/blob-store.js", () => {
  class BlobStoreError extends Error {}
  return {
    BlobStoreError,
    blobHref: (id: string) => `/api/dm/blobs/${id}`,
    getDmBlob: () => ({ id: "blob-1", mime: "text/plain", size: 1, filename: "a.txt" }),
    readDmBlobBytes: () => Buffer.from("a"),
  };
});

vi.mock("../../ws-broker.js", () => ({
  getShareBroker: () => ({ broadcastResource: () => undefined, broadcastToRoom: () => undefined }),
}));

vi.mock("../../services/presence.js", () => ({ isUserOnline: () => false }));
vi.mock("../../services/notification-service.js", () => ({ createNotification: () => undefined }));
vi.mock("../../services/event-bus.js", () => ({ emitEvent: () => undefined }));
vi.mock("../../kernel/record-api.js", () => {
  class KernelError extends Error {
    constructor(message: string, readonly status = 400) {
      super(message);
    }
  }
  return { KernelError, executeCollectionAction: async () => ({ data: {} }) };
});

import type { Router } from "express";
import { createDmRouter } from "../dm.js";

type Handler = (req: any, res: any, next: () => void) => unknown;

const router = createDmRouter({} as never) as Router & {
  stack: Array<{
    route?: {
      path: string;
      methods: Record<string, boolean>;
      stack: Array<{ handle: Handler }>;
    };
  }>;
};

function handlersFor(method: string, path: string): Handler[] {
  const layer = router.stack.find(
    (entry) => entry.route?.path === path && entry.route.methods[method]
  );
  if (!layer?.route) throw new Error(`Missing ${method} ${path}`);
  return layer.route.stack.map((entry) => entry.handle);
}

async function invoke(method: string, path: string, overrides: Record<string, unknown> = {}) {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
    setHeader(key: string, value: string) {
      this.headers[key] = value;
      return this;
    },
    send(body: unknown) {
      this.body = body;
      return this;
    },
  };
  const req = {
    user: {
      id: "visitor-1",
      displayName: "Visitor",
      isAdmin: false,
      temporary: true,
    },
    tenantId: "visitor-tenant",
    tenantRole: "viewer",
    params: {},
    query: {},
    body: {},
    headers: {},
    ...overrides,
  };
  for (const handler of handlersFor(method, path)) {
    await handler(req, res, () => undefined);
  }
  return res;
}

describe("visitor DM route guards", () => {
  it("returns only public channel listings from the directory", async () => {
    const res = await invoke("get", "/directory");
    expect(res.statusCode).toBe(200);
    const body = res.body as {
      conversations: unknown[];
      installChannels: unknown[];
      cloudChannels: unknown[];
    };
    expect(body.conversations).toEqual([]);
    expect(body.installChannels).toHaveLength(1);
    expect(body.cloudChannels).toHaveLength(1);
  });

  it("keeps visitor chat with Intelligence available", async () => {
    const res = await invoke("post", "/agent-dm", {
      body: { agentId: "intelligence" },
    });
    expect(res.statusCode).toBe(200);
  });

  it("denies history, private reads, channel chat, and write routes", async () => {
    const denied: Array<[string, string, Record<string, unknown>?]> = [
      ["get", "/conversations"],
      ["get", "/contacts"],
      ["get", "/unread"],
      ["get", "/cloud-lobby/:slug/messages", { params: { slug: "general" } }],
      ["get", "/conversations/:id", { params: { id: "private-conversation" } }],
      ["get", "/conversations/:id/messages", { params: { id: "private-conversation" } }],
      ["get", "/blobs/:id", { params: { id: "blob-1" } }],
      ["delete", "/conversations/:id/messages/:messageId", {
        params: { id: "private-conversation", messageId: "message-1" },
      }],
      ["patch", "/conversations/:id/members/:userId/role", {
        params: { id: "cloud-general", userId: "visitor-1" },
        body: { role: "moderator" },
      }],
      ["post", "/conversations/:id/typing", {
        params: { id: "cloud-general" },
        body: { userId: "visitor-1" },
      }],
      ["post", "/uploads"],
      ["post", "/agent-dm", { body: { agentId: "coding-agent" } }],
    ];

    for (const [method, path, overrides] of denied) {
      const res = await invoke(method, path, overrides);
      expect([method, path, res.statusCode]).toEqual([method, path, 403]);
    }
  });
});
