/**
 * Invitation Token Utilities
 * 
 * Handles secure token generation and validation for organization invitations.
 * Uses cryptographically secure random bytes for token generation.
 */

import { randomBytes } from "crypto";

// ============================================================================
// CONSTANTS
// ============================================================================

/**
 * Default invitation expiration time in days
 */
export const INVITATION_EXPIRY_DAYS = 7;

/** Minimum days from now when extending or resending an invitation */
export const MIN_INVITATION_EXPIRY_DAYS = 1;

/** Maximum days from now when creating, extending, or resending an invitation */
export const MAX_INVITATION_EXPIRY_DAYS = 30;

/**
 * Token byte length (32 bytes = 256 bits of entropy)
 */
const TOKEN_BYTE_LENGTH = 32;

/**
 * Maximum invitations per organization per hour (rate limiting)
 */
export const MAX_INVITATIONS_PER_ORG_PER_HOUR = 10;

// ============================================================================
// TOKEN GENERATION
// ============================================================================

/**
 * Generates a cryptographically secure invitation token.
 * Uses base64url encoding for URL safety.
 * 
 * @returns A 43-character base64url encoded token
 * 
 * @example
 * const token = generateInvitationToken();
 * // Returns something like: "dGhpcyBpcyBhIHNlY3VyZSB0b2tlbiB3aXRoIDMyIGJ5dGVz"
 */
export function generateInvitationToken(): string {
  // Generate 32 bytes (256 bits) of cryptographically secure random data
  const buffer = randomBytes(TOKEN_BYTE_LENGTH);
  
  // Encode as base64url for URL safety (no +, /, or = characters)
  return buffer.toString("base64url");
}

/**
 * Validates that a token string has the correct format.
 * Does NOT validate if the token exists in the database.
 * 
 * @param token - The token string to validate
 * @returns True if the token has a valid format
 */
export function isValidTokenFormat(token: string): boolean {
  if (!token || typeof token !== "string") {
    return false;
  }
  
  // Base64url tokens should be 43 characters (32 bytes base64url encoded)
  // Allow some variance for different implementations
  if (token.length < 32 || token.length > 64) {
    return false;
  }
  
  // Base64url characters only (A-Z, a-z, 0-9, -, _)
  const base64urlRegex = /^[A-Za-z0-9_-]+$/;
  return base64urlRegex.test(token);
}

// ============================================================================
// EXPIRATION UTILITIES
// ============================================================================

/**
 * Calculates the expiration date for a new invitation.
 * 
 * @param daysFromNow - Number of days until expiration (default: 7)
 * @returns Date object representing the expiration time
 */
export function calculateExpirationDate(daysFromNow: number = INVITATION_EXPIRY_DAYS): Date {
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + daysFromNow);
  return expiresAt;
}

/**
 * Checks if an invitation has expired based on its expiration date.
 * 
 * @param expiresAt - The expiration date of the invitation
 * @returns True if the invitation has expired
 */
export function isInvitationExpired(expiresAt: Date): boolean {
  return new Date() > expiresAt;
}

/**
 * Gets the remaining time until an invitation expires.
 * 
 * @param expiresAt - The expiration date of the invitation
 * @returns Object with days, hours, minutes remaining (or null if expired)
 */
export function getTimeUntilExpiration(expiresAt: Date): {
  days: number;
  hours: number;
  minutes: number;
  expired: boolean;
} | null {
  const now = new Date();
  const diff = expiresAt.getTime() - now.getTime();
  
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, expired: true };
  }
  
  const minutes = Math.floor((diff / 1000 / 60) % 60);
  const hours = Math.floor((diff / 1000 / 60 / 60) % 24);
  const days = Math.floor(diff / 1000 / 60 / 60 / 24);
  
  return { days, hours, minutes, expired: false };
}

// ============================================================================
// URL GENERATION
// ============================================================================

/**
 * Gets the application base URL, with support for Vercel deployments.
 *
 * Priority:
 * 1. Explicit NEXT_PUBLIC_APP_URL environment variable
 * 2. Vercel production URL (VERCEL_PROJECT_PRODUCTION_URL)
 * 3. Vercel deployment URL (VERCEL_URL) for preview deployments
 * 4. Fallback to localhost for local development
 *
 * @returns The base URL of the application
 */
