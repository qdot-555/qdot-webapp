import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

function bearerToken(req: NextRequest): string | null {
  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match?.[1]) return null;
  return match[1].trim();
}

/** Require Authorization: Bearer <NOTIFICATION_SERVICE_TOKEN>. */
export function assertServiceAuth(req: NextRequest): boolean {
  const expected = process.env.NOTIFICATION_SERVICE_TOKEN?.trim();
  if (!expected) {
    console.error("[notify] NOTIFICATION_SERVICE_TOKEN is not configured");
    return false;
  }
  const provided = bearerToken(req);
  if (!provided) return false;
  return safeEqual(provided, expected);
}

/**
 * Drain / cron auth: accept either the service token or Vercel CRON_SECRET
 * (when CRON_SECRET is set). Other internal routes must use assertServiceAuth.
 */
export function assertDrainAuth(req: NextRequest): boolean {
  const serviceToken = process.env.NOTIFICATION_SERVICE_TOKEN?.trim();
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!serviceToken && !cronSecret) {
    console.error(
      "[notify] NOTIFICATION_SERVICE_TOKEN and CRON_SECRET are not configured"
    );
    return false;
  }

  const provided = bearerToken(req);
  if (!provided) return false;

  if (serviceToken && safeEqual(provided, serviceToken)) return true;
  if (cronSecret && safeEqual(provided, cronSecret)) return true;
  return false;
}
