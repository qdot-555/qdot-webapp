import { and, eq, ilike, or } from "drizzle-orm";
import { db } from "@/data/store";
import { memberships, profiles } from "@/db/schema";
import { MIN_SEARCH_QUERY_LENGTH } from "@/lib/search/constants";
import { detectMatchedField } from "@/lib/search/matched-field";
import {
  buildIlikePattern,
  normalizeIdentifier,
  normalizePhone,
} from "@/lib/search/normalize";
import type { SearchContext, SearchProvider, SearchResult } from "@/lib/search/types";

function buildMemberSearchCondition(query: string) {
  const like = buildIlikePattern(query);
  const normalizedId = normalizeIdentifier(query);
  const normalizedPhone = normalizePhone(query);

  const conditions = [
    ilike(profiles.displayName, like),
    ilike(profiles.email, like),
    ilike(profiles.phoneNumber, like),
    ilike(profiles.jobTitle, like),
    ilike(profiles.department, like),
    ilike(profiles.pan, like),
  ];

  if (normalizedId.length >= MIN_SEARCH_QUERY_LENGTH) {
    conditions.push(ilike(profiles.panNormalized, `%${normalizedId}%`));
  }

  if (normalizedPhone.length >= MIN_SEARCH_QUERY_LENGTH) {
    conditions.push(ilike(profiles.phoneDigits, `%${normalizedPhone}%`));
  }

  return or(...conditions)!;
}

export const memberSearchProvider: SearchProvider = {
  meta: { type: "member", label: "Employees" },

  async search(ctx, query, limit): Promise<SearchResult[]> {
    if (ctx.workspaceType !== "organization" || !ctx.orgId) return [];

    const rows = await db
      .select({
        id: memberships.id,
        displayName: profiles.displayName,
        email: profiles.email,
        phoneNumber: profiles.phoneNumber,
        jobTitle: profiles.jobTitle,
        department: profiles.department,
        pan: profiles.pan,
      })
      .from(memberships)
      .leftJoin(profiles, eq(profiles.userId, memberships.userId))
      .where(
        and(
          eq(memberships.orgId, ctx.orgId),
          eq(memberships.status, "active"),
          buildMemberSearchCondition(query)
        )
      )
      .orderBy(profiles.displayName)
      .limit(limit);

    return rows.map((row) => ({
      id: row.id,
      type: "member" as const,
      title: row.displayName ?? row.email ?? "Unknown",
      subtitle: row.jobTitle ?? row.email ?? "",
      matchedField: detectMatchedField(query, [
        { label: "Email", value: row.email },
        { label: "Phone", value: row.phoneNumber, normalize: "phone" },
        { label: "PAN", value: row.pan, normalize: "identifier" },
        { label: "Job title", value: row.jobTitle },
        { label: "Department", value: row.department },
        { label: "Name", value: row.displayName },
      ]),
      href: `/settings/team?highlight=${row.id}`,
    }));
  },
};
