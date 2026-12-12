import { timingSafeEqual } from "node:crypto";
import { NextRequest } from "next/server";

function safeEqual(a: string, b: string): boolean {
  const aBytes = Buffer.from(a);
  const bBytes = Buffer.from(b);
  return aBytes.length === bBytes.length && timingSafeEqual(aBytes, bBytes);
}

/**
 * Validates that an incoming cron request is authorized.
 *
 * In production:
 *   Requires `Authorization: Bearer <CRON_SECRET>`.
 *   Header spoofing (User-Agent) and query-param bypasses (?test=1) are strictly rejected.
 *
 * In development / test:
 *   Allows ?test=1 for developer testing when NODE_ENV !== "production".
 */
export function isCronAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";

  if (secret) {
    return safeEqual(auth, `Bearer ${secret}`);
  }

  // In non-production environments, allow ?test=1 for developer testing
  if (process.env.NODE_ENV !== "production") {
    return req.nextUrl.searchParams.get("test") === "1";
  }

  // Production missing CRON_SECRET must fail closed
  console.error("[Cron Auth] CRON_SECRET is not configured in environment.");
  return false;
}
