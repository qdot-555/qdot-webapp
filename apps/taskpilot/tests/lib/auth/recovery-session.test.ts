/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { establishRecoverySession } from "@/lib/auth/recovery-session";

describe("establishRecoverySession", () => {
  beforeEach(() => {
    window.history.replaceState({}, "", "/reset-password?recovery=1");
  });

  afterEach(() => {
    window.history.replaceState({}, "", "/");
    vi.restoreAllMocks();
  });

  it("sets session from implicit hash tokens", async () => {
    window.history.replaceState(
      {},
      "",
      "/reset-password?recovery=1#access_token=at&refresh_token=rt&type=recovery"
    );

    const setSession = vi.fn().mockResolvedValue({ error: null });
    const getUser = vi.fn();
    const supabase = {
      auth: { setSession, exchangeCodeForSession: vi.fn(), getUser },
    };

    const result = await establishRecoverySession(supabase as never);

    expect(result).toEqual({ ok: true });
    expect(setSession).toHaveBeenCalledWith({
      access_token: "at",
      refresh_token: "rt",
    });
  });

  it("sets session from tokens in the query string", async () => {
    window.history.replaceState(
      {},
      "",
      "/reset-password?recovery=1&access_token=at&refresh_token=rt&type=recovery"
    );

    const setSession = vi.fn().mockResolvedValue({ error: null });
    const supabase = {
      auth: {
        setSession,
        exchangeCodeForSession: vi.fn(),
        getUser: vi.fn(),
      },
    };

    const result = await establishRecoverySession(supabase as never);

    expect(result).toEqual({ ok: true });
    expect(setSession).toHaveBeenCalledWith({
      access_token: "at",
      refresh_token: "rt",
    });
  });

  it("rejects legacy PKCE code links", async () => {
    window.history.replaceState(
      {},
      "",
      "/reset-password?recovery=1&code=abc123"
    );

    const supabase = {
      auth: {
        setSession: vi.fn(),
        exchangeCodeForSession: vi.fn(),
        getUser: vi.fn(),
      },
    };

    const result = await establishRecoverySession(supabase as never);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/older request|new password reset/i);
    }
  });

  it("falls back to an existing session", async () => {
    window.history.replaceState({}, "", "/reset-password?recovery=1");

    const getUser = vi.fn().mockResolvedValue({
      data: { user: { id: "u1" } },
    });
    const supabase = {
      auth: {
        setSession: vi.fn(),
        exchangeCodeForSession: vi.fn(),
        getUser,
      },
    };

    const result = await establishRecoverySession(supabase as never);

    expect(result).toEqual({ ok: true });
  });

  it("returns invalid when no tokens or session", async () => {
    window.history.replaceState({}, "", "/reset-password?recovery=1");

    const getUser = vi.fn().mockResolvedValue({ data: { user: null } });
    const supabase = {
      auth: {
        setSession: vi.fn(),
        exchangeCodeForSession: vi.fn(),
        getUser,
      },
    };

    const result = await establishRecoverySession(supabase as never);

    expect(result.ok).toBe(false);
  });
});
