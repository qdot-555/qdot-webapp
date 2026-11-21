import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

vi.mock("@/lib/auth", () => ({
  getServerUser: vi.fn(),
  getUserContext: vi.fn(),
}));

vi.mock("@/lib/chat/guard", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/chat/guard")>();
  return {
    ...actual,
    requireOrgChat: vi.fn(() => null),
    rateLimitChatWrite: vi.fn(() => null),
  };
});

vi.mock("@/lib/chat/server", () => ({
  listInboxForUser: vi.fn(),
  listPortalCustomerOrgs: vi.fn(),
  getOrgMembership: vi.fn(),
  canCreateThreads: vi.fn(() => true),
  resolveThreadAccess: vi.fn(),
  getThreadForSend: vi.fn(),
  getThreadForUser: vi.fn(),
  listMessages: vi.fn(),
  searchMessages: vi.fn(),
  markThreadRead: vi.fn(),
  postMessage: vi.fn(),
  setThreadArchived: vi.fn(),
  hideThreadForUser: vi.fn(),
  unhideThreadForUser: vi.fn(),
  assertOrgChatPresenceAccess: vi.fn(),
  listVisibleOnlineUserIds: vi.fn(),
  touchOrgChatPresence: vi.fn(),
  countUnreadForUser: vi.fn(),
  ChatError: class ChatError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
}));

import { GET as getThreads } from "@/app/api/chat/threads/route";
import {
  GET as getMessages,
  POST as postMessage,
} from "@/app/api/chat/threads/[id]/messages/route";
import { POST as archiveThread } from "@/app/api/chat/threads/[id]/archive/route";
import { POST as hideThread } from "@/app/api/chat/threads/[id]/hide/route";
import {
  GET as getPresence,
  POST as postPresence,
} from "@/app/api/chat/presence/route";
import { GET as getUnread } from "@/app/api/chat/unread/route";
import { getServerUser, getUserContext } from "@/lib/auth";
import { rateLimitChatWrite, requireOrgChat } from "@/lib/chat/guard";
import {
  assertOrgChatPresenceAccess,
  countUnreadForUser,
  getThreadForSend,
  getThreadForUser,
  hideThreadForUser,
  listInboxForUser,
  listMessages,
  searchMessages,
  listPortalCustomerOrgs,
  listVisibleOnlineUserIds,
  resolveThreadAccess,
  setThreadArchived,
  touchOrgChatPresence,
} from "@/lib/chat/server";

const ORG = "00000000-0000-4000-8000-000000000001";

function req(path: string, init?: RequestInit) {
  return new NextRequest(new URL(path, "http://localhost"), init);
}

