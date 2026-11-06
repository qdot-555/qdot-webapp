import { and, eq, ne } from "drizzle-orm";
import { memberships } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { getTaskRelationshipContext } from "@/lib/tasks/task-access";

/**
 * Which assignment-history entries (and their handoff attachments) the caller may see.
 * Each organization sees only entries its own people made, naming only its own people;
 * tasks without an owning organization keep the full history. `null` means no access.
 */
export type AssignmentHistoryScope =
  | { all: true; canViewCustomer: true }
  | { all: false; ownPeople: ReadonlySet<string>; canViewCustomer: boolean };

export async function loadAssignmentHistoryScope(
  db: DbExecutor,
  args: { taskId: string; taskOrgId: string | null; userId: string }
): Promise<AssignmentHistoryScope | null> {
  if (!args.taskOrgId) return { all: true, canViewCustomer: true };
  const relCtx = await getTaskRelationshipContext(db, args.taskId, args.userId);
  if (!relCtx?.canViewTask) return null;
  const scopeOrgId = relCtx.relationship === "OWNER" ? relCtx.taskOwnerOrgId : relCtx.callerOrgId;
  const memberRows = scopeOrgId
    ? await db
        .select({ userId: memberships.userId })
        .from(memberships)
        .where(and(eq(memberships.orgId, scopeOrgId), ne(memberships.role, "collaborator")))
    : [];
  return { all: false, ownPeople: new Set(memberRows.map((m) => m.userId)), canViewCustomer: relCtx.canViewCustomer };
}

/** True when the entry made by `actorUserId` is in the caller's scope. */
export function historyEntryInScope(scope: AssignmentHistoryScope, actorUserId: string | null | undefined): boolean {
  return scope.all || (actorUserId != null && scope.ownPeople.has(actorUserId));
}
