import { NextResponse } from "next/server";

/**
 * Sanitizes errors returned by API routes to prevent internal database schemas,
 * table names, and constraint details from leaking to clients.
 */
export function sanitizeApiError(
  error: unknown,
  fallbackMessage = "An unexpected error occurred"
): string {
  if (!error) return fallbackMessage;

  // Log raw details server-side for troubleshooting & Sentry capture
  console.error("[API Error]", error);

  if (typeof error === "string") {
    if (
      error.includes("relation \"") ||
      error.includes("syntax error") ||
      error.includes("violates")
    ) {
      return fallbackMessage;
    }
    return error;
  }

  if (error instanceof Error) {
    const msg = error.message;
    if (
      msg.includes("relation \"") ||
      msg.includes("column \"") ||
      msg.includes("syntax error at or near") ||
      msg.includes("violates foreign key constraint")
    ) {
      return fallbackMessage;
    }
    if (msg.includes("duplicate key value violates unique constraint")) {
      return "A record with this identifier already exists.";
    }
    return msg;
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
  const message = sanitizeApiError(error, fallbackMessage);
  return NextResponse.json({ ok: false, error: message }, { status });
}
