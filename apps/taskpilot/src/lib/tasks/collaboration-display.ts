import { eq } from "drizzle-orm";
import { organizations, taskDelegations } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import type { TaskRelationshipContext } from "@/lib/tasks/task-access";

/**
 * How a delegated task is presented to a collaborator organization. The owner's board name and
 * owner-org identity are private to the owner; a collaborator sees a neutral board label and its
 * immediate upstream (delegating) organization as its customer — display only, never a stored
 * customer record.
 */
export { DELEGATED_BOARD_LABEL } from "@/lib/tasks/collaboration-links";

export function isDelegateContext(ctx: TaskRelationshipContext | null | undefined): boolean {
  return ctx?.relationship === "DIRECT_DELEGATE" || ctx?.relationship === "DOWNSTREAM_DELEGATE";
}

/** The delegating organization of the caller's own incoming edge (B→A, C→B, D→C). */
export async function loadUpstreamCustomer(
  db: DbExecutor,
  ctx: TaskRelationshipContext | null | undefined
): Promise<{ name: string } | null> {
  if (!isDelegateContext(ctx) || !ctx?.delegationId || !ctx.canViewTask) return null;
  const [row] = await db
    .select({ name: organizations.name })
    .from(taskDelegations)
    .innerJoin(organizations, eq(organizations.id, taskDelegations.delegatedByOrgId))
    .where(eq(taskDelegations.id, ctx.delegationId))
    .limit(1);
  return row?.name ? { name: row.name } : null;
}
