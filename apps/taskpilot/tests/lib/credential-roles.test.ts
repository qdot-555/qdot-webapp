import { describe, expect, it } from "vitest";
import { canManageCredentials, canViewCredentials } from "@/lib/auth/roles";

describe("credential role helpers", () => {
  it("allows owner, admin, and member to view customer-linked credentials", () => {
    expect(canViewCredentials("owner")).toBe(true);
    expect(canViewCredentials("admin")).toBe(true);
    expect(canViewCredentials("member")).toBe(true);
  });

  it("denies viewer, collaborator, and missing roles from viewing credentials", () => {
    expect(canViewCredentials("viewer")).toBe(false);
    expect(canViewCredentials("collaborator")).toBe(false);
    expect(canViewCredentials(null)).toBe(false);
    expect(canViewCredentials(undefined)).toBe(false);
  });

  it("allows only owner and admin to manage credentials", () => {
    expect(canManageCredentials("owner")).toBe(true);
    expect(canManageCredentials("admin")).toBe(true);
    expect(canManageCredentials("member")).toBe(false);
    expect(canManageCredentials("viewer")).toBe(false);
    expect(canManageCredentials("collaborator")).toBe(false);
    expect(canManageCredentials(null)).toBe(false);
    expect(canManageCredentials(undefined)).toBe(false);
  });
});
