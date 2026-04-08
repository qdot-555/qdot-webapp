import { db } from "@/data/store";
import { columnTransitions } from "@/db/schema";
import { and, eq } from "drizzle-orm";

/**
 * Check if a task move from fromColumnId to toColumnId is allowed by the board's workflow.
 * - Same column (reorder): always allowed
 * - No workflow configured (no transitions): all moves allowed
 * - Workflow configured: only allowed if transition exists
 */
export async function isTransitionAllowed(
  boardId: string,
  fromColumnId: string,
  toColumnId: string
): Promise<boolean> {
  if (fromColumnId === toColumnId) return true;

  const hasWorkflow = await db
    .select({ id: columnTransitions.id })
    .from(columnTransitions)
    .where(eq(columnTransitions.boardId, boardId))
    .limit(1)
    .then((rows) => rows.length > 0);

  if (!hasWorkflow) return true;

  const allowed = await db
    .select({ id: columnTransitions.id })
    .from(columnTransitions)
    .where(
      and(
        eq(columnTransitions.boardId, boardId),
        eq(columnTransitions.fromColumnId, fromColumnId),
        eq(columnTransitions.toColumnId, toColumnId)
      )
    )
    .limit(1)
    .then((rows) => rows.length > 0);

  return allowed;
}
