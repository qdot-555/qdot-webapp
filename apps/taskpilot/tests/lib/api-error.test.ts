import { describe, expect, it } from "vitest";
import { z } from "zod";
import { sanitizeApiError } from "@/lib/api-error";

describe("sanitizeApiError", () => {
  it("uses a stable fallback instead of returning unexpected error details", () => {
    expect(
      sanitizeApiError(
        new Error('relation "private_users" does not exist'),
        "Request failed"
      )
    ).toBe("Request failed");
  });

  it("returns a safe validation issue for Zod errors", () => {
    const result = z.string().email().safeParse("invalid");
    if (result.success) throw new Error("Expected email validation to fail");

    expect(sanitizeApiError(result.error)).toBe("Invalid email address");
  });

  it("maps unique constraint errors to a stable conflict message", () => {
    expect(sanitizeApiError({ code: "23505" })).toBe(
      "A record with this identifier already exists."
    );
  });
});
