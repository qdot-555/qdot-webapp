import { describe, expect, it } from "vitest";
import { z } from "zod";
import { isUniqueViolation, sanitizeApiError } from "@/lib/api-error";

const wrapped = (cause: object) =>
  Object.assign(new Error('Failed query: update "profiles" set "phone_number" = $1 params: 911234567891'), { cause });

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

  // Drizzle wraps database errors as "Failed query: <sql> params: <values>" with the PostgreSQL
  // error as `cause`: the query and its values (a profile's phone, PAN, bank details) never reach users.
  it("never returns a wrapped query or its values", () => {
    expect(sanitizeApiError(wrapped({ code: "23502" }), "Failed to update profile")).toBe("Failed to update profile");
  });

  it("says a wrapped unique violation already exists, without details", () => {
    expect(sanitizeApiError(wrapped({ code: "23505", constraint_name: "idx_profiles_phone_digits_unique" }))).toBe(
      "A record with this identifier already exists."
    );
  });
});

describe("isUniqueViolation", () => {
  it("finds the PostgreSQL error inside the wrapper and checks the constraint", () => {
    const e = wrapped({ code: "23505", constraint_name: "idx_profiles_phone_digits_unique" });
    expect(isUniqueViolation(e)).toBe(true);
    expect(isUniqueViolation(e, "idx_profiles_phone_digits_unique")).toBe(true);
    expect(isUniqueViolation(e, "other_index")).toBe(false);
    expect(isUniqueViolation(new Error("x"))).toBe(false);
  });
});

