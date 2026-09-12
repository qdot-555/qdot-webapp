import { and, eq, ilike, or } from "drizzle-orm";
import { db } from "@/data/store";
import { tasks, boards } from "@/db/schema";
import { detectMatchedField } from "@/lib/search/matched-field";
import { buildIlikePattern } from "@/lib/search/normalize";
import type { SearchContext, SearchProvider, SearchResult } from "@/lib/search/types";

function buildTaskSearchCondition(query: string) {
  const like = buildIlikePattern(query);
  return or(
    ilike(tasks.title, like),
    ilike(tasks.description, like)
  )!;
}

export const taskSearchProvider: SearchProvider = {
  meta: { type: "task", label: "Tasks" },

  async search(ctx: SearchContext, query: string, limit: number): Promise<SearchResult[]> {
    const scopeCondition = ctx.workspaceId
      ? eq(tasks.workspaceId, ctx.workspaceId)
      : ctx.orgId
        ? eq(tasks.orgId, ctx.orgId)
        : null;

    if (!scopeCondition) return [];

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
      .where(and(scopeCondition, buildTaskSearchCondition(query)))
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
      href: `/board/${row.boardId}`,
    }));
  },
};
