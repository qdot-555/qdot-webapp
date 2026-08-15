import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireFileExplorerAdmin } from "@/lib/files/auth";
import { filesApiError } from "@/lib/files/http";
import { searchExplorerFiles } from "@/lib/files/queries";
import { resolveExplorerWorkspaceFilter } from "@/lib/files/workspace";

const Params = z.object({ identifier: z.string().uuid() });

type Ctx = { params: Promise<{ identifier: string }> };

export async function GET(req: NextRequest, context: Ctx) {
  try {
    const { identifier } = Params.parse(await context.params);
    const auth = await requireFileExplorerAdmin(identifier);
    if ("error" in auth) return auth.error;

    const q = req.nextUrl.searchParams.get("q") ?? "";
    if (q.trim().length < 2) {
      return NextResponse.json(
        { ok: false, error: "q must be at least 2 characters" },
        { status: 400 }
      );
    }

    const ws = await resolveExplorerWorkspaceFilter(
      identifier,
      req.nextUrl.searchParams.get("workspaceId")
    );
    if ("error" in ws) return ws.error;

    const data = await searchExplorerFiles({
      orgId: identifier,
      q,
      workspaceId: ws.workspaceId,
      limit: 50,
    });
    return NextResponse.json({ ok: true, ...data });
  } catch (e) {
    return filesApiError("files/search", e);
  }
}
