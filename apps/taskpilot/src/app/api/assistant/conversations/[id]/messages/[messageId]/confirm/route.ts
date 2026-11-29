import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getUserContext } from "@/lib/auth";
import { ActionResultSchema } from "@/lib/assistant/payload";
import {
  claimPendingPlan,
  completePlan,
  getOwnedConversation,
  workspaceMismatch,
} from "@/lib/assistant/server";

type Ctx = { params: Promise<{ id: string; messageId: string }> };

const CompleteSchema = z.object({
  result: ActionResultSchema,
});

/**
 * POST /api/assistant/conversations/[id]/messages/[messageId]/confirm
 * Atomic claim pending_plan → running. Client runs runPlan, then POSTs complete.
 *
 * Body empty on claim; or { result } to finalize after runPlan.
 * Query ?phase=claim|complete — default claim when no result, complete when result present.
 */
export async function POST(req: NextRequest, context: Ctx) {
  const user = await getUserContext();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { id, messageId } = await context.params;
  const owned = await getOwnedConversation(id, user.id);
  if (!owned) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }

  let body: unknown = {};
  try {
    const text = await req.text();
    if (text) body = JSON.parse(text);
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  // `null`, a number or a string parse as JSON too; only an object can carry a result.
  const asRecord = (body && typeof body === "object" ? body : {}) as { result?: unknown };
  if (asRecord.result) {
    const parsed = CompleteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Invalid body" }, { status: 400 });
    }
    const completed = await completePlan(messageId, id, parsed.data.result);
    if (!completed) {
      return NextResponse.json(
        { ok: false, error: "Could not complete plan" },
        { status: 409 }
      );
    }
    return NextResponse.json({
      ok: true,
      phase: "complete",
      message: {
        id: completed.id,
        status: completed.status,
        payload: completed.payload,
      },
    });
  }

  // Claiming needs the chat's workspace active: the plan was worked out for it.
  // Recording what an already-claimed plan did does not — the person may have
  // switched since, and the result still belongs in the chat.
  const mismatch = workspaceMismatch(owned.workspaceId, user.activeWorkspace?.id);
  if (mismatch) return NextResponse.json(mismatch, { status: 409 });

  const claimed = await claimPendingPlan(messageId, id);
  if (!claimed.ok) {
    const status =
      claimed.reason === "not_found"
        ? 404
        : claimed.reason === "expired"
          ? 410
          : 409;
    return NextResponse.json(
      {
        ok: false,
        error: claimed.reason,
        message: claimed.message
          ? {
              id: claimed.message.id,
              status: claimed.message.status,
              payload: claimed.message.payload,
            }
          : undefined,
      },
      { status }
    );
  }

  return NextResponse.json({
    ok: true,
    phase: "claim",
    message: {
      id: claimed.message.id,
      status: claimed.message.status,
      payload: claimed.message.payload,
    },
  });
}
