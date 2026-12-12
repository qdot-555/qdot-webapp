import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { getServerUser } from "@/lib/auth";
import { getTaskAccessContext } from "@/lib/worklog/server";
import { loadMentionCandidates, resolveViewerSeat, searchMentionCandidates } from "@/lib/conversation/audience";

const QuerySchema = z.object({
  taskId: z.string().uuid(),
  q: z.string().trim().max(100).optional().default(""),
  types: z.string().optional().default("member,customer"),
  limit: z.coerce.number().int().min(1).max(20).optional().default(8),
  /** The conversation audience being composed; absent for the task description. */
  audience: z.enum(["all", "upstream", "downstream", "internal", "customer", "direct"]).optional(),
});

/**
 * GET /api/mentions/search?taskId=&q=&types=member,customer&limit=&audience=
 * People the caller may mention on this task: their own organization's people who would read
 * the message (or the description), and the task's customers for the owner's staff when the
 * customer would read it. Never another organization's people.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const parsed = QuerySchema.parse({
      taskId: searchParams.get("taskId"),
      q: searchParams.get("q") ?? undefined,
      types: searchParams.get("types") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
      audience: searchParams.get("audience") ?? undefined,
    });

    const access = await getTaskAccessContext(parsed.taskId, user.id);
    if (access && !access.task.orgId) {
      return NextResponse.json({ ok: true, members: [], customers: [] }); // no organization: nobody to mention
    }
    const seat = access ? await resolveViewerSeat(db, parsed.taskId, user.id) : null;
    if (!access || !seat) {
      return NextResponse.json({ ok: false, error: "Task not found or access denied" }, { status: 404 });
    }

    const candidates = await loadMentionCandidates(
      db,
      parsed.taskId,
      seat,
      parsed.audience ? { kind: "conversation", audience: parsed.audience } : { kind: "description" }
    );
    const result = await searchMentionCandidates(db, candidates, {
      q: parsed.q,
      limit: parsed.limit,
      types: new Set(parsed.types.split(",").map((t) => t.trim())),
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return handleApiError(error, "An unexpected error occurred", 400);
  }
}
import { handleApiError } from "@/lib/api-error";
