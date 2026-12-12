import { NextResponse } from "next/server";
import {
  rateLimit,
  rateLimitHeaders,
  type RateLimitOptions,
} from "@/lib/auth/rate-limit";
import { isOrgChatEnabled } from "./feature-flag";

const WRITE_RATE: RateLimitOptions = { limit: 40, windowMs: 60_000 };
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MAX_SEARCH_QUERY = 200;

export function isUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

export async function rateLimitChatWrite(userId: string, action: string) {
  const limited = await rateLimit(`chat:${action}:${userId}`, WRITE_RATE);
  if (limited.ok) return null;
  return NextResponse.json(
    { ok: false, error: "Too many requests" },
    { status: 429, headers: rateLimitHeaders(limited, WRITE_RATE.limit) }
  );
}

/** 404 (not 403) so a disabled flag does not advertise the API. */
export function orgChatDisabledResponse() {
  return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
}

export function requireOrgChat() {
  if (!isOrgChatEnabled()) return orgChatDisabledResponse();
  return null;
}
