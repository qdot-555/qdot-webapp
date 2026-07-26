import { describe, expect, it } from "vitest";
import { mapGoogleError } from "@/lib/storage/adapters/google-drive/errors";

describe("mapGoogleError", () => {
  it("maps invalid_grant to auth / needs_reauth", () => {
    const err = mapGoogleError(401, "invalid_grant");
    expect(err.className).toBe("auth");
    expect(err.code).toBe("NEEDS_REAUTH");
    expect(err.provider).toBe("google_drive");
  });

  it("maps quota exceeded", () => {
    const err = mapGoogleError(403, "storageQuotaExceeded");
    expect(err.className).toBe("quota");
    expect(err.code).toBe("QUOTA_EXCEEDED");
  });

  it("maps 429 as transient", () => {
    const err = mapGoogleError(429, "rate limit");
    expect(err.className).toBe("transient");
    expect(err.code).toBe("RATE_LIMITED");
  });

  it("maps 404 folder missing", () => {
    const err = mapGoogleError(404, "not found");
    expect(err.className).toBe("validation");
    expect(err.code).toBe("NOT_FOUND");
  });
});
