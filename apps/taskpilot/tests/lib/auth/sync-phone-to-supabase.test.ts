import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { executeMock } = vi.hoisted(() => ({ executeMock: vi.fn() }));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdmin: vi.fn(),
}));

vi.mock("@/data/store", () => ({
  db: { execute: executeMock },
}));

import { syncPhoneToSupabaseAuth } from "@/lib/auth/sync-phone-to-supabase";
import { createSupabaseAdmin } from "@/lib/supabase/admin";

describe("syncPhoneToSupabaseAuth", () => {
  const updateUserById = vi.fn();
  const getUserById = vi.fn();
  const deleteUser = vi.fn();

  beforeEach(() => {
    updateUserById.mockReset();
    getUserById.mockReset();
    deleteUser.mockReset();
    executeMock.mockReset();
    executeMock.mockResolvedValue([]);
    getUserById.mockResolvedValue({
      data: { user: { phone: null, phone_confirmed_at: null } },
      error: null,
    });
    vi.mocked(createSupabaseAdmin).mockReturnValue({
      auth: { admin: { updateUserById, getUserById, deleteUser } },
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

  it("skips update when phone is already confirmed on the target user", async () => {
    getUserById.mockResolvedValue({
      data: {
        user: {
          phone: "+919876543210",
          phone_confirmed_at: "2026-01-01T00:00:00Z",
        },
      },
      error: null,
    });

    const result = await syncPhoneToSupabaseAuth("user-1", "9876543210");

    expect(result.ok).toBe(true);
    expect(updateUserById).not.toHaveBeenCalled();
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

  it("maps empty Supabase error messages to a useful fallback", async () => {
    updateUserById.mockResolvedValue({
      error: { message: "{}" },
    });

    const result = await syncPhoneToSupabaseAuth("user-1", "9876543210");

    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/already be linked/i);
  });

  it("deletes orphan phone-only auth users before updating", async () => {
    executeMock.mockResolvedValue([
      { id: "orphan-1", email: null, profile_count: 0 },
    ]);
    deleteUser.mockResolvedValue({ error: null });
    updateUserById.mockResolvedValue({ error: null });

    const result = await syncPhoneToSupabaseAuth("user-1", "9876543210");

    expect(result.ok).toBe(true);
    expect(deleteUser).toHaveBeenCalledWith("orphan-1");
    expect(updateUserById).toHaveBeenCalledWith("user-1", {
      phone: "+919876543210",
      phone_confirm: true,
    });
  });

  it("refuses to reclaim a phone owned by another real account", async () => {
    executeMock.mockResolvedValue([
      { id: "other-user", email: "other@example.com", profile_count: 1 },
    ]);

    const result = await syncPhoneToSupabaseAuth("user-1", "9876543210");

    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/linked to another account/i);
    expect(deleteUser).not.toHaveBeenCalled();
    expect(updateUserById).not.toHaveBeenCalled();
  });
});
