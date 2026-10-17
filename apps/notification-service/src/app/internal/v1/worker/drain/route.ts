import { NextRequest, NextResponse } from "next/server";
import { assertDrainAuth } from "@/lib/auth";
import { drainOutbox } from "@/lib/deliver";

export const runtime = "nodejs";

/**
 * POST /internal/v1/worker/drain
 * Cron / ops endpoint to process pending Web Push outbox jobs.
 * Auth: Bearer NOTIFICATION_SERVICE_TOKEN or (when set) CRON_SECRET.
 */
export async function POST(req: NextRequest) {
  if (!assertDrainAuth(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await drainOutbox(50);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("[notify] drain failed:", err);
    return NextResponse.json(
      { ok: false, error: "Drain failed" },
      { status: 500 }
    );
  }
}

/** GET for Vercel cron (sends GET by default on some setups). */
export async function GET(req: NextRequest) {
  return POST(req);
}
