import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/data/store";
import { catalogueEntries } from "@/db/schema";
import {
  catalogueError,
  columnsOf,
  planUpserts,
  readBases,
  readIds,
  requireCatalogueContext,
  workspaceMismatch,
} from "@/lib/catalogue/server";
import { parseItemRecords, type StoredGoodsServiceRecord } from "@/lib/catalogue/records";

/** Images ride inside the records as data URLs; the client splits bigger saves. */
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const MAX_IDS = 5000;
/**
 * `order` is every id in the catalogue, sent whenever an item is added or
 * removed, so it may be far longer than one save's upserts. Ids are short, and
 * each is one query parameter (Postgres allows 65535).
 */
const MAX_ORDER = 50_000;

/**
 * POST /api/catalogue/entries/batch
 *
 * {
 *   workspaceId?: string              // the workspace the client loaded; 409 if not the active one
 *   upserts?: GoodsServiceRecord[]   // new or changed records, soft-deletes included
 *   baseUpdatedAt?: { [id]: string | null }  // the updatedAt last seen; null = a create
 *   restore?: string[]               // ids being taken out of the Deleted tab
 *   order?: string[]                 // every id, in display order (an import: the imported ids)
 *   purge?: string[]                 // delete for good
 *   importOnly?: boolean             // legacy import: never overwrite what is here
 * }
 *
 * → { ok: true, saved: { [id]: updatedAt }, conflicts: string[] }
 *
 * A record is skipped, and listed in `conflicts`, when it is stale — see
 * `isConflict()`. The rest of the batch still saves. An upsert with no base is
 * a create, so a caller that only ever adds (the invoice editor) needs none.
 *
 * Moving to and from the Deleted tab is just a change to `deletedAt` on the
 * record, so it arrives as an upsert and needs edit; only purge needs purge.
 */
