import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/profile-lookup", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/auth/profile-lookup")
  >("@/lib/auth/profile-lookup");
  return {
    ...actual,
    findProfilesByPhone: vi.fn(),
  };
});

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServer: vi.fn(),
}));

vi.mock("@/lib/workspace-middleware", () => ({
  setWorkspaceCookie: vi.fn(),
}));

import { POST as completeOtp } from "@/app/api/auth/otp/complete/route";
import { findProfilesByPhone } from "@/lib/auth/profile-lookup";
import { createSupabaseServer } from "@/lib/supabase/server";
import { setWorkspaceCookie } from "@/lib/workspace-middleware";
import type { NextRequest } from "next/server";

function makeReq(body: unknown): NextRequest {
  return new Request("https://example.test/api/auth/otp/complete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as NextRequest;
}

describe("POST /api/auth/otp/complete", () => {
  const getUser = vi.fn();
  const signOut = vi.fn();

  beforeEach(() => {
    vi.mocked(findProfilesByPhone).mockReset();
    getUser.mockReset();
    signOut.mockReset();
    vi.mocked(setWorkspaceCookie).mockReset();
    vi.mocked(createSupabaseServer).mockResolvedValue({
      auth: { getUser, signOut },
    } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 401 when there is no Supabase session", async () => {
    getUser.mockResolvedValue({ data: { user: null } });

    const res = await completeOtp(makeReq({ phone: "9876543210" }));
    expect(res.status).toBe(401);
  });

  it("signs out when session user does not match profile", async () => {
    getUser.mockResolvedValue({
      data: { user: { id: "wrong-user", email: "a@example.com" } },
    });
    vi.mocked(findProfilesByPhone).mockResolvedValue([
      {
        userId: "expected-user",
        email: "a@example.com",
        displayName: null,
        phoneNumber: "919876543210",
        activeWorkspaceId: null,
      },
    ]);

    const res = await completeOtp(makeReq({ phone: "9876543210" }));
    expect(res.status).toBe(401);
    expect(signOut).toHaveBeenCalled();
  });

  it("sets workspace cookie when session matches profile", async () => {
    getUser.mockResolvedValue({
      data: { user: { id: "user-1", email: "a@example.com" } },
    });
    vi.mocked(findProfilesByPhone).mockResolvedValue([
      {
        userId: "user-1",
        email: "a@example.com",
        displayName: "Alice",
        phoneNumber: "919876543210",
        activeWorkspaceId: "ws-1",
      },
    ]);

    const res = await completeOtp(makeReq({ phone: "9876543210" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(setWorkspaceCookie).toHaveBeenCalledWith("ws-1");
    expect(signOut).not.toHaveBeenCalled();
  });
});
