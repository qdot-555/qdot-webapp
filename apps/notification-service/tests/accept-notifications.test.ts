import { describe, expect, it, vi } from "vitest";
import { persistNotificationIntents } from "../src/lib/accept-notifications";

const recipient = "11111111-1111-1111-1111-111111111111";

type Row = {
  id: string;
  recipientUserId: string;
  type: string;
  title: string;
  body: string | null;
  entityType: string | null;
  entityId: string | null;
  meta: Record<string, unknown>;
};

function mockTx(opts: {
  /** First insert returning result (empty = conflict / no insert). */
  insertReturning: Row[];
  /** Lookup used when insert is skipped due to dedupe. */
  existing?: Row[];
}) {
  const outboxInsert = vi.fn().mockResolvedValue(undefined);
  const selectLimit = vi.fn().mockResolvedValue(opts.existing ?? []);

  const returning = vi.fn().mockResolvedValue(opts.insertReturning);
  const onConflictDoNothing = vi.fn().mockReturnValue({ returning });
  const values = vi.fn().mockReturnValue({
    onConflictDoNothing,
    returning,
  });
  const insert = vi.fn((table: { [key: string]: unknown }) => {
    // notifications table has many columns; outbox has notificationId-ish shape via schema object.
    // Distinguish by whether the call chain used onConflict (notifications) vs plain values (outbox).
    void table;
    return { values };
  });

  // Second insert (outbox) uses values(...). without returning — make values return a thenable
  // after the first notification insert was consumed.
  let insertCalls = 0;
  const insertFn = vi.fn(() => {
    insertCalls++;
    if (insertCalls === 1) {
      return {
        values: vi.fn().mockReturnValue({
          onConflictDoNothing,
          returning,
        }),
      };
    }
    return {
      values: vi.fn((rows: unknown) => {
        outboxInsert(rows);
        return Promise.resolve(undefined);
      }),
    };
  });

  const where = vi.fn().mockReturnValue({ limit: selectLimit });
  const from = vi.fn().mockReturnValue({ where });
  const select = vi.fn().mockReturnValue({ from });

  return {
    tx: { insert: insertFn, select } as never,
    outboxInsert,
    onConflictDoNothing,
    selectLimit,
    insertFn,
  };
}

describe("persistNotificationIntents dedupe", () => {
  it("inserts inbox + outbox for a new dedupeKey", async () => {
    const row: Row = {
      id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      recipientUserId: recipient,
      type: "task_created",
      title: "Hello",
      body: null,
      entityType: "task",
      entityId: null,
      meta: { href: "/board" },
    };
    const { tx, outboxInsert, onConflictDoNothing } = mockTx({
      insertReturning: [row],
    });

    const result = await persistNotificationIntents(tx, [
      {
        recipientUserId: recipient,
        type: "task_created",
        title: "Hello",
        meta: { href: "/board" },
        dedupeKey: "task:t1:created",
      },
    ]);

    expect(onConflictDoNothing).toHaveBeenCalled();
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.deduped).toBe(false);
    expect(result.pushCount).toBe(1);
    expect(outboxInsert).toHaveBeenCalledTimes(1);
  });

  it("skips duplicate inbox/outbox when dedupeKey conflicts", async () => {
    const existing: Row = {
      id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
      recipientUserId: recipient,
      type: "task_created",
      title: "Hello",
      body: null,
      entityType: null,
      entityId: null,
      meta: { href: "/board" },
    };
    const { tx, outboxInsert } = mockTx({
      insertReturning: [],
      existing: [existing],
    });

    const result = await persistNotificationIntents(tx, [
      {
        recipientUserId: recipient,
        type: "task_created",
        title: "Hello again",
        meta: { href: "/board" },
        dedupeKey: "task:t1:created",
      },
    ]);

    expect(result.rows).toEqual([{ ...existing, deduped: true }]);
    expect(result.pushCount).toBe(0);
    expect(outboxInsert).not.toHaveBeenCalled();
  });
});
