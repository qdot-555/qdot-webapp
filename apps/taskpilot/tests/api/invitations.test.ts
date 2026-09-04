import { describe, it, expect } from "vitest";
import {
  canExtendInvitation,
  canResendInvitation,
  canArchiveInvitation,
  canUnarchiveInvitation,
  getEffectiveInvitationStatus,
  calculateExpirationDate,
  MIN_INVITATION_EXPIRY_DAYS,
  MAX_INVITATION_EXPIRY_DAYS,
} from "@/lib/invitation-tokens";

/**
 * Invitation System Tests
 * 
 * Tests for the invitation token utilities and invitation flow validation.
 */
describe("Invitation System", () => {
  describe("Token Generation", () => {
    const generateToken = (): string => {
      // Simulate base64url token generation (32 bytes = ~43 chars)
      const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
      let token = "";
      for (let i = 0; i < 43; i++) {
        token += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      return token;
    };

    it("generates tokens of correct length", () => {
      const token = generateToken();
      expect(token.length).toBeGreaterThanOrEqual(32);
      expect(token.length).toBeLessThanOrEqual(64);
    });

    it("generates unique tokens", () => {
      const tokens = new Set<string>();
      for (let i = 0; i < 100; i++) {
        tokens.add(generateToken());
      }
      expect(tokens.size).toBe(100);
    });

    it("generates URL-safe tokens (base64url)", () => {
      const token = generateToken();
      // Base64url only contains A-Z, a-z, 0-9, -, _
      expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    });
  });

  describe("Token Format Validation", () => {
    const isValidTokenFormat = (token: string | null): boolean => {
      if (!token || typeof token !== "string") return false;
      if (token.length < 32 || token.length > 64) return false;
      return /^[A-Za-z0-9_-]+$/.test(token);
    };

    it("accepts valid base64url tokens", () => {
      expect(isValidTokenFormat("dGhpcyBpcyBhIHNlY3VyZSB0b2tlbiB3aXRoIDMyIGJ5dGVz")).toBe(true);
      expect(isValidTokenFormat("abcdefghijklmnopqrstuvwxyz123456")).toBe(true);
    });

    it("rejects null or empty tokens", () => {
      expect(isValidTokenFormat(null)).toBe(false);
      expect(isValidTokenFormat("")).toBe(false);
    });

    it("rejects tokens with invalid characters", () => {
      expect(isValidTokenFormat("token+with/invalid=chars")).toBe(false);
      expect(isValidTokenFormat("token with spaces")).toBe(false);
    });

    it("rejects tokens that are too short", () => {
      expect(isValidTokenFormat("short")).toBe(false);
      expect(isValidTokenFormat("a".repeat(31))).toBe(false);
    });

    it("rejects tokens that are too long", () => {
      expect(isValidTokenFormat("a".repeat(65))).toBe(false);
    });
  });

  describe("Invitation Expiration", () => {
    const INVITATION_EXPIRY_DAYS = 7;

    const calculateExpirationDate = (daysFromNow: number = INVITATION_EXPIRY_DAYS): Date => {
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + daysFromNow);
      return expiresAt;
    };

    const isExpired = (expiresAt: Date): boolean => {
      return new Date() > expiresAt;
    };

    it("defaults to 7 days expiration", () => {
      const expiresAt = calculateExpirationDate();
      const expectedDays = Math.ceil((expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
      expect(expectedDays).toBe(7);
    });

    it("allows custom expiration days", () => {
      const expiresAt = calculateExpirationDate(14);
      const expectedDays = Math.ceil((expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
      expect(expectedDays).toBe(14);
    });

    it("correctly identifies non-expired invitations", () => {
      const futureDate = new Date(Date.now() + 1000 * 60 * 60 * 24); // 1 day ahead
      expect(isExpired(futureDate)).toBe(false);
    });

    it("correctly identifies expired invitations", () => {
      const pastDate = new Date(Date.now() - 1000 * 60 * 60); // 1 hour ago
      expect(isExpired(pastDate)).toBe(true);
    });
  });

  describe("Invitation Status", () => {
    type InvitationStatus = "pending" | "accepted" | "declined" | "expired" | "revoked";

    const canAccept = (status: InvitationStatus, isExpired: boolean): boolean => {
      if (status !== "pending") return false;
      return !isExpired;
    };

    const canRevoke = (status: InvitationStatus): boolean => {
      return status === "pending";
    };

    const getEffectiveStatus = (status: InvitationStatus, isExpired: boolean): InvitationStatus => {
      if (status === "pending" && isExpired) return "expired";
      return status;
    };

    it("allows accepting pending non-expired invitations", () => {
      expect(canAccept("pending", false)).toBe(true);
    });

    it("prevents accepting expired invitations", () => {
      expect(canAccept("pending", true)).toBe(false);
    });

    it("prevents accepting already accepted invitations", () => {
      expect(canAccept("accepted", false)).toBe(false);
    });

    it("prevents accepting declined invitations", () => {
      expect(canAccept("declined", false)).toBe(false);
    });

    it("prevents accepting revoked invitations", () => {
      expect(canAccept("revoked", false)).toBe(false);
    });

    it("allows revoking pending invitations", () => {
      expect(canRevoke("pending")).toBe(true);
    });

    it("prevents revoking accepted invitations", () => {
      expect(canRevoke("accepted")).toBe(false);
    });

    it("returns expired for pending expired invitations", () => {
      expect(getEffectiveStatus("pending", true)).toBe("expired");
    });

    it("returns original status for non-pending", () => {
      expect(getEffectiveStatus("accepted", true)).toBe("accepted");
      expect(getEffectiveStatus("declined", false)).toBe("declined");
    });
  });

  describe("Email Validation for Invitations", () => {
    const validateEmail = (email: string | null): { valid: boolean; message?: string } => {
      if (!email || typeof email !== "string") {
        return { valid: false, message: "Email is required" };
      }
      const trimmed = email.trim().toLowerCase();
      if (!trimmed) {
        return { valid: false, message: "Email is required" };
      }
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(trimmed)) {
        return { valid: false, message: "Invalid email format" };
      }
      if (trimmed.length > 254) {
        return { valid: false, message: "Email is too long" };
      }
      return { valid: true };
    };

    it("accepts valid email addresses", () => {
      expect(validateEmail("user@example.com").valid).toBe(true);
      expect(validateEmail("test.user@company.org").valid).toBe(true);
    });

    it("rejects empty or null emails", () => {
      expect(validateEmail(null).valid).toBe(false);
      expect(validateEmail("").valid).toBe(false);
      expect(validateEmail("   ").valid).toBe(false);
    });

    it("rejects invalid email formats", () => {
      expect(validateEmail("notanemail").valid).toBe(false);
      expect(validateEmail("missing@domain").valid).toBe(false);
      expect(validateEmail("@nodomain.com").valid).toBe(false);
    });

    it("rejects overly long emails", () => {
      const longEmail = "a".repeat(250) + "@test.com";
      expect(validateEmail(longEmail).valid).toBe(false);
    });
  });

  describe("Invitation URL Generation", () => {
    const generateUrl = (token: string, baseUrl: string = "http://localhost:3000"): string => {
      return `${baseUrl}/invite/${token}`;
    };

    it("generates correct invitation URL", () => {
      const url = generateUrl("abc123token");
      expect(url).toBe("http://localhost:3000/invite/abc123token");
    });

    it("uses custom base URL when provided", () => {
      const url = generateUrl("abc123token", "https://taskpilot.app");
      expect(url).toBe("https://taskpilot.app/invite/abc123token");
    });
  });

  describe("Invitation Role Validation", () => {
    const validRoles = ["admin", "member", "viewer"] as const;
    type InvitationRole = typeof validRoles[number];

    const isValidRole = (role: string): role is InvitationRole => {
      return validRoles.includes(role as InvitationRole);
    };

    it("accepts valid invitation roles", () => {
      expect(isValidRole("admin")).toBe(true);
      expect(isValidRole("member")).toBe(true);
      expect(isValidRole("viewer")).toBe(true);
    });

    it("rejects owner role for invitations", () => {
      expect(isValidRole("owner")).toBe(false);
    });

    it("rejects invalid roles", () => {
      expect(isValidRole("superadmin")).toBe(false);
      expect(isValidRole("guest")).toBe(false);
    });
  });

  describe("Rate Limiting", () => {
    const MAX_INVITATIONS_PER_ORG_PER_HOUR = 10;

    const isRateLimited = (recentCount: number): boolean => {
      return recentCount >= MAX_INVITATIONS_PER_ORG_PER_HOUR;
    };

    it("allows invitations under the limit", () => {
      expect(isRateLimited(0)).toBe(false);
      expect(isRateLimited(9)).toBe(false);
    });

    it("blocks invitations at the limit", () => {
      expect(isRateLimited(10)).toBe(true);
    });

    it("blocks invitations over the limit", () => {
      expect(isRateLimited(15)).toBe(true);
    });
  });
});

describe("Invitation extend and resend rules", () => {
  it("allows extending pending invitations", () => {
    expect(canExtendInvitation("pending")).toBe(true);
  });

  it("rejects extending accepted or revoked invitations", () => {
    expect(canExtendInvitation("accepted")).toBe(false);
    expect(canExtendInvitation("revoked")).toBe(false);
    expect(canExtendInvitation("declined")).toBe(false);
  });

  it("allows resending time-expired pending invitations", () => {
    const past = new Date(Date.now() - 60_000);
    expect(canResendInvitation("pending", past)).toBe(true);
    expect(getEffectiveInvitationStatus("pending", past)).toBe("expired");
  });

  it("allows resending stored expired invitations", () => {
    expect(canResendInvitation("expired", new Date())).toBe(true);
  });

  it("rejects resending invitations that are still valid", () => {
    const future = new Date(Date.now() + 86_400_000);
    expect(canResendInvitation("pending", future)).toBe(false);
  });

  it("rejects resending accepted invitations", () => {
    const past = new Date(Date.now() - 60_000);
    expect(canResendInvitation("accepted", past)).toBe(false);
  });

  it("calculates expiration within allowed bounds helpers", () => {
    const expires = calculateExpirationDate(14);
    const days = Math.ceil((expires.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    expect(days).toBe(14);
    expect(MIN_INVITATION_EXPIRY_DAYS).toBe(1);
    expect(MAX_INVITATION_EXPIRY_DAYS).toBe(30);
  });
});

describe("Invitation archive rules", () => {
  it("allows archiving pending invitations that are not already archived", () => {
    expect(canArchiveInvitation("pending", null)).toBe(true);
    expect(canArchiveInvitation("expired", null)).toBe(true);
  });

  it("rejects archiving accepted invitations (they are archived on accept)", () => {
    expect(canArchiveInvitation("accepted", null)).toBe(false);
  });

  it("rejects archiving an already archived invitation", () => {
    expect(canArchiveInvitation("pending", new Date())).toBe(false);
  });

  it("allows unarchiving when archivedAt is set", () => {
    expect(canUnarchiveInvitation(new Date())).toBe(true);
    expect(canUnarchiveInvitation(null)).toBe(false);
  });
});

