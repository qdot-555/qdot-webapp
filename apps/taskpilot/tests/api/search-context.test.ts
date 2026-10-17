import { beforeEach, describe, expect, it, vi } from "vitest";

// GET /api/search must hand providers the caller's identity and org role, so
// task results can be filtered by the same access policy as the board.

const h = vi.hoisted(() => ({ calls: [] as unknown[][] }));

vi.mock("@/lib/auth", () => ({
  getServerUser: async () => ({ id: "user-1", email: "u@example.test" }),
  getUserContext: async () => ({
    id: "user-1",
    activeWorkspace: { id: "ws-1", type: "organization", name: "WS", slug: null, role: "member", orgId: "org-1" },
  }),
}));
vi.mock("@/lib/search/server/orchestrator", () => ({
  runGlobalSearch: async (...args: unknown[]) => { h.calls.push(args); return []; },
}));

beforeEach(() => { h.calls = []; });

describe("GET /api/search context", () => {
  it("passes userId and the active-workspace role to the providers", async () => {
    const { GET } = await import("@/app/api/search/route");
    const res = (await GET({ url: "http://x/api/search?q=zebra&types=task" } as never)) as unknown as { status: number };
    expect(res.status).toBe(200);
    expect(h.calls[0][0]).toEqual({
      workspaceId: "ws-1", workspaceType: "organization", orgId: "org-1", userId: "user-1", role: "member",
    });
  });
});
