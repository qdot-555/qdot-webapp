import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireFileExplorerAdmin } from "@/lib/files/auth";
import { filesApiError, isUuid } from "@/lib/files/http";
import { resolveTaskBrowseTarget } from "@/lib/files/queries";

const Params = z.object({ identifier: z.string().uuid() });

type Ctx = { params: Promise<{ identifier: string }> };

export async function GET(req: NextRequest, context: Ctx) {
  try {
    const { identifier } = Params.parse(await context.params);
    const auth = await requireFileExplorerAdmin(identifier);
    if ("error" in auth) return auth.error;

    const taskId = req.nextUrl.searchParams.get("taskId");
    const customerId = req.nextUrl.searchParams.get("customerId");
    if (!taskId || !isUuid(taskId)) {
      return NextResponse.json({ ok: false, error: "taskId is required" }, { status: 400 });
    }
    if (customerId && !isUuid(customerId)) {
      return NextResponse.json({ ok: false, error: "Invalid customerId" }, { status: 400 });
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
    return filesApiError("files/task-browse-target", e);
  }
}
