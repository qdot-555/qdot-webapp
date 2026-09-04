import { and, eq, ilike, or, isNull } from "drizzle-orm";
import { db } from "@/data/store";
import { customers } from "@/db/schema";
import { MIN_SEARCH_QUERY_LENGTH } from "@/lib/search/constants";
import { detectMatchedField } from "@/lib/search/matched-field";
import {
  buildIlikePattern,
  normalizeIdentifier,
  normalizePhone,
} from "@/lib/search/normalize";
import type { SearchContext, SearchProvider, SearchResult } from "@/lib/search/types";

function buildCustomerSearchCondition(query: string) {
  const like = buildIlikePattern(query);
  const normalizedId = normalizeIdentifier(query);
  const normalizedPhone = normalizePhone(query);

  const conditions = [
    ilike(customers.customerName, like),
    ilike(customers.companyName, like),
    ilike(customers.email, like),
    ilike(customers.phoneNumber, like),
    ilike(customers.companyPhone, like),
    ilike(customers.gstin, like),
  ];

  if (normalizedId.length >= MIN_SEARCH_QUERY_LENGTH) {
    conditions.push(ilike(customers.gstinNormalized, `%${normalizedId}%`));
  }

  if (normalizedPhone.length >= MIN_SEARCH_QUERY_LENGTH) {
    conditions.push(
      ilike(customers.phoneDigits, `%${normalizedPhone}%`),
      ilike(customers.companyPhoneDigits, `%${normalizedPhone}%`)
    );
  }

  return or(...conditions)!;
}

export const customerSearchProvider: SearchProvider = {
  meta: { type: "customer", label: "Customers" },

  async search(ctx, query, limit): Promise<SearchResult[]> {
    if (ctx.workspaceType !== "organization") return [];

    const scopeCondition = ctx.workspaceId
      ? eq(customers.workspaceId, ctx.workspaceId)
      : ctx.orgId
        ? eq(customers.orgId, ctx.orgId)
        : null;

    if (!scopeCondition) return [];

    const rows = await db
      .select({
        id: customers.id,
        customerName: customers.customerName,
        companyName: customers.companyName,
        email: customers.email,
        phoneNumber: customers.phoneNumber,
        companyPhone: customers.companyPhone,
        gstin: customers.gstin,
      })
      .from(customers)
      .where(
        and(
          scopeCondition,
          eq(customers.isActive, true),
          isNull(customers.removedAt),
          buildCustomerSearchCondition(query)
        )
      )
      .orderBy(customers.customerName)
      .limit(limit);

    return rows.map((row) => ({
      id: row.id,
      type: "customer" as const,
      title: row.customerName,
      subtitle: row.companyName ?? row.email,
      matchedField: detectMatchedField(query, [
        { label: "Email", value: row.email },
        { label: "Phone", value: row.phoneNumber, normalize: "phone" },
        { label: "Company phone", value: row.companyPhone, normalize: "phone" },
        { label: "GSTIN", value: row.gstin, normalize: "identifier" },
        { label: "Company", value: row.companyName },
        { label: "Name", value: row.customerName },
      ]),
      href: `/settings/customers?edit=${row.id}`,
    }));
  },
};
