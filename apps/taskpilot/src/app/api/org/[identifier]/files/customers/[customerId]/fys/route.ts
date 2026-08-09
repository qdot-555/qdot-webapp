import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireFileExplorerAdmin } from "@/lib/files/auth";
import { assertCustomerInOrg, listExplorerFys } from "@/lib/files/queries";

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

    const workspaceId = req.nextUrl.searchParams.get("workspaceId");
    const data = await listExplorerFys({
      orgId: parsed.identifier,
      customerId: parsed.customerId,
      workspaceId,
    });
    return NextResponse.json({ ok: true, ...data });
  } catch (e) {
    console.error("[files/fys]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}
