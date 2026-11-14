import { and, eq, ilike } from "drizzle-orm";
import { db } from "@/data/store";
import { boards } from "@/db/schema";
import { detectMatchedField } from "@/lib/search/matched-field";
import { buildIlikePattern } from "@/lib/search/normalize";
import type { SearchContext, SearchProvider, SearchResult } from "@/lib/search/types";
import { standardBoardCondition } from "@/lib/boards/board-kind";

export const boardSearchProvider: SearchProvider = {
  meta: { type: "board", label: "Boards" },

  async search(ctx: SearchContext, query: string, limit: number): Promise<SearchResult[]> {
    const scopeCondition = ctx.workspaceId
      ? eq(boards.workspaceId, ctx.workspaceId)
      : ctx.orgId
        ? eq(boards.orgId, ctx.orgId)
        : null;

    if (!scopeCondition) return [];

    const like = buildIlikePattern(query);
    const rows = await db
      .select({
        id: boards.id,
        name: boards.name,
        taskAddMode: boards.taskAddMode,
      })
      .from(boards)
      .where(and(scopeCondition, ilike(boards.name, like), standardBoardCondition()))
      .orderBy(boards.name)
      .limit(limit);

    return rows.map((row) => ({
      id: row.id,
      type: "board" as const,
      title: row.name,
      subtitle: "Board",
      matchedField: detectMatchedField(query, [
        { label: "Name", value: row.name },
      ]),
      href: `/board/${row.id}`,
    }));
  },
};
