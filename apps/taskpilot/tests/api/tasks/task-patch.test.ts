import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  getServerUser: vi.fn(),
  canWriteInWorkspace: vi.fn(),
  validateWorkspaceAccess: vi.fn(),
}));

import { PATCH as patchTask } from "@/app/api/tasks/[taskId]/route";
import { getServerUser } from "@/lib/auth";
import type { NextRequest } from "next/server";

const context = {
  params: Promise.resolve({ taskId: "11111111-1111-4111-8111-111111111111" }),
};

function makeReq(body: unknown): NextRequest {
  return new Request("https://example.test/api/tasks/11111111-1111-4111-8111-111111111111", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as NextRequest;
}

describe("PATCH /api/tasks/[taskId]", () => {
  beforeEach(() => {
    vi.mocked(getServerUser).mockReset();
  });

  it("authenticates before reading the request body", async () => {
    vi.mocked(getServerUser).mockResolvedValue(null);
    const getReader = vi.fn(() => {
      throw new Error("body must not be read");
    });
    const req = {
      headers: new Headers(),
      body: { getReader },
    } as unknown as NextRequest;

    const res = await patchTask(req, context);

    expect(res.status).toBe(401);
    expect(getReader).not.toHaveBeenCalled();
  });

  it("rejects malformed customer IDs instead of silently filtering them", async () => {
    vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as never);

    const res = await patchTask(makeReq({ customerIds: ["not-a-uuid"] }), context);

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false });
  });

  it("rejects invalid due dates", async () => {
    vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as never);

    const res = await patchTask(makeReq({ dueDate: "2026-02-31" }), context);

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false });
  });
});
