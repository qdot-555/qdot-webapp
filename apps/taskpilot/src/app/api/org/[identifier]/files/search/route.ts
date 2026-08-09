import { NextRequest, NextResponse } from "next/server";
import { requireFileExplorerAdmin } from "@/lib/files/auth";
import { searchExplorerFiles } from "@/lib/files/queries";

type Ctx = { params: Promise<{ identifier: string }> };

export async function GET(req: NextRequest, context: Ctx) {
  try {
    const { identifier } = await context.params;
    const auth = await requireFileExplorerAdmin(identifier);
    if ("error" in auth) return auth.error;

    const q = req.nextUrl.searchParams.get("q") ?? "";
    if (q.trim().length < 2) {
      return NextResponse.json({ ok: false, error: "q must be at least 2 characters" }, { status: 400 });
    }
    const data = await searchExplorerFiles({
      orgId: identifier,
      q,
      workspaceId: req.nextUrl.searchParams.get("workspaceId"),
      limit: 50,
    });
    return NextResponse.json({ ok: true, ...data });
  } catch (e) {
    console.error("[files/search]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}