function jsonPost(path: string, body: unknown) {
  return req(path, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

describe("GET /api/chat/threads", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireOrgChat).mockReturnValue(null);
    vi.mocked(listPortalCustomerOrgs).mockResolvedValue([]);
    vi.mocked(getUserContext).mockResolvedValue({
      activeWorkspace: { orgId: "org-1" },
    } as never);
    vi.mocked(listInboxForUser).mockResolvedValue([]);
  });

  it("returns 401 when unauthenticated", async () => {
    vi.mocked(getServerUser).mockResolvedValue(null);
    const res = await getThreads(req("/api/chat/threads"));
    expect(res.status).toBe(401);
  });

  it("returns 200 and calls listInboxForUser", async () => {
    vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as never);
    const res = await getThreads(req(`/api/chat/threads?orgId=${ORG}`));
    expect(res.status).toBe(200);
    expect(listInboxForUser).toHaveBeenCalled();
  });

  it("returns 404 when org chat flag is off", async () => {
    vi.mocked(requireOrgChat).mockReturnValue(
      NextResponse.json({ ok: false, error: "Not found" }, { status: 404 })
    );
    const res = await getThreads(req("/api/chat/threads"));
    expect(res.status).toBe(404);
  });

  it("portal mode forces customer kind and portal org ids", async () => {
    vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as never);
    vi.mocked(listPortalCustomerOrgs).mockResolvedValue([
      { orgId: ORG, customerId: "cust-1" },
    ] as never);
    const res = await getThreads(req("/api/chat/threads?portal=1"));
    expect(res.status).toBe(200);
    expect(listInboxForUser).toHaveBeenCalledWith(
      "user-1",
      expect.objectContaining({
        kind: "customer",
        portalOrgIds: [ORG],
      })
    );
    const body = (await res.json()) as {
      meta: {
        activeOrgId: string | null;
        isPortal: boolean;
        portalOrgIds?: string[];
      };
    };
    // No inbox threads → fall back to first linked portal org for presence/Realtime.
    expect(body.meta.activeOrgId).toBe(ORG);
    expect(body.meta.isPortal).toBe(true);
    expect(body.meta.portalOrgIds).toEqual([ORG]);
  });

  it("portal mode prefers first inbox thread org for activeOrgId", async () => {
    const threadOrg = "00000000-0000-4000-8000-000000000099";
    vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as never);
    vi.mocked(listPortalCustomerOrgs).mockResolvedValue([
      { orgId: ORG, customerId: "cust-1" },
    ] as never);
    vi.mocked(listInboxForUser).mockResolvedValue([
      { id: "t1", orgId: threadOrg, unread: false },
    ] as never);
    const res = await getThreads(req("/api/chat/threads?portal=1"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      meta: { activeOrgId: string | null; portalOrgIds?: string[] };
    };
    expect(body.meta.activeOrgId).toBe(threadOrg);
    expect(body.meta.portalOrgIds).toEqual([ORG]);
  });
});

describe("GET /api/chat/threads/[id]/messages", () => {
  const ctx = { params: Promise.resolve({ id: "thread-1" }) };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireOrgChat).mockReturnValue(null);
  });

  it("returns 404 for hidden, missing, and revoked", async () => {
    vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as never);
    for (const status of ["hidden", "missing", "revoked"] as const) {
      vi.mocked(resolveThreadAccess).mockResolvedValue({ status } as never);
      const res = await getMessages(
        req("/api/chat/threads/thread-1/messages"),
        ctx
      );
      expect(res.status).toBe(404);
    }
  });

  it("returns 200 when access is ok", async () => {
    vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as never);
    vi.mocked(resolveThreadAccess).mockResolvedValue({
      status: "ok",
      archived: false,
      thread: { id: "thread-1", orgId: "org-1", kind: "dm", title: null },
    } as never);
    vi.mocked(listMessages).mockResolvedValue({
      messages: [],
      hasMore: false,
      hasNewer: false,
      deliveries: {},
      hydrations: {},
    });
    const res = await getMessages(
      req("/api/chat/threads/thread-1/messages"),
      ctx
    );
    expect(res.status).toBe(200);
    expect(listMessages).toHaveBeenCalledWith("thread-1", {
      before: undefined,
      around: undefined,
      viewerId: "user-1",
      orgId: "org-1",
      extraMessageIds: undefined,
      hydrateIds: undefined,
    });
  });

  it("searches messages when q param is provided", async () => {
    vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as never);
    vi.mocked(resolveThreadAccess).mockResolvedValue({
      status: "ok",
      archived: false,
      thread: { id: "thread-1", orgId: "org-1", kind: "dm", title: null },
    } as never);
    vi.mocked(searchMessages).mockResolvedValue([
      {
        id: "msg-old-1",
        threadId: "thread-1",
        authorUserId: "user-2",
        body: "Please check invoice #42",
        createdAt: "2026-09-01T10:00:00.000Z",
        displayName: "Alex",
        avatarUrl: null,
      },
    ]);
    const res = await getMessages(
      req("/api/chat/threads/thread-1/messages?q=invoice"),
      ctx
    );
    expect(res.status).toBe(200);
    expect(searchMessages).toHaveBeenCalledWith("thread-1", "invoice");
    expect(listMessages).not.toHaveBeenCalled();
    const body = (await res.json()) as {
      ok: boolean;
      query: string;
      results: Array<{ id: string }>;
    };
    expect(body.ok).toBe(true);
    expect(body.query).toBe("invoice");
    expect(body.results).toHaveLength(1);
    expect(body.results[0]!.id).toBe("msg-old-1");
  });

  it("forwards around param and surfaces hasNewer", async () => {
    vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as never);
    vi.mocked(resolveThreadAccess).mockResolvedValue({
      status: "ok",
      archived: false,
      thread: { id: "thread-1", orgId: "org-1", kind: "dm", title: null },
    } as never);
    vi.mocked(listMessages).mockResolvedValue({
      messages: [],
      hasMore: true,
      hasNewer: true,
      deliveries: {},
      hydrations: {},
    });
    const res = await getMessages(
      req("/api/chat/threads/thread-1/messages?around=msg-42"),
      ctx
    );
    expect(res.status).toBe(200);
    expect(listMessages).toHaveBeenCalledWith(
      "thread-1",
      expect.objectContaining({
        around: "msg-42",
        orgId: "org-1",
        viewerId: "user-1",
      })
    );
    const body = (await res.json()) as { hasMore: boolean; hasNewer?: boolean };
    expect(body.hasMore).toBe(true);
    expect(body.hasNewer).toBe(true);
  });

  it("forwards receiptIds as extraMessageIds (capped)", async () => {
    vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as never);
    vi.mocked(resolveThreadAccess).mockResolvedValue({
      status: "ok",
      archived: false,
      thread: { id: "thread-1", orgId: "org-1", kind: "dm", title: null },
    } as never);
    vi.mocked(listMessages).mockResolvedValue({
      messages: [],
      hasMore: false,
      deliveries: {
        "msg-old": {
          status: "read",
          deliveredAt: "2026-10-03T10:00:00.000Z",
          readAt: "2026-10-03T10:05:00.000Z",
        },
      },
    });
    const many = Array.from({ length: 120 }, (_, i) => `id-${i}`).join(",");
    const res = await getMessages(
      req(
        `/api/chat/threads/thread-1/messages?markRead=1&receiptIds=${many}`
      ),
      ctx
    );
    expect(res.status).toBe(200);
    expect(listMessages).toHaveBeenCalledWith(
      "thread-1",
      expect.objectContaining({
        viewerId: "user-1",
        extraMessageIds: expect.any(Array),
      })
    );
    const opts = vi.mocked(listMessages).mock.calls[0]![1] as {
      extraMessageIds: string[];
    };
    expect(opts.extraMessageIds).toHaveLength(100);
    expect(opts.extraMessageIds[0]).toBe("id-0");
    const body = (await res.json()) as {
      deliveries?: Record<string, { status: string }>;
    };
    expect(body.deliveries?.["msg-old"]?.status).toBe("read");
  });
});

