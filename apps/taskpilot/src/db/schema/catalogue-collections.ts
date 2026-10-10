import { pgTable, uuid, text, timestamp, index, integer, jsonb, primaryKey, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/** What a row in `catalogue_collections` is. Matches the CHECK in 0066. */
export const CATALOGUE_COLLECTION_KINDS = ["category", "group", "price_list"] as const;
export type CatalogueCollectionKind = (typeof CATALOGUE_COLLECTION_KINDS)[number];

/**
 * Categories, groups and price lists — the three small lists beside the
 * Products & Services items, moved out of the browser the same way the items
 * were (see `catalogueEntries`).
 *
 * `data` is the whole record the tabs already work with. As with the items the
 * id comes from the client, so the primary key is the pair with the workspace,
 * which also stops one workspace writing over another's row by reusing an id.
 * Removing one stamps `deletedAt` rather than deleting the row, so a stale tab
 * cannot quietly bring it back.
 */
export const catalogueCollections = pgTable(
  "catalogue_collections",
  {
    workspaceId: uuid("workspace_id").notNull(),
    id: text("id").notNull(),
    kind: text("kind").$type<CatalogueCollectionKind>().notNull(),
    orgId: uuid("org_id"),
    position: integer("position").notNull().default(0),
    data: jsonb("data").notNull(),
    createdByUserId: uuid("created_by_user_id"),
    updatedByUserId: uuid("updated_by_user_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.id] }),
    index("idx_catalogue_collections_workspace_kind").on(t.workspaceId, t.kind, t.deletedAt),
    // Postgres' default name for the inline CHECK on "kind" in 0066.
    check("catalogue_collections_kind_check", sql`${t.kind} IN ('category', 'group', 'price_list')`),
  ]
);
