import { NextRequest, NextResponse } from "next/server";
import { after } from "next/server";
import { assertServiceAuth } from "@/lib/auth";
import { db } from "@/db/store";
import { drainOutbox } from "@/lib/deliver";
import { persistNotificationIntents } from "@/lib/accept-notifications";
import { NotifyBatchSchema } from "@/lib/accept-schema";
import { resolveHref } from "@/lib/payload";

export const runtime = "nodejs";

/**
 * POST /internal/v1/notifications
 * Accept notify intents, persist inbox rows + outbox jobs, return 202.
 */
export async function POST(req: NextRequest) {
  if (!assertServiceAuth(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = NotifyBatchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const prepared = parsed.data.notifications.map((n) => {
      const meta = { ...(n.meta ?? {}) };
      if (typeof meta.href !== "string" || !meta.href) {
        meta.href = resolveHref({ meta });
      }
      if (n.orgId) meta.orgId = n.orgId;
      if (n.dedupeKey) meta.dedupeKey = n.dedupeKey;
      if (n.recipientKind) meta.recipientKind = n.recipientKind;
      return { ...n, meta };
    });

    // Inbox + outbox must commit together so a failed outbox insert
    // cannot leave undeliverable orphan notifications.
    const inserted = await db.transaction(async (tx) =>
      persistNotificationIntents(tx, prepared)
    );

    // Kick delivery without blocking the 202 response.
    if (inserted.pushCount > 0) {
      try {
        after(() => {
          void drainOutbox(Math.min(50, inserted.pushCount));
        });
      } catch {
        void drainOutbox(Math.min(50, inserted.pushCount));
      }
    }

    return NextResponse.json(
      { ok: true, ids: inserted.rows.map((r) => r.id) },
      { status: 202 }
    );
  } catch (err) {
    console.error("[notify] accept failed:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to accept notifications" },
      { status: 500 }
    );
  }
}