export async function POST(req: NextRequest) {
  const { ctx, response } = await requireCatalogueContext();
  if (!ctx) return response;

  const text = await req.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) {
    return catalogueError("That save is too large. Try fewer or smaller images.", 413);
  }
  let body: {
    workspaceId?: unknown;
    upserts?: unknown;
    baseUpdatedAt?: unknown;
    restore?: unknown;
    order?: unknown;
    purge?: unknown;
    importOnly?: unknown;
  };
  try {
    body = JSON.parse(text);
  } catch {
    return catalogueError("Invalid request.", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return catalogueError("Invalid request.", 400);
  const mismatch = workspaceMismatch(ctx, body.workspaceId);
  if (mismatch) return mismatch;

  const upserts = Array.isArray(body.upserts) ? body.upserts : [];
  const order = Array.isArray(body.order) ? readIds(body.order) : null;
  const purge = readIds(body.purge);
  const restore = new Set(readIds(body.restore));
  const bases = readBases(body.baseUpdatedAt);
  const importOnly = body.importOnly === true;

  if (upserts.length > MAX_IDS || purge.length > MAX_IDS || (order?.length ?? 0) > MAX_ORDER) {
    return catalogueError("Too many items in one save.", 413);
  }
  if ((upserts.length > 0 || order) && !ctx.edit) {
    return catalogueError("You do not have permission to edit the catalogue.", 403);
  }
  if (purge.length > 0 && !ctx.purge) {
    return catalogueError("Only owners and admins can delete items permanently.", 403);
  }

  // Checked before it is stored: `data` is served to the shop as it is here.
  const parsed = parseItemRecords(upserts);
  if (!parsed.ok) return catalogueError(parsed.error, 400);
  type Row = { id: string; cols: NonNullable<ReturnType<typeof columnsOf>>; record: StoredGoodsServiceRecord };
  const rows: Row[] = [];
  for (const record of parsed.records) {
    const cols = columnsOf(record);
    if (!cols) return catalogueError("One of the items is not a valid catalogue record.", 400);
    rows.push({ id: cols.id, cols, record });
  }
  const positionOf = new Map(order?.map((id, i) => [id, i]) ?? []);

  try {
    const result = await db.transaction(async (tx) => {
      const now = new Date();
      const saved: Record<string, string> = {};
      const conflicts: string[] = [];

      // Locked, so nothing changes between deciding a write is fresh and making it.
      const ids = rows.map((r) => r.cols.id);
      const current = new Map(
        ids.length === 0
          ? []
          : (
              await tx
                .select({
                  id: catalogueEntries.id,
                  updatedAt: catalogueEntries.updatedAt,
                  deletedAt: catalogueEntries.deletedAt,
                })
                .from(catalogueEntries)
                .where(and(eq(catalogueEntries.workspaceId, ctx.workspaceId), inArray(catalogueEntries.id, ids)))
                .for("update")
            ).map((r) => [r.id, r])
      );

      // An import skips what is already here without calling it a conflict:
      // the item was imported before, or never left.
      const plan = planUpserts(rows, current, bases, {
        importOnly,
        deleting: (row) => row.cols.deletedAt !== null,
        restoring: (id) => restore.has(id),
      });
      const { creates, edits } = plan;
      conflicts.push(...plan.conflicts);

      // New rows go after what is there unless `order` places them. For an
      // import `order` is just the imported ids, so they keep their order and
      // land after the existing catalogue.
      let end = 0;
      if (creates.some((r) => importOnly || !positionOf.has(r.cols.id))) {
        const [top] = await tx
          .select({ max: sql<number | null>`max(${catalogueEntries.position})` })
          .from(catalogueEntries)
          .where(eq(catalogueEntries.workspaceId, ctx.workspaceId));
        end = (top?.max ?? -1) + 1;
      }
      const positionFor = (id: string, i: number) => {
        const placed = positionOf.get(id);
        if (importOnly) return end + (placed ?? i);
        return placed ?? end + i;
      };

      const valuesOf = ({ cols, record }: Row, position: number) => ({
        workspaceId: ctx.workspaceId,
        orgId: ctx.orgId,
        id: cols.id,
        position,
        type: cols.type,
        name: cols.name,
        hsn: cols.hsn,
        unit: cols.unit,
        taxRate: cols.taxRate,
        sellingPrice: cols.sellingPrice,
        priceIncludesTax: cols.priceIncludesTax,
        data: record,
        deletedAt: cols.deletedAt,
        createdByUserId: ctx.userId,
        updatedByUserId: ctx.userId,
        createdAt: now,
        updatedAt: now,
      });

      if (creates.length > 0) {
        const inserted = await tx
          .insert(catalogueEntries)
          .values(creates.map((row, i) => valuesOf(row, positionFor(row.cols.id, i))))
          .onConflictDoNothing()
          .returning({ id: catalogueEntries.id });
        // Only a create racing another create of the same id lands here.
        const made = new Set(inserted.map((r) => r.id));
        for (const row of creates) {
          if (made.has(row.cols.id)) saved[row.cols.id] = now.toISOString();
          else if (!importOnly) conflicts.push(row.cols.id);
        }
      }

      if (edits.length > 0) {
        // Every one of these rows exists and is locked, so this only updates.
        await tx
          .insert(catalogueEntries)
          .values(edits.map((row) => valuesOf(row, 0)))
          .onConflictDoUpdate({
            target: [catalogueEntries.workspaceId, catalogueEntries.id],
            set: {
              type: sql`excluded.type`,
              name: sql`excluded.name`,
              hsn: sql`excluded.hsn`,
              unit: sql`excluded.unit`,
              taxRate: sql`excluded.tax_rate`,
              sellingPrice: sql`excluded.selling_price`,
              priceIncludesTax: sql`excluded.price_includes_tax`,
              data: sql`excluded.data`,
              deletedAt: sql`excluded.deleted_at`,
              updatedByUserId: ctx.userId,
              updatedAt: now,
            },
          });
        for (const row of edits) saved[row.cols.id] = now.toISOString();
      }

      if (purge.length > 0) {
        // Only from the Deleted tab: an item restored since this tab loaded is
        // live again, and is left alone rather than deleted for good.
        const purged = await tx
          .delete(catalogueEntries)
          .where(
            and(
              eq(catalogueEntries.workspaceId, ctx.workspaceId),
              inArray(catalogueEntries.id, purge),
              isNotNull(catalogueEntries.deletedAt)
            )
          )
          .returning({ id: catalogueEntries.id });
        if (purged.length < purge.length) {
          // Any of them still here is live; one already gone needs no word.
          const live = await tx
            .select({ id: catalogueEntries.id })
            .from(catalogueEntries)
            .where(and(eq(catalogueEntries.workspaceId, ctx.workspaceId), inArray(catalogueEntries.id, purge)));
          for (const { id } of live) if (!conflicts.includes(id)) conflicts.push(id);
        }
      }

      if (order && order.length > 0 && !importOnly) {
        const orderIds = sql.join(order.map((id) => sql`${id}`), sql`, `);
        await tx.execute(sql`
          UPDATE ${catalogueEntries} AS c
          SET position = o.pos - 1
          FROM unnest(ARRAY[${orderIds}]::text[]) WITH ORDINALITY AS o(id, pos)
          WHERE c.workspace_id = ${ctx.workspaceId} AND c.id = o.id AND c.position <> o.pos - 1
        `);
      }

      return { saved, conflicts };
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    console.error("Catalogue: save failed:", e);
    return catalogueError("Could not save the catalogue. Please try again.", 500);
  }
}
