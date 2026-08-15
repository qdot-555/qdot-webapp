import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireFileExplorerAdmin } from "@/lib/files/auth";
import { filesApiError, isUuid } from "@/lib/files/http";
import { assertCustomerInOrg, listExplorerFiles } from "@/lib/files/queries";
import { resolveExplorerWorkspaceFilter } from "@/lib/files/workspace";
import { isValidFyKey } from "@/lib/fy/indian";

const Params = z.object({
  identifier: z.string().uuid(),
  customerId: z.string().uuid(),
  fyKey: z.string().min(7).max(7),
});

type Ctx = { params: Promise<{ identifier: string; customerId: string; fyKey: string }> };

export async function GET(req: NextRequest, context: Ctx) {
  try {
    const parsed = Params.parse(await context.params);
    if (!isValidFyKey(parsed.fyKey)) {
      return NextResponse.json({ ok: false, error: "Invalid FY key" }, { status: 400 });
    }
    const auth = await requireFileExplorerAdmin(parsed.identifier);
    if ("error" in auth) return auth.error;

    const ok = await assertCustomerInOrg(parsed.identifier, parsed.customerId);
    if (!ok) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }

    const sp = req.nextUrl.searchParams;
    const ws = await resolveExplorerWorkspaceFilter(parsed.identifier, sp.get("workspaceId"));
    if ("error" in ws) return ws.error;

    const taskId = sp.get("taskId");
    if (taskId && !isUuid(taskId)) {
      return NextResponse.json({ ok: false, error: "Invalid taskId" }, { status: 400 });
    }
    const cursor = sp.get("cursor");
    if (cursor && !isUuid(cursor)) {
      return NextResponse.json({ ok: false, error: "Invalid cursor" }, { status: 400 });
    }

    const limit = Math.min(100, Math.max(1, Number(sp.get("limit") ?? 50) || 50));
    const data = await listExplorerFiles({
      orgId: parsed.identifier,
      customerId: parsed.customerId,
      fyKey: parsed.fyKey,
      workspaceId: ws.workspaceId,
      q: sp.get("q"),
      provider: sp.get("provider"),
      contentTypePrefix: sp.get("contentTypePrefix"),
      taskId,
      cursor,
      limit,
    });
    return NextResponse.json({ ok: true, ...data });
  } catch (e) {
    return filesApiError("files/fy", e);
  }
}
