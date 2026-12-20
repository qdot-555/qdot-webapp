import { NextResponse } from "next/server";
import { ZodError } from "zod";

/**
 * Sanitizes errors returned by API routes to prevent internal database schemas,
 * table names, and constraint details from leaking to clients.
 */
export function sanitizeApiError(
  error: unknown,
  fallbackMessage = "An unexpected error occurred"
): string {
  if (error instanceof ZodError) {
    return error.issues[0]?.message ?? "Invalid request";
  }
  // Also finds the PostgreSQL error inside Drizzle's "Failed query: …" wrapper (its `cause`).
  if (isUniqueViolation(error)) {
    return "A record with this identifier already exists.";
  }
  return fallbackMessage;
}

/** The PostgreSQL error behind a (possibly wrapped) database error, if any. */
export function postgresErrorOf(error: unknown): { code?: string; constraint_name?: string; constraint?: string } | null {
  let e: unknown = error;
  for (let i = 0; i < 5 && e && typeof e === "object"; i++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) return e as { code?: string };
    e = (e as { cause?: unknown }).cause;
  }
  return null;
}

/** A unique-constraint violation, optionally on a given constraint or index. */
export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  const pg = postgresErrorOf(error);
  if (pg?.code !== "23505") return false;
  return !constraint || (pg.constraint_name ?? pg.constraint) === constraint;
}

/**
 * Standardized API error response handler.
 */
export function handleApiError(
  error: unknown,
  fallbackMessage = "An unexpected error occurred",
  status = 500
): NextResponse {
  if (!(error instanceof ZodError)) {
    console.error("[API Error]", error);
  }
  const message = sanitizeApiError(error, fallbackMessage);
  return NextResponse.json(
    { ok: false, error: message },
    { status: error instanceof ZodError ? 400 : status }
  );
}
