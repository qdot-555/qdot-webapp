import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/data/store";
import { CATALOGUE_COLLECTION_KINDS, catalogueCollections, type CatalogueCollectionKind } from "@/db/schema";
import {
  catalogueError,
  planUpserts,
  readBases,
  readIds,
  requireCatalogueContext,
  workspaceMismatch,
} from "@/lib/catalogue/server";
import { parseCollectionRecords } from "@/lib/catalogue/records";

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
 *   remove?: string[]                // take out of the list (checked against baseUpdatedAt too)
 *   order?: string[]                 // every id, in display order (an import: the imported ids)
 *   importOnly?: boolean             // legacy import: never overwrite what is here
 * }
 *
 * → { ok: true, saved: { [id]: updatedAt }, conflicts: string[] }
 *
 * The same rules as the items (`isConflict()`). Removing stamps `deletedAt`
 * rather than deleting, so an edit from a tab that has not seen the removal is
 * refused instead of bringing the row back. A removal cannot be undone, so one
 * from a tab that has not seen the latest edit is refused as a conflict too.
 */
export async function POST(req: NextRequest) {
  const { ctx, response } = await requireCatalogueContext();
  if (!ctx) return response;

  const text = await req.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) return catalogueError("That save is too large.", 413);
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
  if (!body || typeof body !== "object" || Array.isArray(body)) return catalogueError("Invalid request.", 400);
  const mismatch = workspaceMismatch(ctx, body.workspaceId);
  if (mismatch) return mismatch;

  const kind = body.kind as CatalogueCollectionKind;
  if (!CATALOGUE_COLLECTION_KINDS.includes(kind)) return catalogueError("Invalid request.", 400);
  if (!ctx.edit) return catalogueError("You do not have permission to edit the catalogue.", 403);

  const rawUpserts: unknown[] = Array.isArray(body.upserts) ? body.upserts : [];
  const order = Array.isArray(body.order) ? readIds(body.order) : null;
  const remove = readIds(body.remove);
  const bases = readBases(body.baseUpdatedAt);
  const importOnly = body.importOnly === true;
  if (rawUpserts.length > MAX_IDS || remove.length > MAX_IDS || (order?.length ?? 0) > MAX_IDS) {
    return catalogueError("Too many rows in one save.", 413);
  }
  // Checked before it is stored: `data` is served back as it is here.
  const parsed = parseCollectionRecords(kind, rawUpserts);
  if (!parsed.ok) return catalogueError(parsed.error, 400);
  type Row = { id: string };
  const upserts: Row[] = parsed.records;
  const positionOf = new Map(order?.map((id, i) => [id, i]) ?? []);

  try {
    const result = await db.transaction(async (tx) => {
      const now = new Date();
      const saved: Record<string, string> = {};
      const conflicts: string[] = [];
      const inWorkspace = eq(catalogueCollections.workspaceId, ctx.workspaceId);

      const ids = upserts.map((r) => r.id);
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

      const plan = planUpserts(upserts, current, bases, {
        importOnly,
        // An id is one row whatever its kind, so a category cannot overwrite a group.
        stale: (_row, here) => here !== undefined && here.kind !== kind,
      });
      const { creates, edits } = plan;
      conflicts.push(...plan.conflicts);

      let end = 0;
      if (creates.some((r) => importOnly || !positionOf.has(r.id))) {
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
      const valuesOf = (record: Row, position: number) => ({
        workspaceId: ctx.workspaceId,
        id: record.id,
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
          .values(creates.map((r, i) => valuesOf(r, positionFor(r.id, i))))
          .onConflictDoNothing()
          .returning({ id: catalogueCollections.id });
        const made = new Set(inserted.map((r) => r.id));
        for (const r of creates) {
          const id = r.id;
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
        for (const r of edits) saved[r.id] = now.toISOString();
      }

      if (remove.length > 0) {
        const here = await tx
          .select({ id: catalogueCollections.id, updatedAt: catalogueCollections.updatedAt })
          .from(catalogueCollections)
          .where(
            and(
              inWorkspace,
              eq(catalogueCollections.kind, kind),
              inArray(catalogueCollections.id, remove),
              isNull(catalogueCollections.deletedAt)
            )
          )
          .for("update");
        // Changed since this tab last saw it: keep it, and say so. A tab that
        // sends no base (an older client) removes as before.
        const removable = here
          .filter((r) => {
            const base = bases.get(r.id);
            const stale = typeof base === "string" && !(r.updatedAt.getTime() <= Date.parse(base));
            if (stale) conflicts.push(r.id);
            return !stale;
          })
          .map((r) => r.id);
        if (removable.length > 0) {
          await tx
            .update(catalogueCollections)
            .set({ deletedAt: now, updatedAt: now, updatedByUserId: ctx.userId })
            .where(and(inWorkspace, inArray(catalogueCollections.id, removable)));
        }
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
