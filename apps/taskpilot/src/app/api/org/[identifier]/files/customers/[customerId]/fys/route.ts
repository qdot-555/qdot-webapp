import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireFileExplorerAdmin } from "@/lib/files/auth";
import { filesApiError } from "@/lib/files/http";
import { assertCustomerInOrg, listExplorerFys } from "@/lib/files/queries";
import { resolveExplorerWorkspaceFilter } from "@/lib/files/workspace";

const Params = z.object({
  identifier: z.string().uuid(),
  customerId: z.string().uuid(),
});

type Ctx = { params: Promise<{ identifier: string; customerId: string }> };

export async function GET(req: NextRequest, context: Ctx) {
  try {
    const parsed = Params.parse(await context.params);
    const auth = await requireFileExplorerAdmin(parsed.identifier);
    if ("error" in auth) return auth.error;

    const ok = await assertCustomerInOrg(parsed.identifier, parsed.customerId);
    if (!ok) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }

    const ws = await resolveExplorerWorkspaceFilter(
      parsed.identifier,
      req.nextUrl.searchParams.get("workspaceId")
    );
    if ("error" in ws) return ws.error;

    const data = await listExplorerFys({
      orgId: parsed.identifier,
      customerId: parsed.customerId,
      workspaceId: ws.workspaceId,
    });
    return NextResponse.json({ ok: true, ...data });
  } catch (e) {
    return filesApiError("files/fys", e);
  }
}
