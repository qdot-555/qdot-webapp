import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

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
  listMessages: vi.fn(),
  markThreadRead: vi.fn(),
  postMessage: vi.fn(),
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
import { getServerUser, getUserContext } from "@/lib/auth";
import { requireOrgChat } from "@/lib/chat/guard";
import {
  getThreadForSend,
  listInboxForUser,
  listMessages,
  listPortalCustomerOrgs,
  resolveThreadAccess,
} from "@/lib/chat/server";

function req(path: string, init?: RequestInit) {
  return new NextRequest(new URL(path, "http://localhost"), init);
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
    const res = await getThreads(req("/api/chat/threads?orgId=00000000-0000-0000-0000-000000000001"));
    expect(res.status).toBe(200);
    expect(listInboxForUser).toHaveBeenCalled();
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
    vi.mocked(listMessages).mockResolvedValue({ messages: [], hasMore: false });
    const res = await getMessages(
      req("/api/chat/threads/thread-1/messages"),
      ctx
    );
    expect(res.status).toBe(200);
  });
});

describe("POST /api/chat/threads/[id]/messages", () => {
  const ctx = { params: Promise.resolve({ id: "thread-1" }) };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireOrgChat).mockReturnValue(null);
    vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as never);
  });

  it("returns 404 when send access is revoked", async () => {
    vi.mocked(getThreadForSend).mockResolvedValue({
      ok: false,
      status: 404,
    });
    const res = await postMessage(
      req("/api/chat/threads/thread-1/messages", {
        method: "POST",
        body: JSON.stringify({ body: "hi" }),
        headers: { "content-type": "application/json" },
      }),
      ctx
    );
    expect(res.status).toBe(404);
  });
});
