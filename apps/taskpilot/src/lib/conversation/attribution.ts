import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { pgTable, text, uuid } from "drizzle-orm/pg-core";
import type { DbExecutor } from "@/lib/clone/db-executor";
import type { StoredAttribution } from "./audience-policy";

/**
 * Author attribution columns of task_conversation_messages (migration 0075).
 *
 * They are a separate view of the table, deliberately not part of `@/db/schema`: Drizzle names
 * every schema column in an INSERT, so declaring them on `taskConversationMessages` would break
 * every message insert on a database the migration has not reached yet. Until it has, attribution
 * is skipped (messages stay legacy, judged by the inferred, fail-closed rules); once it has, it
 * is written in the message's own transaction and read back for visibility. Values come only
 * from the server-resolved seat, never from the request.
 */
const authorship = pgTable("task_conversation_messages", {
  id: uuid("id").primaryKey(),
  taskId: uuid("task_id"),
  authorOrgId: uuid("author_org_id"),
  authorSeat: text("author_seat"),
  authorDelegationId: uuid("author_delegation_id"),
});

type RawExecutor = DbExecutor & { execute(query: ReturnType<typeof sql>): Promise<unknown> };

const RECHECK_MS = 60_000;
let known: { at: number; available: boolean } | null = null;

/** Whether the database has the attribution columns (cached; a missing result is re-checked). */
export async function attributionAvailable(db: DbExecutor): Promise<boolean> {
  if (known?.available) return true;
  if (known && Date.now() - known.at < RECHECK_MS) return false;
  const rows = (await (db as RawExecutor).execute(sql`
    select count(*)::int as n from information_schema.columns
    where table_schema = current_schema() and table_name = 'task_conversation_messages'
      and column_name in ('author_org_id', 'author_seat', 'author_delegation_id')
  `)) as Array<{ n: number }>;
  const available = Number(Array.from(rows)[0]?.n ?? 0) === 3;
  known = { at: Date.now(), available };
  return available;
}

/** Test hook: forget the cached capability. */
export function resetAttributionCapability(): void {
  known = null;
}

/**
 * Records the author's position on a message just inserted (same transaction). Write-once: it
 * only fills a message that has none, and the database refuses any later change.
 */
export async function recordMessageAttribution(
  tx: DbExecutor,
  messageId: string,
  attribution: StoredAttribution | null
): Promise<void> {
  if (!attribution?.authorSeat || !(await attributionAvailable(tx))) return;
  await tx
    .update(authorship)
    .set({
      authorOrgId: attribution.authorOrgId,
      authorSeat: attribution.authorSeat,
      authorDelegationId: attribution.authorDelegationId,
    })
    .where(and(eq(authorship.id, messageId), isNull(authorship.authorSeat)));
}

/** Stored attributions of a task's messages (or of some of them), keyed by message id. */
export async function loadMessageAttributions(
  db: DbExecutor,
  args: { taskIds: string[]; messageIds?: string[] }
): Promise<Map<string, StoredAttribution>> {
  const out = new Map<string, StoredAttribution>();
  if (args.taskIds.length === 0 || (args.messageIds && args.messageIds.length === 0)) return out;
  if (!(await attributionAvailable(db))) return out;
  const rows = await db
    .select({
      id: authorship.id,
      authorOrgId: authorship.authorOrgId,
      authorSeat: authorship.authorSeat,
      authorDelegationId: authorship.authorDelegationId,
    })
    .from(authorship)
    .where(
      and(
        inArray(authorship.taskId, args.taskIds),
        args.messageIds ? inArray(authorship.id, args.messageIds) : undefined,
        sql`${authorship.authorSeat} is not null`
      )
    );
  for (const r of rows) out.set(r.id, { authorOrgId: r.authorOrgId, authorSeat: r.authorSeat, authorDelegationId: r.authorDelegationId });
  return out;
}
