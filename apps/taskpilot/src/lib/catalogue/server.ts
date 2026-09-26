/**
 * Server side of the Products & Services catalogue, now kept in
 * `catalogue_entries` instead of each browser's localStorage.
 */

import { NextResponse } from "next/server";
import { getServerUser, getUserContext } from "@/lib/auth";
import { goodsServicesPermissions, readAccess, type OrgRole } from "@/lib/marketplace/access";
import { db } from "@/data/store";
import { organizations } from "@/db/schema";
import { eq } from "drizzle-orm";
import { TAX_RATE_VALUES } from "@/lib/tax-rates";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";

export interface CatalogueContext {
  userId: string;
  workspaceId: string;
  /** For the legacy-import prompt: "Import them into <name>?". */
  workspaceName: string;
  orgId: string | null;
  view: boolean;
  edit: boolean;
  purge: boolean;
}

export function catalogueError(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function requireCatalogueContext(): Promise<
  { ctx: CatalogueContext; response?: never } | { ctx?: never; response: NextResponse }
> {
  const user = await getServerUser();
  if (!user) return { response: catalogueError("Unauthorized", 401) };
  const ctx = await getUserContext();
  const ws = ctx?.activeWorkspace;
  if (!ws) return { response: catalogueError("No active workspace. Please select a workspace.", 400) };

  const orgId = ws.orgId ?? null;
  const role = orgId ? (ws.role as OrgRole) : null;
  let allowedEmails: string[] = [];
  if (orgId) {
    const [row] = await db
      .select({ settings: organizations.settings })
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .limit(1);
    allowedEmails = readAccess(row?.settings).emails;
  }
  const perms = goodsServicesPermissions({ role, email: ctx.email ?? null, allowedEmails });

  return {
    ctx: {
      userId: user.id,
      workspaceId: ws.id,
      workspaceName: ws.name,
      orgId,
      view: perms.view,
      edit: perms.edit,
      purge: perms.purge,
    },
  };
}

/** The `code` a 409 carries when a save was made for another workspace. */
export const WORKSPACE_MISMATCH = "workspace_mismatch";

/**
 * Refuse a save made for a workspace that is no longer the active one.
 *
 * The client tags every write with the workspace it loaded the list from. If
 * the workspace was switched since (in this tab or another), the write belongs
 * to the old one and must not land in the new one. A write with no tag — the
 * invoice editor's one-off "add item" — is taken as meant for the active one.
 */
export function workspaceMismatch(ctx: CatalogueContext, claimed: unknown): NextResponse | null {
  if (claimed === undefined || claimed === null || claimed === ctx.workspaceId) return null;
  return NextResponse.json(
    {
      ok: false,
      code: WORKSPACE_MISMATCH,
      error: "The workspace changed before this was saved, so it was not saved.",
    },
    { status: 409 }
  );
}

/**
 * `baseUpdatedAt` from a batch body: for each id, the `updatedAt` the client
 * last saw. Null (or no entry) means the client is creating it.
 */
export function readBases(value: unknown): Map<string, string | null> {
  const bases = new Map<string, string | null>();
  if (!value || typeof value !== "object" || Array.isArray(value)) return bases;
  for (const [id, at] of Object.entries(value as Record<string, unknown>)) {
    bases.set(id, typeof at === "string" ? at : null);
  }
  return bases;
}

export function readIds(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** The server's copy of a row, as far as deciding whether a write is stale. */
export interface CurrentRow {
  updatedAt: Date;
  deletedAt: Date | null;
}

/**
 * Whether a write should be skipped and reported back as a conflict.
 *
 * A create (no base) conflicts with any row already there — including one in
 * the bin. An edit conflicts when the row is gone (purged: an edit must not
 * bring it back), when it changed after the client last saw it, or when it is
 * in the bin and the write is neither a delete nor an explicit restore. The
 * last one stops a stale tab resurrecting what someone else deleted.
 */
export function isConflict(
  current: CurrentRow | undefined,
  base: string | null,
  change: { deleting: boolean; restoring: boolean }
): boolean {
  if (base === null) return current !== undefined;
  if (!current) return true;
  // `!(a <= b)` rather than `a > b`, so an unreadable base counts as stale.
  if (!(current.updatedAt.getTime() <= Date.parse(base))) return true;
  return current.deletedAt !== null && !change.deleting && !change.restoring;
}

/** How a batch's upserts split, once each is checked against the locked rows. */
export interface UpsertPlan<T> {
  creates: T[];
  edits: T[];
  /** Refused as stale. Empty on an import, which skips those silently. */
  conflicts: string[];
}

/**
 * Sort a batch's upserts into creates, edits and conflicts — the part of both
 * batch routes that decides, kept apart from the SQL so it can be tested alone.
 *
 * `current` is the server's copy of each id the batch names, read under lock.
 * `stale` adds a route's own reasons to refuse (the collections refuse an id
 * that belongs to another kind). An import (`importOnly`) never reports a
 * conflict: what is already there was imported before, or never left.
 */
export function planUpserts<T extends { id: string }, C extends CurrentRow>(
  rows: T[],
  current: Map<string, C>,
  bases: Map<string, string | null>,
  opts: {
    importOnly: boolean;
    deleting?: (row: T) => boolean;
    restoring?: (id: string) => boolean;
    stale?: (row: T, here: C | undefined) => boolean;
  }
): UpsertPlan<T> {
  const plan: UpsertPlan<T> = { creates: [], edits: [], conflicts: [] };
  for (const row of rows) {
    const base = bases.get(row.id) ?? null;
    const here = current.get(row.id);
    const stale =
      (opts.stale?.(row, here) ?? false) ||
      isConflict(here, base, {
        deleting: opts.deleting?.(row) ?? false,
        restoring: opts.restoring?.(row.id) ?? false,
      });
    if (stale) {
      if (!opts.importOnly) plan.conflicts.push(row.id);
    } else if (base === null) {
      plan.creates.push(row);
    } else {
      plan.edits.push(row);
    }
  }
  return plan;
}

/** What the shop may show someone who cannot open the catalogue itself. */
export function forShopper(record: GoodsServiceRecord): GoodsServiceRecord {
  const { purchasePrice: _p, purchasePriceTaxMode: _m, ...rest } = record;
  return { ...rest, purchasePrice: "", purchasePriceTaxMode: "with" } as GoodsServiceRecord;
}

function money(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim().replace(/,/g, "");
  return /^\d{1,12}(\.\d{1,2})?$/.test(v) ? v : null;
}

/**
 * The columns copied out of a record, so billing can pick it without reading
 * JSON. Returns null for something that is not a catalogue record at all.
 */
export function columnsOf(record: unknown) {
  if (!record || typeof record !== "object") return null;
  const r = record as Record<string, unknown>;
  if (typeof r.id !== "string" || r.id.length === 0 || r.id.length > 100) return null;
  if (typeof r.item !== "string") return null;

  const taxRate = typeof r.taxRate === "string" && TAX_RATE_VALUES.includes(r.taxRate) ? r.taxRate : "0";
  const hsn = typeof r.hsn === "string" && /^[0-9]{4,8}$/.test(r.hsn) ? r.hsn : null;
  const unit = typeof r.primaryUnit === "string" && r.primaryUnit.trim() ? r.primaryUnit.trim().slice(0, 20) : null;
  const deletedAt = typeof r.deletedAt === "string" && !Number.isNaN(Date.parse(r.deletedAt))
    ? new Date(r.deletedAt)
    : null;

  return {
    id: r.id,
    type: r.type === "service" ? "service" : "product",
    name: r.item.trim().slice(0, 200) || "Untitled item",
    hsn,
    unit,
    taxRate,
    sellingPrice: money(r.sellingPrice),
    priceIncludesTax: r.sellingPriceTaxMode === "with",
    deletedAt,
  };
}