describe("POST /api/chat/threads/[id]/messages", () => {
  const ctx = { params: Promise.resolve({ id: "thread-1" }) };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireOrgChat).mockReturnValue(null);
    vi.mocked(rateLimitChatWrite).mockReturnValue(null);
    vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as never);
  });

  it("returns 404 when send access is revoked", async () => {
    vi.mocked(getThreadForSend).mockResolvedValue({
      ok: false,
      status: 404,
    });
    const res = await postMessage(
      jsonPost("/api/chat/threads/thread-1/messages", { body: "hi" }),
      ctx
    );
    expect(res.status).toBe(404);
  });
});

describe("POST /api/chat/threads/[id]/archive", () => {
  const ctx = { params: Promise.resolve({ id: "thread-1" }) };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireOrgChat).mockReturnValue(null);
    vi.mocked(rateLimitChatWrite).mockReturnValue(null);
    vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as never);
  });

  it("returns 404 when thread is not visible", async () => {
    vi.mocked(getThreadForUser).mockResolvedValue(null);
    const res = await archiveThread(
      jsonPost("/api/chat/threads/thread-1/archive", { archived: true }),
      ctx
    );
    expect(res.status).toBe(404);
  });

  it("archives when access ok", async () => {
    vi.mocked(getThreadForUser).mockResolvedValue({ id: "thread-1" } as never);
    const res = await archiveThread(
      jsonPost("/api/chat/threads/thread-1/archive", { archived: true }),
      ctx
    );
    expect(res.status).toBe(200);
    expect(setThreadArchived).toHaveBeenCalledWith("thread-1", "user-1", true);
  });

  it("returns 429 when write rate limited", async () => {
    vi.mocked(rateLimitChatWrite).mockReturnValue(
      NextResponse.json({ ok: false, error: "Too many requests" }, { status: 429 })
    );
    const res = await archiveThread(
      jsonPost("/api/chat/threads/thread-1/archive", { archived: true }),
      ctx
    );
    expect(res.status).toBe(429);
  });
});

