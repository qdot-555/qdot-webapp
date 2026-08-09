import { NextRequest, NextResponse } from "next/server";
import { requireFileExplorerAdmin } from "@/lib/files/auth";
import { resolveTaskBrowseTarget } from "@/lib/files/queries";

type Ctx = { params: Promise<{ identifier: string }> };

export async function GET(req: NextRequest, context: Ctx) {
  try {
    const { identifier } = await context.params;
    const auth = await requireFileExplorerAdmin(identifier);
    if ("error" in auth) return auth.error;

    const taskId = req.nextUrl.searchParams.get("taskId");
    const customerId = req.nextUrl.searchParams.get("customerId");
    if (!taskId) {
      return NextResponse.json({ ok: false, error: "taskId is required" }, { status: 400 });
    }

    const result = await resolveTaskBrowseTarget({
      orgId: identifier,
      taskId,
      customerId,
    });
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    }
    const { ok: _ok, ...payload } = result;
    return NextResponse.json({ ok: true, ...payload });
  } catch (e) {
    console.error("[files/task-browse-target]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}
