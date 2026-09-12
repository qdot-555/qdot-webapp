import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, ilike, inArray, or, sql, isNull } from "drizzle-orm";
import { db } from "@/data/store";
import { customers, memberships, profiles, taskAssignees } from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { getTaskAccessContext } from "@/lib/worklog/server";

const QuerySchema = z.object({
  taskId: z.string().uuid(),
  q: z.string().trim().max(100).optional().default(""),
  types: z.string().optional().default("member,customer"),
  limit: z.coerce.number().int().min(1).max(20).optional().default(8),
});

export type MentionMemberResult = {
  id: string;
  displayName: string;
  email: string;
  avatarUrl: string | null;
};

export type MentionCustomerResult = {
  id: string;
  customerName: string;
  companyName: string | null;
  email: string;
  hasPortalAccess: boolean;
};

async function searchMembers(params: {
  taskId: string;
  orgId: string;
  q: string;
  limit: number;
}): Promise<MentionMemberResult[]> {
  // Only people who can open this task: owners/admins or current assignees.
  const assigneeRows = await db
    .select({ userId: taskAssignees.userId })
    .from(taskAssignees)
    .where(eq(taskAssignees.taskId, params.taskId));
  const assigneeIds = assigneeRows.map((r) => r.userId);

  const memberConditions = [
    eq(memberships.orgId, params.orgId),
    eq(memberships.status, "active"),
    or(
      inArray(memberships.role, ["owner", "admin"]),
      assigneeIds.length > 0 ? inArray(memberships.userId, assigneeIds) : sql`false`
    )!,
  ];
  if (params.q) {
    const like = `%${params.q}%`;
    memberConditions.push(
      or(ilike(profiles.displayName, like), ilike(profiles.email, like))!
    );
  }
  const rows = await db
    .select({
      userId: memberships.userId,
      displayName: profiles.displayName,
      email: profiles.email,
      avatarUrl: profiles.avatarUrl,
    })
    .from(memberships)
    .leftJoin(profiles, eq(profiles.userId, memberships.userId))
    .where(and(...memberConditions))
    .limit(params.limit);

  return rows.map((r) => ({
    id: r.userId,
    displayName: r.displayName ?? r.email ?? "Unknown",
    email: r.email ?? "",
    avatarUrl: r.avatarUrl ?? null,
  }));
}

async function searchCustomers(params: {
  workspaceId: string | null;
  orgId: string | null;
  q: string;
  limit: number;
}): Promise<MentionCustomerResult[]> {
  if (!params.workspaceId && !params.orgId) return [];

  const customerConditions = [eq(customers.isActive, true), isNull(customers.removedAt)];
  if (params.workspaceId) customerConditions.push(eq(customers.workspaceId, params.workspaceId));
  else if (params.orgId) customerConditions.push(eq(customers.orgId, params.orgId));
  if (params.q) {
    const like = `%${params.q}%`;
    customerConditions.push(
      or(
        ilike(customers.customerName, like),
        ilike(customers.companyName, like),
        ilike(customers.email, like)
      )!
    );
  }
  const rows = await db
    .select({
      id: customers.id,
      customerName: customers.customerName,
      companyName: customers.companyName,
      email: customers.email,
      userId: customers.userId,
    })
    .from(customers)
    .where(and(...customerConditions))
    .orderBy(customers.customerName)
    .limit(params.limit);

  return rows.map((r) => ({
    id: r.id,
    customerName: r.customerName,
    companyName: r.companyName ?? null,
    email: r.email,
    hasPortalAccess: Boolean(r.userId),
  }));
}

/**
 * GET /api/mentions/search?taskId=&q=&types=member,customer&limit=
 * Workspace-scoped people search for the @mention picker. Access is resolved
 * via the task so we never leak members/customers outside the task's org.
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
    });

    const access = await getTaskAccessContext(parsed.taskId, user.id);
    if (!access) {
      return NextResponse.json(
        { ok: false, error: "Task not found or access denied" },
        { status: 404 }
      );
    }

    const wantTypes = new Set(parsed.types.split(",").map((t) => t.trim()));
    const orgId = access.task.orgId;
    const workspaceId = access.task.workspaceId;

    const [members, customerResults] = await Promise.all([
      wantTypes.has("member") && orgId
        ? searchMembers({
            taskId: parsed.taskId,
            orgId,
            q: parsed.q,
            limit: parsed.limit,
          })
        : Promise.resolve([] as MentionMemberResult[]),
      wantTypes.has("customer") && (workspaceId || orgId)
        ? searchCustomers({
            workspaceId,
            orgId,
            q: parsed.q,
            limit: parsed.limit,
          })
        : Promise.resolve([] as MentionCustomerResult[]),
    ]);

    return NextResponse.json({ ok: true, members, customers: customerResults });
  } catch (error) {
    return NextResponse.json({ ok: false, error: String(error) }, { status: 400 });
  }
}
