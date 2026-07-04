import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdmin: vi.fn(),
}));

import { syncPhoneToSupabaseAuth } from "@/lib/auth/sync-phone-to-supabase";
import { createSupabaseAdmin } from "@/lib/supabase/admin";

describe("syncPhoneToSupabaseAuth", () => {
  const updateUserById = vi.fn();

  beforeEach(() => {
    updateUserById.mockReset();
    vi.mocked(createSupabaseAdmin).mockReturnValue({
      auth: { admin: { updateUserById } },
    } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("updates auth.users with E.164 phone and phone_confirm", async () => {
    updateUserById.mockResolvedValue({ error: null });

    const result = await syncPhoneToSupabaseAuth("user-1", "9876543210");

    expect(result.ok).toBe(true);
    expect(updateUserById).toHaveBeenCalledWith("user-1", {
      phone: "+919876543210",
      phone_confirm: true,
    });
  });

  it("returns error when admin client is not configured", async () => {
    vi.mocked(createSupabaseAdmin).mockReturnValue(null);

    const result = await syncPhoneToSupabaseAuth("user-1", "9876543210");

    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/not configured/i);
  });

  it("returns error when Supabase update fails", async () => {
    updateUserById.mockResolvedValue({
      error: { message: "Phone already registered" },
    });

    const result = await syncPhoneToSupabaseAuth("user-1", "9876543210");

    expect(result.ok).toBe(false);
    expect(result.error).toBe("Phone already registered");
  });
});
