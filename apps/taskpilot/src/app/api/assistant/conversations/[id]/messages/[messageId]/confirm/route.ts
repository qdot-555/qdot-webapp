import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getUserContext } from "@/lib/auth";
import { ActionResultSchema } from "@/lib/assistant/payload";
import {
  cancelPlan,
  claimPendingPlan,
  completePlan,
  getOwnedConversation,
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

  // Workspace must still match
  if (
    user.activeWorkspace &&
    user.activeWorkspace.id !== owned.workspaceId
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: "workspace_mismatch",
        message:
          "This plan was made in a different workspace. Switch back or ask again.",
      },
      { status: 409 }
    );
  }

  let body: unknown = {};
  try {
    const text = await req.text();
    if (text) body = JSON.parse(text);
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const asRecord = body as { result?: unknown };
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
