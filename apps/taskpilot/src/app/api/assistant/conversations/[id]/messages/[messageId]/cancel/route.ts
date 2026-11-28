import { NextRequest, NextResponse } from "next/server";
import { getUserContext } from "@/lib/auth";
import { cancelPlan, getOwnedConversation } from "@/lib/assistant/server";

type Ctx = { params: Promise<{ id: string; messageId: string }> };

/**
 * POST /api/assistant/conversations/[id]/messages/[messageId]/cancel
 */
export async function POST(_req: NextRequest, context: Ctx) {
  const user = await getUserContext();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { id, messageId } = await context.params;
  const owned = await getOwnedConversation(id, user.id);
  if (!owned) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }

  const outcome = await cancelPlan(messageId, id);
  if (!("cancelled" in outcome)) {
    if (!outcome.current) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }
    // No longer waiting: what it became, so the screen can say so.
    return NextResponse.json(
      { ok: false, error: "not_pending", status: outcome.current.status, result: outcome.current.result },
      { status: 409 }
    );
  }

  const { cancelled } = outcome;
  return NextResponse.json({
    ok: true,
    message: {
      id: cancelled.id,
      status: cancelled.status,
      payload: cancelled.payload,
    },
  });
}
