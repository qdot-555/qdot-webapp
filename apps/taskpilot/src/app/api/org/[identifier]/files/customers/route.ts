import { NextRequest, NextResponse } from "next/server";
import { requireFileExplorerAdmin } from "@/lib/files/auth";
import { listExplorerCustomers } from "@/lib/files/queries";

type Ctx = { params: Promise<{ identifier: string }> };

export async function GET(req: NextRequest, context: Ctx) {
  try {
    const { identifier } = await context.params;
    const auth = await requireFileExplorerAdmin(identifier);
    if ("error" in auth) return auth.error;

    const workspaceId = req.nextUrl.searchParams.get("workspaceId");
    const q = req.nextUrl.searchParams.get("q");
    const data = await listExplorerCustomers({
      orgId: identifier,
      workspaceId,
      q,
    });
    return NextResponse.json({ ok: true, ...data });
  } catch (e) {
    console.error("[files/customers]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}
