/**
 * Shared API error handler for route handlers.
 * Logs the error and returns a consistent JSON error response.
 */

import { NextResponse } from "next/server";
import { HTTP_STATUS } from "@/lib/constants";

export function handleApiError(e: unknown, defaultMessage: string): NextResponse {
  const message = e instanceof Error ? e.message : defaultMessage;
  console.error("[API Error]", e);
  return NextResponse.json(
    { ok: false, error: message },
    { status: HTTP_STATUS.INTERNAL_SERVER_ERROR }
  );
}
