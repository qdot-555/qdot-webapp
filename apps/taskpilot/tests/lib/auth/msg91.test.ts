import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { verifyMsg91AccessToken } from "@/lib/auth/msg91";

describe("auth/msg91 verifyMsg91AccessToken", () => {
  let originalKey: string | undefined;
  let fetchSpy: ReturnType<typeof vi.spyOn> | null = null;

  beforeEach(() => {
    originalKey = process.env.MSG91_AUTH_KEY;
    process.env.MSG91_AUTH_KEY = "test-authkey";
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.MSG91_AUTH_KEY;
    else process.env.MSG91_AUTH_KEY = originalKey;
    if (fetchSpy) {
      fetchSpy.mockRestore();
      fetchSpy = null;
    }
  });

  it("returns ok=false when the auth key is missing", async () => {
    delete process.env.MSG91_AUTH_KEY;
    const result = await verifyMsg91AccessToken("token");
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/auth key/i);
  });

  it("returns ok=false when accessToken is empty", async () => {
    const result = await verifyMsg91AccessToken("");
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/missing access token/i);
  });

  it("returns ok=true on a successful provider response", async () => {
    fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(
          JSON.stringify({
            type: "success",
            message: "verified",
            data: { identifier: "919876543210" },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );
    const result = await verifyMsg91AccessToken("jwt-token");
    expect(result.ok).toBe(true);
    expect(result.identifier).toBe("919876543210");
    expect(result.message).toBe("verified");
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining("verifyAccessToken"),
      expect.objectContaining({ method: "POST" })
    );
  });

  it("returns ok=false when the provider returns an error envelope", async () => {
    fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(
          JSON.stringify({ type: "error", message: "Invalid token" }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );
    const result = await verifyMsg91AccessToken("jwt-token");
    expect(result.ok).toBe(false);
    expect(result.message).toBe("Invalid token");
  });

  it("returns ok=false on non-2xx HTTP response", async () => {
    fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ message: "Unauthorized" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        })
      );
    const result = await verifyMsg91AccessToken("jwt-token");
    expect(result.ok).toBe(false);
    expect(result.message).toBe("Unauthorized");
  });

  it("returns ok=false on network failure", async () => {
    fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("boom"));
    const result = await verifyMsg91AccessToken("jwt-token");
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/network/i);
  });
});
