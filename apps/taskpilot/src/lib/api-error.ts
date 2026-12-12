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
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "23505"
  ) {
    return "A record with this identifier already exists.";
  }
  return fallbackMessage;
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
