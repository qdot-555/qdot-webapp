import { describe, expect, it } from "vitest";
import {
  buildResetPasswordPath,
  isPasswordResetPath,
  safeInternalPath,
} from "@/lib/auth/safe-redirect";

describe("safeInternalPath", () => {
  it("allows relative paths", () => {
    expect(safeInternalPath("/dashboard")).toBe("/dashboard");
    expect(safeInternalPath("/invite/abc?x=1")).toBe("/invite/abc?x=1");
  });

  it("rejects absolute and protocol-relative URLs", () => {
    expect(safeInternalPath("https://evil.com")).toBe("/dashboard");
    expect(safeInternalPath("//evil.com")).toBe("/dashboard");
    expect(safeInternalPath("\\evil")).toBe("/dashboard");
  });

  it("uses custom fallback", () => {
    expect(safeInternalPath(null, "")).toBe("");
    expect(safeInternalPath("https://x", "/login")).toBe("/login");
  });
});

describe("isPasswordResetPath", () => {
  it("matches reset-password with optional query", () => {
    expect(isPasswordResetPath("/reset-password")).toBe(true);
    expect(isPasswordResetPath("/reset-password?recovery=1")).toBe(true);
    expect(
      isPasswordResetPath("/reset-password?recovery=1&redirect=%2Finvite%2Fx")
    ).toBe(true);
    expect(isPasswordResetPath("/dashboard")).toBe(false);
  });
});

describe("buildResetPasswordPath", () => {
  it("always marks the recovery flow", () => {
    expect(buildResetPasswordPath(null)).toBe("/reset-password?recovery=1");
  });

  it("embeds a safe post-reset redirect", () => {
    expect(buildResetPasswordPath("/invite/token")).toBe(
      "/reset-password?recovery=1&redirect=%2Finvite%2Ftoken"
    );
  });

  it("ignores unsafe post-reset redirect", () => {
    expect(buildResetPasswordPath("https://evil.com")).toBe(
      "/reset-password?recovery=1"
    );
  });
});
