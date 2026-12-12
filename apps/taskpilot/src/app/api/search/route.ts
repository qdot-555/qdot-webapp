import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, getUserContext } from "@/lib/auth";
import { runGlobalSearch } from "@/lib/search/server/orchestrator";
import type { SearchEntityType } from "@/lib/search/types";

const QuerySchema = z.object({
  q: z.string().trim().max(100).optional().default(""),
  types: z.string().optional().default("task,board,customer,member"),
  limit: z.coerce.number().int().min(1).max(10).optional().default(5),
});

const VALID_TYPES = new Set<SearchEntityType>(["task", "board", "customer", "member"]);

function parseTypes(typesParam: string): SearchEntityType[] {
  return typesParam
    .split(",")
    .map((t) => t.trim())
    .filter((t): t is SearchEntityType => VALID_TYPES.has(t as SearchEntityType));
}

/**
 * GET /api/search?q=&types=customer,member&limit=
 * Workspace-scoped global search across customers and org members.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const ctx = await getUserContext();
    if (!ctx?.activeWorkspace) {
      return NextResponse.json(
        { ok: false, error: "No active workspace. Please select a workspace." },
        { status: 400 }
      );
    }

    const { searchParams } = new URL(req.url);
    const parsed = QuerySchema.parse({
      q: searchParams.get("q") ?? undefined,
      types: searchParams.get("types") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
    });

    const types = parseTypes(parsed.types);
    if (types.length === 0) {
      return NextResponse.json({ ok: true, results: [] });
    }

    const searchCtx = {
      workspaceId: ctx.activeWorkspace.id,
      workspaceType: ctx.activeWorkspace.type,
      orgId: ctx.activeWorkspace.orgId,
      userId: ctx.id,
      role: ctx.activeWorkspace.role,
    };

    const results = await runGlobalSearch(
      searchCtx,
      parsed.q,
      types,
      parsed.limit
    );

    return NextResponse.json({ ok: true, results });
  } catch (error) {
    console.error("Global search error:", error);
    return handleApiError(error, "An unexpected error occurred", 400);
  }
}
import { handleApiError } from "@/lib/api-error";
