import { and, eq, sql, type ExtractTablesWithRelations } from "drizzle-orm";
import type { PgTransaction } from "drizzle-orm/pg-core";
import type { PostgresJsQueryResultHKT } from "drizzle-orm/postgres-js";
import * as schema from "@/db/schema";
import { notificationOutbox, notifications } from "@/db/schema";

export type AcceptIntent = {
  recipientUserId: string;
  type: string;
  title: string;
  body?: string | null;
  meta: Record<string, unknown>;
  entityType?: string | null;
  entityId?: string | null;
  recipientKind?: "member" | "customer";
  dedupeKey?: string | null;
  deliverPush?: boolean;
};

export type AcceptedNotification = {
  id: string;
  recipientUserId: string;
  type: string;
  title: string;
  body: string | null;
  entityType: string | null;
  entityId: string | null;
  meta: unknown;
  /** true when an existing row was reused via dedupeKey */
  deduped: boolean;
};

export type AcceptTx = PgTransaction<
  PostgresJsQueryResultHKT,
  typeof schema,
  ExtractTablesWithRelations<typeof schema>
>;

type NotificationRow = {
  id: string;
  recipientUserId: string;
  type: string;
  title: string;
  body: string | null;
  entityType: string | null;
  entityId: string | null;
  meta: unknown;
};

/**
 * Persist inbox rows (+ optional outbox jobs). When `dedupeKey` conflicts for the
 * same recipient, skip insert/outbox and return the existing notification id.
 */
export async function persistNotificationIntents(
  tx: AcceptTx,
  intents: AcceptIntent[]
): Promise<{ rows: AcceptedNotification[]; pushCount: number }> {
  const rows: AcceptedNotification[] = [];
  const pushValues: Array<{
    notificationId: string;
    recipientUserId: string;
    payload: Record<string, unknown>;
  }> = [];

  for (const n of intents) {
    const dedupeKey = n.dedupeKey?.trim() ? n.dedupeKey.trim() : null;

    const values = {
      recipientUserId: n.recipientUserId,
      type: n.type,
      title: n.title,
      body: n.body ?? null,
      meta: n.meta,
      entityType: n.entityType ?? null,
      entityId: n.entityId ?? null,
      dedupeKey,
    };
    const returningCols = {
      id: notifications.id,
      recipientUserId: notifications.recipientUserId,
      type: notifications.type,
      title: notifications.title,
      body: notifications.body,
      entityType: notifications.entityType,
      entityId: notifications.entityId,
      meta: notifications.meta,
    };

    const insertBase = tx.insert(notifications).values(values);
    const inserted = (await (dedupeKey
      ? insertBase
          .onConflictDoNothing({
            target: [notifications.recipientUserId, notifications.dedupeKey],
            where: sql`${notifications.dedupeKey} IS NOT NULL`,
          })
          .returning(returningCols)
      : insertBase.returning(returningCols))) as NotificationRow[];

    let row: NotificationRow | undefined = inserted[0];
    let deduped = false;

    if (!row && dedupeKey) {
      const existing = (await tx
        .select(returningCols)
        .from(notifications)
        .where(
          and(
            eq(notifications.recipientUserId, n.recipientUserId),
            eq(notifications.dedupeKey, dedupeKey)
          )
        )
        .limit(1)) as NotificationRow[];
      row = existing[0];
      deduped = true;
    }

    if (!row) {
      throw new Error("Failed to insert or resolve notification row");
    }

    rows.push({ ...row, deduped });

    if (!deduped && n.deliverPush !== false) {
      pushValues.push({
        notificationId: row.id,
        recipientUserId: row.recipientUserId,
        payload: {
          type: row.type,
          title: row.title,
          body: row.body,
          entityType: row.entityType,
          entityId: row.entityId,
          meta: row.meta,
          recipientKind: n.recipientKind,
        },
      });
    }
  }

  if (pushValues.length > 0) {
    await tx.insert(notificationOutbox).values(
      pushValues.map((v) => ({
        notificationId: v.notificationId,
        recipientUserId: v.recipientUserId,
        status: "pending",
        attempts: 0,
        nextRunAt: new Date(),
        payload: v.payload,
      }))
    );
  }

  return { rows, pushCount: pushValues.length };
}
