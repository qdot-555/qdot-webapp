import { and, eq, ilike, isNull, or } from "drizzle-orm";
import { db } from "@/data/store";
import { tasks, boards } from "@/db/schema";
import { detectMatchedField } from "@/lib/search/matched-field";
import { buildIlikePattern } from "@/lib/search/normalize";
import type { SearchContext, SearchProvider, SearchResult } from "@/lib/search/types";
import { excludeArchivedClonesCondition } from "@/lib/tasks/clone-exclusion";
import { restrictTasksWhere, taskDelegatedToOrgCondition } from "@/lib/tasks/visibility";
import { DELEGATED_BOARD_LABEL } from "@/lib/tasks/collaboration-display";
import { delegatedBoardTaskHref } from "@/lib/tasks/collaboration-links";

function buildTaskSearchCondition(query: string) {
  const like = buildIlikePattern(query);
  return or(
    ilike(tasks.title, like),
    ilike(tasks.description, like)
  )!;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isValidUuid = (v?: string | null): v is string => Boolean(v && UUID_REGEX.test(v));

export const taskSearchProvider: SearchProvider = {
  meta: { type: "task", label: "Tasks" },

  async search(ctx: SearchContext, query: string, limit: number): Promise<SearchResult[]> {
    const validWsId = isValidUuid(ctx.workspaceId) ? ctx.workspaceId : null;
    const validOrgId = isValidUuid(ctx.orgId) ? ctx.orgId : null;
    const validUserId = isValidUuid(ctx.userId) ? ctx.userId : null;

    // Results are filtered per caller, so an unknown caller gets none.
    if (!validUserId || !ctx.role) return [];

    // The active workspace/org's own tasks, under the board-list policy:
    // owners and admins see every task, other roles only tasks assigned to them.
    const own = [];
    if (validWsId) own.push(eq(tasks.workspaceId, validWsId));
    if (validOrgId) own.push(eq(tasks.orgId, validOrgId));

    const scopes = [];
    if (own.length > 0) {
      const ownScope = restrictTasksWhere({
        role: ctx.role,
        userId: validUserId,
        // A collaboration task (0077) is reached through its original, not listed beside it.
        base: and(own.length === 1 ? own[0] : or(...own), isNull(tasks.parentTaskId)),
      });
      if (ownScope) scopes.push(ownScope);
    }
    // Tasks delegated to the active org, by the same rule as opening one.
    if (validOrgId) scopes.push(taskDelegatedToOrgCondition(validOrgId));

    if (scopes.length === 0) return [];
    const scopeCondition = scopes.length === 1 ? scopes[0] : or(...scopes);

    const rows = await db
      .select({
        id: tasks.id,
        title: tasks.title,
        description: tasks.description,
        priority: tasks.priority,
        boardId: tasks.boardId,
        boardName: boards.name,
        taskOrgId: tasks.orgId,
      })
      .from(tasks)
      .leftJoin(boards, eq(boards.id, tasks.boardId))
      .where(and(scopeCondition, excludeArchivedClonesCondition(), buildTaskSearchCondition(query)))
      .orderBy(tasks.title)
      .limit(limit);

    return rows.map((row) => ({
      id: row.id,
      type: "task" as const,
      title: row.title,
      // A task delegated to the active org lives on another org's board: its name stays private.
      subtitle: `${(row.taskOrgId && row.taskOrgId === validOrgId) || !row.taskOrgId ? row.boardName ?? "Board" : DELEGATED_BOARD_LABEL} · ${row.priority ?? "normal"} priority`,
      matchedField: detectMatchedField(query, [
        { label: "Title", value: row.title },
        { label: "Description", value: row.description },
      ]),
      // A delegated task opens over the collaborator's projection of the owner's board.
      href: row.taskOrgId && row.taskOrgId !== validOrgId ? delegatedBoardTaskHref(row.boardId, row.id) : `/tasks/${row.id}`,
    }));
  },
};
