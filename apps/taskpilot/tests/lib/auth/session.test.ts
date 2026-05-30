import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_SESSION_TTL_SECONDS,
  getSessionTtlSeconds,
  signSession,
  verifySession,
} from "@/lib/auth/session";

const VALID_SECRET = "a".repeat(48);

describe("auth/session", () => {
  let originalSecret: string | undefined;
  let originalTtl: string | undefined;

  beforeEach(() => {
    originalSecret = process.env.AUTH_SESSION_SECRET;
    originalTtl = process.env.AUTH_SESSION_TTL_SECONDS;
    process.env.AUTH_SESSION_SECRET = VALID_SECRET;
    delete process.env.AUTH_SESSION_TTL_SECONDS;
  });

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.AUTH_SESSION_SECRET;
    else process.env.AUTH_SESSION_SECRET = originalSecret;
    if (originalTtl === undefined) delete process.env.AUTH_SESSION_TTL_SECONDS;
    else process.env.AUTH_SESSION_TTL_SECONDS = originalTtl;
  });

  describe("getSessionTtlSeconds", () => {
    it("returns the default when env var is unset", () => {
      expect(getSessionTtlSeconds()).toBe(DEFAULT_SESSION_TTL_SECONDS);
    });

    it("uses a numeric override when provided", () => {
      process.env.AUTH_SESSION_TTL_SECONDS = "120";
      expect(getSessionTtlSeconds()).toBe(120);
    });

    it("falls back to default for invalid values", () => {
      process.env.AUTH_SESSION_TTL_SECONDS = "not-a-number";
      expect(getSessionTtlSeconds()).toBe(DEFAULT_SESSION_TTL_SECONDS);
    });
  });

  describe("signSession", () => {
    it("throws when secret is missing", async () => {
      delete process.env.AUTH_SESSION_SECRET;
      await expect(
        signSession({ userId: "u1", email: "a@b.com" })
      ).rejects.toThrow(/AUTH_SESSION_SECRET/);
    });

    it("throws when secret is too short", async () => {
      process.env.AUTH_SESSION_SECRET = "short";
      await expect(
        signSession({ userId: "u1", email: "a@b.com" })
      ).rejects.toThrow(/AUTH_SESSION_SECRET/);
    });

    it("requires userId and email", async () => {
      await expect(
        signSession({ userId: "", email: "a@b.com" })
      ).rejects.toThrow();
      await expect(
        signSession({ userId: "u1", email: "" })
      ).rejects.toThrow();
    });

    it("produces a token in `payload.signature` format", async () => {
      const token = await signSession({
        userId: "u1",
        email: "a@b.com",
      });
      expect(token.split(".")).toHaveLength(2);
    });
  });

  describe("verifySession round-trip", () => {
    it("verifies a freshly issued token", async () => {
      const token = await signSession({
        userId: "user-123",
        email: "user@example.com",
        phoneNumber: "+919876543210",
      });
      const payload = await verifySession(token);
      expect(payload).not.toBeNull();
      expect(payload?.userId).toBe("user-123");
      expect(payload?.email).toBe("user@example.com");
      expect(payload?.phoneNumber).toBe("+919876543210");
      expect(payload?.iat).toBeTypeOf("number");
      expect(payload?.exp).toBeGreaterThan(payload!.iat);
    });

    it("returns null for null/empty/garbage tokens", async () => {
      expect(await verifySession(null)).toBeNull();
      expect(await verifySession(undefined)).toBeNull();
      expect(await verifySession("")).toBeNull();
      expect(await verifySession("not-a-token")).toBeNull();
      expect(await verifySession("only.")).toBeNull();
      expect(await verifySession(".onlyend")).toBeNull();
    });

    it("returns null when the signature is tampered with", async () => {
      const token = await signSession({
        userId: "u1",
        email: "a@b.com",
      });
      const [payload, sig] = token.split(".");
      const tampered = `${payload}.${sig.slice(0, -2)}aa`;
      expect(await verifySession(tampered)).toBeNull();
    });

    it("returns null when the payload is tampered with", async () => {
      const token = await signSession({
        userId: "u1",
        email: "a@b.com",
      });
      const [payload, sig] = token.split(".");
      const altered = `${payload}AAAA.${sig}`;
      expect(await verifySession(altered)).toBeNull();
    });

    it("returns null for an expired token", async () => {
      const token = await signSession({ userId: "u1", email: "a@b.com" }, -1);
      expect(await verifySession(token)).toBeNull();
    });

    it("returns null when verifying with a different secret", async () => {
      const token = await signSession({ userId: "u1", email: "a@b.com" });
      process.env.AUTH_SESSION_SECRET = "b".repeat(48);
      expect(await verifySession(token)).toBeNull();
    });
  });
});
