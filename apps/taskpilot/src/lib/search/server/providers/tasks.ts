import { and, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/data/store";
import { tasks, boards } from "@/db/schema";
import { detectMatchedField } from "@/lib/search/matched-field";
import { buildIlikePattern } from "@/lib/search/normalize";
import type { SearchContext, SearchProvider, SearchResult } from "@/lib/search/types";
import { excludeArchivedClonesCondition } from "@/lib/tasks/clone-exclusion";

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

    const conditions = [];
    if (validWsId) {
      conditions.push(eq(tasks.workspaceId, validWsId));
    }
    if (validOrgId) {
      conditions.push(eq(tasks.orgId, validOrgId));
      conditions.push(sql`EXISTS (
        SELECT 1 FROM task_delegations
        WHERE task_delegations.task_id = ${tasks.id}
          AND task_delegations.delegated_to_org_id = ${validOrgId}
          AND task_delegations.status = 'active'
          AND task_delegations.revoked_at IS NULL
      )`);
    }

    if (conditions.length === 0) return [];
    const scopeCondition = conditions.length === 1 ? conditions[0] : or(...conditions);

    const rows = await db
      .select({
        id: tasks.id,
        title: tasks.title,
        description: tasks.description,
        priority: tasks.priority,
        boardId: tasks.boardId,
        boardName: boards.name,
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
      subtitle: `${row.boardName ?? "Board"} · ${row.priority ?? "normal"} priority`,
      matchedField: detectMatchedField(query, [
        { label: "Title", value: row.title },
        { label: "Description", value: row.description },
      ]),
      href: `/tasks/${row.id}`,
    }));
  },
};