export function getAppBaseUrl(): string {
  // Explicit app URL takes highest priority
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL;
  }

  // Vercel production URL (set automatically by Vercel)
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }

  // Vercel deployment URL (for preview deployments)
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }

  // Fallback for local development
  return "http://localhost:3000";
}

/**
 * Generates the full invitation URL for a given token.
 *
 * @param token - The invitation token
 * @param baseUrl - The base URL of the application (optional, auto-detected if not provided)
 * @returns The full invitation URL
 */
export function generateInvitationUrl(token: string, baseUrl?: string): string {
  const base = baseUrl || getAppBaseUrl();
  return `${base}/invite/${token}`;
}

// ============================================================================
// VALIDATION TYPES
// ============================================================================

/**
 * Result of validating an invitation token
 */
export interface TokenValidationResult {
  valid: boolean;
  error?: "invalid_format" | "expired" | "not_found" | "already_used" | "revoked";
  message?: string;
}

/**
 * Validates a token format and returns a structured result.
 * Note: This only validates format, not database existence.
 * 
 * @param token - The token to validate
 * @returns Validation result object
 */
export function validateTokenFormat(token: string): TokenValidationResult {
  if (!token) {
    return {
      valid: false,
      error: "invalid_format",
      message: "Invitation token is required",
    };
  }
  
  if (!isValidTokenFormat(token)) {
    return {
      valid: false,
      error: "invalid_format",
      message: "Invalid invitation token format",
    };
  }
  
  return { valid: true };
}

// ============================================================================
// EMAIL VALIDATION FOR INVITATIONS
// ============================================================================

/**
 * Validates an email address for invitation purposes.
 * 
 * @param email - The email to validate
 * @returns Object with valid flag and optional error message
 */
export function validateInvitationEmail(email: string): { valid: boolean; message?: string } {
  if (!email || typeof email !== "string") {
    return { valid: false, message: "Email is required" };
  }
  
  const trimmed = email.trim().toLowerCase();
  
  if (!trimmed) {
    return { valid: false, message: "Email is required" };
  }
  
  // Basic email regex
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(trimmed)) {
    return { valid: false, message: "Invalid email format" };
  }
  
  // Check reasonable length
  if (trimmed.length > 254) {
    return { valid: false, message: "Email is too long" };
  }
  
  return { valid: true };
}

// ============================================================================
// INVITATION STATUS HELPERS
// ============================================================================

export type InvitationStatus = "pending" | "accepted" | "declined" | "expired" | "revoked";

/**
 * Checks if an invitation can still be accepted.
 * 
 * @param status - Current invitation status
 * @param expiresAt - Expiration date
 * @returns True if the invitation can be accepted
 */
export function canAcceptInvitation(status: InvitationStatus, expiresAt: Date): boolean {
  if (status !== "pending") {
    return false;
  }
  return !isInvitationExpired(expiresAt);
}

/**
 * Checks if an invitation can be revoked by an admin.
 * 
 * @param status - Current invitation status
 * @returns True if the invitation can be revoked
 */
export function canRevokeInvitation(status: InvitationStatus): boolean {
  // Can only revoke pending invitations (including time-expired pending)
  return status === "pending";
}

/**
 * Gets the effective status of an invitation, considering expiration.
 * 
 * @param status - Stored status in database
 * @param expiresAt - Expiration date
 * @returns The effective status (may change pending to expired)
 */
export function getEffectiveInvitationStatus(
  status: InvitationStatus,
  expiresAt: Date
): InvitationStatus {
  if (status === "pending" && isInvitationExpired(expiresAt)) {
    return "expired";
  }
  return status;
}

/**
 * Admins can extend expiry while the invite is still pending in the database,
 * including when the current expiresAt is in the past.
 */
export function canExtendInvitation(status: InvitationStatus): boolean {
  return status === "pending";
}

/**
 * Admins can resend when the invite is effectively expired.
 */
export function canResendInvitation(status: InvitationStatus, expiresAt: Date): boolean {
  return getEffectiveInvitationStatus(status, expiresAt) === "expired";
}

export function canArchiveInvitation(status: InvitationStatus, archivedAt: Date | null | undefined): boolean {
  if (archivedAt) return false;
  return status === "pending" || status === "expired";
}

export function canUnarchiveInvitation(archivedAt: Date | null | undefined): boolean {
  return archivedAt != null;
}

