import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/data/store";
import { CATALOGUE_COLLECTION_KINDS, catalogueCollections, type CatalogueCollectionKind } from "@/db/schema";
import {
  catalogueError,
  isConflict,
  readBases,
  readIds,
  requireCatalogueContext,
  workspaceMismatch,
} from "@/lib/catalogue/server";

/** These are a few short fields each; this is generous. */
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_IDS = 5000;

/**
 * POST /api/catalogue/collections/batch
 *
 * One kind of list per request:
 * {
 *   workspaceId?: string              // the workspace the client loaded; 409 if not the active one
 *   kind: "category" | "group" | "price_list"
 *   upserts?: { id: string, ... }[]  // new or changed rows
 *   baseUpdatedAt?: { [id]: string | null }  // the updatedAt last seen; null = a create
 *   remove?: string[]                // take out of the list
 *   order?: string[]                 // every id, in display order (an import: the imported ids)
 *   importOnly?: boolean             // legacy import: never overwrite what is here
 * }
 *
 * → { ok: true, saved: { [id]: updatedAt }, conflicts: string[] }
 *
 * The same rules as the items (`isConflict()`). Removing stamps `deletedAt`
 * rather than deleting, so an edit from a tab that has not seen the removal is
 * refused instead of bringing the row back.
 */
export async function POST(req: NextRequest) {
  const { ctx, response } = await requireCatalogueContext();
  if (!ctx) return response;

  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return catalogueError("That save is too large.", 413);
  let body: {
    workspaceId?: unknown;
    kind?: unknown;
    upserts?: unknown;
    baseUpdatedAt?: unknown;
    remove?: unknown;
    order?: unknown;
    importOnly?: unknown;
  };
  try {
    body = JSON.parse(text);
  } catch {
    return catalogueError("Invalid request.", 400);
  }
  const mismatch = workspaceMismatch(ctx, body.workspaceId);
  if (mismatch) return mismatch;

  const kind = body.kind as CatalogueCollectionKind;
  if (!CATALOGUE_COLLECTION_KINDS.includes(kind)) return catalogueError("Invalid request.", 400);
  if (!ctx.edit) return catalogueError("You do not have permission to edit the catalogue.", 403);

  const upserts = (Array.isArray(body.upserts) ? body.upserts : []) as Record<string, unknown>[];
  if (upserts.some((r) => !r || typeof r.id !== "string" || r.id.length === 0 || r.id.length > 100)) {
    return catalogueError("One of the rows is not valid.", 400);
  }
  const order = Array.isArray(body.order) ? readIds(body.order) : null;
  const remove = readIds(body.remove);
  const bases = readBases(body.baseUpdatedAt);
  const importOnly = body.importOnly === true;
  if (upserts.length > MAX_IDS || remove.length > MAX_IDS || (order?.length ?? 0) > MAX_IDS) {
    return catalogueError("Too many rows in one save.", 413);
  }
  const positionOf = new Map(order?.map((id, i) => [id, i]) ?? []);

  try {
    const result = await db.transaction(async (tx) => {
      const now = new Date();
      const saved: Record<string, string> = {};
      const conflicts: string[] = [];
      const inWorkspace = eq(catalogueCollections.workspaceId, ctx.workspaceId);

      const ids = upserts.map((r) => r.id as string);
      const current = new Map(
        ids.length === 0
          ? []
          : (
              await tx
                .select({
                  id: catalogueCollections.id,
                  kind: catalogueCollections.kind,
                  updatedAt: catalogueCollections.updatedAt,
                  deletedAt: catalogueCollections.deletedAt,
                })
                .from(catalogueCollections)
                .where(and(inWorkspace, inArray(catalogueCollections.id, ids)))
                .for("update")
            ).map((r) => [r.id, r])
      );

      const creates: Record<string, unknown>[] = [];
      const edits: Record<string, unknown>[] = [];
      for (const record of upserts) {
        const id = record.id as string;
        const base = bases.get(id) ?? null;
        const here = current.get(id);
        // An id is one row whatever its kind, so a category cannot overwrite a group.
        const stale =
          (here !== undefined && here.kind !== kind) ||
          isConflict(here, base, { deleting: false, restoring: false });
        if (stale) {
          if (!importOnly) conflicts.push(id);
        } else if (base === null) {
          creates.push(record);
        } else {
          edits.push(record);
        }
      }

      let end = 0;
      if (creates.some((r) => importOnly || !positionOf.has(r.id as string))) {
        const [top] = await tx
          .select({ max: sql<number | null>`max(${catalogueCollections.position})` })
          .from(catalogueCollections)
          .where(and(inWorkspace, eq(catalogueCollections.kind, kind)));
        end = (top?.max ?? -1) + 1;
      }
      const positionFor = (id: string, i: number) => {
        const placed = positionOf.get(id);
        if (importOnly) return end + (placed ?? i);
        return placed ?? end + i;
      };
      const valuesOf = (record: Record<string, unknown>, position: number) => ({
        workspaceId: ctx.workspaceId,
        id: record.id as string,
        kind,
        orgId: ctx.orgId,
        position,
        data: record,
        createdByUserId: ctx.userId,
        updatedByUserId: ctx.userId,
        createdAt: now,
        updatedAt: now,
      });

      if (creates.length > 0) {
        const inserted = await tx
          .insert(catalogueCollections)
          .values(creates.map((r, i) => valuesOf(r, positionFor(r.id as string, i))))
          .onConflictDoNothing()
          .returning({ id: catalogueCollections.id });
        const made = new Set(inserted.map((r) => r.id));
        for (const r of creates) {
          const id = r.id as string;
          if (made.has(id)) saved[id] = now.toISOString();
          else if (!importOnly) conflicts.push(id);
        }
      }

      if (edits.length > 0) {
        await tx
          .insert(catalogueCollections)
          .values(edits.map((r) => valuesOf(r, 0)))
          .onConflictDoUpdate({
            target: [catalogueCollections.workspaceId, catalogueCollections.id],
            set: { data: sql`excluded.data`, updatedByUserId: ctx.userId, updatedAt: now },
          });
        for (const r of edits) saved[r.id as string] = now.toISOString();
      }

      if (remove.length > 0) {
        await tx
          .update(catalogueCollections)
          .set({ deletedAt: now, updatedAt: now, updatedByUserId: ctx.userId })
          .where(
            and(
              inWorkspace,
              eq(catalogueCollections.kind, kind),
              inArray(catalogueCollections.id, remove),
              isNull(catalogueCollections.deletedAt)
            )
          );
      }

      if (order && order.length > 0 && !importOnly) {
        const orderIds = sql.join(order.map((id) => sql`${id}`), sql`, `);
        await tx.execute(sql`
          UPDATE ${catalogueCollections} AS c
          SET position = o.pos - 1
          FROM unnest(ARRAY[${orderIds}]::text[]) WITH ORDINALITY AS o(id, pos)
          WHERE c.workspace_id = ${ctx.workspaceId} AND c.kind = ${kind}
            AND c.id = o.id AND c.position <> o.pos - 1
        `);
      }

      return { saved, conflicts };
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    console.error("Catalogue: collections save failed:", e);
    return catalogueError("Could not save. Please try again.", 500);
  }
}
