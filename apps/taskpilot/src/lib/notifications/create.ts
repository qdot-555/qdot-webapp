import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/data/store";
import { boards, memberships, userPreferences } from "@/db/schema";
import {
  shouldDeliverBrowserPush,
  type NotificationPreferences,
} from "@/lib/notifications/categories";
import {
  resolveNotificationHref,
  type NotificationRecipientKind,
} from "@/lib/notifications/href";
import { getNotificationClient } from "@/lib/notifications/client";

export type NotificationCreateInput = {
  recipientUserId: string;
  type: string;
  title: string;
  body?: string | null;
  meta?: Record<string, unknown> | null;
  entityType?: string | null;
  entityId?: string | null;
  /** Used to store portal-aware meta.href when not already set. */
  recipientKind?: NotificationRecipientKind;
};

export type CreateNotificationsResult =
  | { ok: true }
  | { ok: false; error: unknown };

function withHref(row: NotificationCreateInput, audience?: "board" | "collaborator"): NotificationCreateInput {
  const meta = { ...(row.meta ?? {}) };
  if (typeof meta.href !== "string" || !meta.href) {
    meta.href = resolveNotificationHref({
      type: row.type,
      entityType: row.entityType,
      entityId: row.entityId,
      meta,
      recipientKind: row.recipientKind,
      audience,
    });
  }
  return { ...row, meta };
}

/**
 * Stores each notification's link for its own recipient. A task on a board links members of the
 * board's workspace (or organization) to the board itself, and everyone else — collaborators who
 * reach the task through a delegation — straight to their projection of that board. A link the
 * sender set is kept. Access is still decided when the link is opened.
 */
export async function prepareNotificationHrefs(rows: NotificationCreateInput[]): Promise<NotificationCreateInput[]> {
  const needsAudience = (r: NotificationCreateInput) =>
    r.recipientKind !== "customer" &&
    !(typeof r.meta?.href === "string" && r.meta.href) &&
    typeof r.meta?.boardId === "string" &&
    r.meta.boardId.length > 0;
  const boardIds = [...new Set(rows.filter(needsAudience).map((r) => r.meta!.boardId as string))];
  if (boardIds.length === 0) return rows.map((r) => withHref(r));

  const boardRows = await db
    .select({ id: boards.id, workspaceId: boards.workspaceId, orgId: boards.orgId })
    .from(boards)
    .where(inArray(boards.id, boardIds));
  const boardById = new Map(boardRows.map((b) => [b.id, b]));
  const recipients = [...new Set(rows.filter(needsAudience).map((r) => r.recipientUserId))];
  const memberRows = recipients.length
    ? await db
        .select({ userId: memberships.userId, orgId: memberships.orgId, workspaceId: memberships.workspaceId })
        .from(memberships)
        .where(and(inArray(memberships.userId, recipients), eq(memberships.status, "active")))
    : [];

  return rows.map((r) => {
    if (!needsAudience(r)) return withHref(r);
    const b = boardById.get(r.meta!.boardId as string);
    // Unknown board: keep the board link (access is decided when the link is opened).
    if (!b) return withHref(r);
    const member =
      memberRows.some(
        (m) => m.userId === r.recipientUserId && ((b.workspaceId && m.workspaceId === b.workspaceId) || (b.orgId && m.orgId === b.orgId))
      );
    return withHref(r, member ? "board" : "collaborator");
  });
}

async function loadBrowserPushPrefsByUser(
  userIds: string[]
): Promise<Map<string, NotificationPreferences["browserPush"]>> {
  const unique = [...new Set(userIds)].filter(Boolean);
  const map = new Map<string, NotificationPreferences["browserPush"]>();
  if (unique.length === 0) return map;

  const rows = await db
    .select({
      userId: userPreferences.userId,
      preferences: userPreferences.preferences,
    })
    .from(userPreferences)
    .where(inArray(userPreferences.userId, unique));

  for (const row of rows) {
    const prefs = (row.preferences ?? {}) as {
      notifications?: NotificationPreferences;
    };
    map.set(row.userId, prefs.notifications?.browserPush);
  }
  return map;
}

/**
 * Emit intents after domain commit. Misconfiguration in production throws
 * (fail closed). Transient HTTP/SDK failures are logged and returned so
 * successful domain writes are not turned into 4xx/5xx for the client.
 */
async function emitNotificationsBestEffortAfterCommit(
  client: NonNullable<ReturnType<typeof getNotificationClient>>,
  prepared: NotificationCreateInput[],
  pushPrefs: Map<string, NotificationPreferences["browserPush"]>
): Promise<CreateNotificationsResult> {
  try {
    await client.notifyMany(
      prepared.map((r) => ({
        recipientUserId: r.recipientUserId,
        type: r.type,
        title: r.title,
        body: r.body ?? null,
        meta: r.meta ?? null,
        entityType: r.entityType ?? null,
        entityId: r.entityId ?? null,
        recipientKind: r.recipientKind,
        deliverPush: shouldDeliverBrowserPush(
          r.type,
          pushPrefs.get(r.recipientUserId)
        ),
      }))
    );
    return { ok: true };
  } catch (error) {
    const types = prepared.map((r) => r.type);
    console.error(
      `[Notifications] post-commit emit failed (${prepared.length} intents: ${types.join(", ")})`,
      error
    );
    return { ok: false, error };
  }
}

/**
 * Emit notification intents to the independent notification service via SDK.
 * Call only after domain commit. Delivery (Web Push) runs outside TaskPilot
 * and respects each recipient's per-category browser-push preferences.
 */
export async function createNotifications(
  rows: NotificationCreateInput[]
): Promise<CreateNotificationsResult | void> {
  if (rows.length === 0) return;

  const prepared = await prepareNotificationHrefs(rows);
  const client = getNotificationClient();
  if (!client) {
    const message =
      "[Notifications] NOTIFICATION_SERVICE_URL/TOKEN unset; cannot emit intents";
    if (process.env.NODE_ENV === "production") {
      throw new Error(message);
    }
    console.warn(message);
    return;
  }

  const pushPrefs = await loadBrowserPushPrefsByUser(
    prepared.map((r) => r.recipientUserId)
  );

  return emitNotificationsBestEffortAfterCommit(client, prepared, pushPrefs);
}

/** Single-row convenience wrapper. */
export async function createNotification(
  row: NotificationCreateInput
): Promise<CreateNotificationsResult | void> {
  return createNotifications([row]);
}