describe("POST /api/chat/threads/[id]/hide", () => {
  const ctx = { params: Promise.resolve({ id: "thread-1" }) };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireOrgChat).mockReturnValue(null);
    vi.mocked(rateLimitChatWrite).mockReturnValue(null);
    vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as never);
  });

  it("returns 404 when hiding a missing thread", async () => {
    vi.mocked(resolveThreadAccess).mockResolvedValue({
      status: "missing",
    } as never);
    const res = await hideThread(
      jsonPost("/api/chat/threads/thread-1/hide", { hidden: true }),
      ctx
    );
    expect(res.status).toBe(404);
  });

  it("hides when access ok", async () => {
    vi.mocked(resolveThreadAccess).mockResolvedValue({
      status: "ok",
    } as never);
    const res = await hideThread(
      jsonPost("/api/chat/threads/thread-1/hide", { hidden: true }),
      ctx
    );
    expect(res.status).toBe(200);
    expect(hideThreadForUser).toHaveBeenCalledWith("thread-1", "user-1");
  });
});

describe("GET/POST /api/chat/presence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireOrgChat).mockReturnValue(null);
    vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as never);
  });

  it("GET returns 404 when presence access denied", async () => {
    vi.mocked(assertOrgChatPresenceAccess).mockResolvedValue(false);
    const res = await getPresence(req(`/api/chat/presence?orgId=${ORG}&portal=1`));
    expect(res.status).toBe(404);
  });

  it("GET returns online ids for portal caller", async () => {
    vi.mocked(assertOrgChatPresenceAccess).mockResolvedValue(true);
    vi.mocked(listVisibleOnlineUserIds).mockResolvedValue(["user-2"]);
    const res = await getPresence(req(`/api/chat/presence?orgId=${ORG}&portal=1`));
    expect(res.status).toBe(200);
    expect(assertOrgChatPresenceAccess).toHaveBeenCalledWith(
      "user-1",
      ORG,
      true
    );
    const data = await res.json();
    expect(data.userIds).toEqual(["user-2"]);
  });

  it("POST accepts portal query and body", async () => {
    vi.mocked(assertOrgChatPresenceAccess).mockResolvedValue(true);
    const res = await postPresence(
      jsonPost(`/api/chat/presence?portal=1`, { orgId: ORG, portal: true })
    );
    expect(res.status).toBe(200);
    expect(assertOrgChatPresenceAccess).toHaveBeenCalledWith(
      "user-1",
      ORG,
      true
    );
    expect(touchOrgChatPresence).toHaveBeenCalledWith("user-1", ORG);
  });
});

describe("GET /api/chat/unread", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireOrgChat).mockReturnValue(null);
    vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as never);
    vi.mocked(countUnreadForUser).mockResolvedValue(2);
  });

  it("scopes staff unread by orgId", async () => {
    const res = await getUnread(req(`/api/chat/unread?orgId=${ORG}`));
    expect(res.status).toBe(200);
    expect(countUnreadForUser).toHaveBeenCalledWith(
      "user-1",
      expect.objectContaining({ orgId: ORG })
    );
  });

  it("scopes portal unread by portal orgs", async () => {
    vi.mocked(listPortalCustomerOrgs).mockResolvedValue([
      { orgId: ORG, customerId: "cust-1" },
    ] as never);
    const res = await getUnread(req("/api/chat/unread?portal=1"));
    expect(res.status).toBe(200);
    expect(countUnreadForUser).toHaveBeenCalledWith(
      "user-1",
      expect.objectContaining({ portalOrgIds: [ORG] })
    );
  });
});
