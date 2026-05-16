import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Route-level tests for POST /api/auth/msg91/verify.
 *
 * The key behaviour we want to lock down is that the profile lookup is driven
 * by MSG91's verified identifier, NEVER by the identifier the client sent in
 * the request body. Trusting the body identifier here would let any caller
 * with a valid MSG91 token for their own number sign in as someone else.
 *
 * We mock the route's collaborators so the test stays focused on that flow
 * and does not require a real database, network, or cookie store.
 */

vi.mock("@/lib/auth/feature-flags", () => ({
  isMsg91AuthEnabled: () => true,
}));

vi.mock("@/lib/auth/msg91", () => ({
  verifyMsg91AccessToken: vi.fn(),
}));

vi.mock("@/lib/auth/profile-lookup", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/auth/profile-lookup")
  >("@/lib/auth/profile-lookup");
  return {
    ...actual,
    findProfileByEmail: vi.fn(),
    findProfileByPhone: vi.fn(),
  };
});

vi.mock("@/lib/auth/session", () => ({
  signSession: vi.fn(),
}));

vi.mock("@/lib/auth/cookies", () => ({
  setAuthSessionCookie: vi.fn(),
}));

vi.mock("@/lib/workspace-middleware", () => ({
  setWorkspaceCookie: vi.fn(),
}));

import { POST } from "@/app/api/auth/msg91/verify/route";
import { verifyMsg91AccessToken } from "@/lib/auth/msg91";
import {
  findProfileByEmail,
  findProfileByPhone,
} from "@/lib/auth/profile-lookup";
import { signSession } from "@/lib/auth/session";
import { setAuthSessionCookie } from "@/lib/auth/cookies";
import type { NextRequest } from "next/server";

interface JsonResponseLike {
  status: number;
  json: () => Promise<unknown>;
}

function makeReq(body: unknown): NextRequest {
  return {
    json: async () => body,
  } as unknown as NextRequest;
}

describe("POST /api/auth/msg91/verify", () => {
  beforeEach(() => {
    vi.mocked(verifyMsg91AccessToken).mockReset();
    vi.mocked(findProfileByEmail).mockReset();
    vi.mocked(findProfileByPhone).mockReset();
    vi.mocked(signSession).mockReset();
    vi.mocked(signSession).mockResolvedValue("signed.token");
    vi.mocked(setAuthSessionCookie).mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("resolves the profile using MSG91's verified identifier, not the body identifier", async () => {
    vi.mocked(verifyMsg91AccessToken).mockResolvedValue({
      ok: true,
      identifier: "919876543210",
    });
    vi.mocked(findProfileByPhone).mockResolvedValue({
      userId: "user-A",
      email: "alice@example.com",
      displayName: "Alice",
      phoneNumber: "+919876543210",
      activeWorkspaceId: null,
    });

    const res = (await POST(
      makeReq({ accessToken: "tok", identifier: "+91 98765 43210" })
    )) as unknown as JsonResponseLike;

    expect(res.status).toBe(200);
    expect(findProfileByEmail).not.toHaveBeenCalled();
    expect(findProfileByPhone).toHaveBeenCalledTimes(1);
    expect(findProfileByPhone).toHaveBeenCalledWith("919876543210");
    expect(signSession).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-A",
        email: "alice@example.com",
      })
    );
  });

  it("returns 400 and signs nothing when the body identifier disagrees with the verified one", async () => {
    vi.mocked(verifyMsg91AccessToken).mockResolvedValue({
      ok: true,
      identifier: "919999999999",
    });

    const res = (await POST(
      makeReq({ accessToken: "tok", identifier: "+919876543210" })
    )) as unknown as JsonResponseLike;

    expect(res.status).toBe(400);
    expect(findProfileByEmail).not.toHaveBeenCalled();
    expect(findProfileByPhone).not.toHaveBeenCalled();
    expect(signSession).not.toHaveBeenCalled();
  });

  it("returns 401 when MSG91 verification succeeds but no identifier is echoed back", async () => {
    vi.mocked(verifyMsg91AccessToken).mockResolvedValue({ ok: true });

    const res = (await POST(
      makeReq({ accessToken: "tok", identifier: "+919876543210" })
    )) as unknown as JsonResponseLike;

    expect(res.status).toBe(401);
    expect(findProfileByEmail).not.toHaveBeenCalled();
    expect(findProfileByPhone).not.toHaveBeenCalled();
    expect(signSession).not.toHaveBeenCalled();
  });

  it("returns 401 when MSG91 rejects the access token", async () => {
    vi.mocked(verifyMsg91AccessToken).mockResolvedValue({
      ok: false,
      message: "Invalid token",
    });

    const res = (await POST(
      makeReq({ accessToken: "tok", identifier: "alice@example.com" })
    )) as unknown as JsonResponseLike;

    expect(res.status).toBe(401);
    expect(findProfileByEmail).not.toHaveBeenCalled();
    expect(findProfileByPhone).not.toHaveBeenCalled();
    expect(signSession).not.toHaveBeenCalled();
  });

  it("uses findProfileByEmail when MSG91's verified identifier is an email", async () => {
    vi.mocked(verifyMsg91AccessToken).mockResolvedValue({
      ok: true,
      identifier: "alice@example.com",
    });
    vi.mocked(findProfileByEmail).mockResolvedValue({
      userId: "user-A",
      email: "alice@example.com",
      displayName: "Alice",
      phoneNumber: null,
      activeWorkspaceId: null,
    });

    const res = (await POST(
      makeReq({ accessToken: "tok", identifier: "alice@example.com" })
    )) as unknown as JsonResponseLike;

    expect(res.status).toBe(200);
    expect(findProfileByEmail).toHaveBeenCalledWith("alice@example.com");
    expect(findProfileByPhone).not.toHaveBeenCalled();
  });
});
