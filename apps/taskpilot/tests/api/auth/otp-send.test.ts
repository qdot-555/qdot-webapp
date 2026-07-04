import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/sync-phone-to-supabase", () => ({
  syncPhoneToSupabaseAuth: vi.fn(),
}));

vi.mock("@/lib/auth/profile-lookup", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/auth/profile-lookup")
  >("@/lib/auth/profile-lookup");
  return {
    ...actual,
    findProfilesByPhone: vi.fn(),
  };
});

vi.mock("@/lib/supabase/anon", () => ({
  createSupabaseAnon: vi.fn(),
}));

import { POST as sendOtp } from "@/app/api/auth/otp/send/route";
import { syncPhoneToSupabaseAuth } from "@/lib/auth/sync-phone-to-supabase";
import { findProfilesByPhone } from "@/lib/auth/profile-lookup";
import { createSupabaseAnon } from "@/lib/supabase/anon";
import { _resetRateLimitForTests } from "@/lib/auth/rate-limit";
import type { NextRequest } from "next/server";

function makeReq(body: unknown, ip = "127.0.0.1"): NextRequest {
  return {
    json: async () => body,
    headers: new Headers({ "x-forwarded-for": ip }),
  } as unknown as NextRequest;
}

describe("POST /api/auth/otp/send", () => {
  const signInWithOtp = vi.fn();

  beforeEach(() => {
    _resetRateLimitForTests();
    vi.mocked(findProfilesByPhone).mockReset();
    vi.mocked(syncPhoneToSupabaseAuth).mockReset();
    signInWithOtp.mockReset();
    vi.mocked(createSupabaseAnon).mockReturnValue({
      auth: { signInWithOtp },
    } as never);
    vi.mocked(syncPhoneToSupabaseAuth).mockResolvedValue({ ok: true });
    signInWithOtp.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 404 when phone is not registered", async () => {
    vi.mocked(findProfilesByPhone).mockResolvedValue([]);

    const res = await sendOtp(makeReq({ phone: "9876543210" }));
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.code).toBe("not_registered");
    expect(signInWithOtp).not.toHaveBeenCalled();
  });

  it("returns 409 when phone matches multiple profiles", async () => {
    vi.mocked(findProfilesByPhone).mockResolvedValue([
      {
        userId: "user-1",
        email: "a@example.com",
        displayName: null,
        phoneNumber: "919876543210",
        activeWorkspaceId: null,
      },
      {
        userId: "user-2",
        email: "b@example.com",
        displayName: null,
        phoneNumber: "919876543210",
        activeWorkspaceId: null,
      },
    ]);

    const res = await sendOtp(makeReq({ phone: "9876543210" }));
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.code).toBe("duplicate_phone");
    expect(signInWithOtp).not.toHaveBeenCalled();
  });

  it("syncs phone and sends OTP for a registered user", async () => {
    vi.mocked(findProfilesByPhone).mockResolvedValue([
      {
        userId: "user-1",
        email: "a@example.com",
        displayName: "Alice",
        phoneNumber: "919876543210",
        activeWorkspaceId: "ws-1",
      },
    ]);

    const res = await sendOtp(makeReq({ phone: "9876543210" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(syncPhoneToSupabaseAuth).toHaveBeenCalledWith(
      "user-1",
      "9876543210"
    );
    expect(signInWithOtp).toHaveBeenCalledWith({
      phone: "+919876543210",
      options: { shouldCreateUser: false },
    });
  });
});
