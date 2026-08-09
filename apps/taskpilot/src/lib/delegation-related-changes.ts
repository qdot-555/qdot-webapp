import { db } from "@/data/store";
import { columns, customers, taskCustomers, tasks } from "@/db/schema";
import { eq, inArray } from "drizzle-orm";

export type TaskSnapshotForDelegation = {
  title: string;
  description: string | null;
  columnId: string;
  priority: string;
  customerIds: string[];
  dueDate: Date | null;
};

export type ParsedTaskPatchFields = {
  title?: string;
  description?: string | null;
  columnId?: string;
  priority?: "low" | "medium" | "high" | "urgent";
  customerIds?: string[];
  dueDate?: string | null;
};

function dueKey(d: Date | null): string | null {
  if (!d) return null;
  const x = new Date(d);
  return Number.isNaN(x.getTime()) ? null : x.toISOString().slice(0, 10);
}

function truncateText(s: string, max: number): string {
  if (s.length <= max) return s;
  return `${s.slice(0, max)}…`;
}

function sortedIdsKey(ids: string[]): string {
  return [...ids].sort().join(",");
}

/**
 * Builds a JSON-serializable map of non-assignee field changes for the same PATCH as a delegation.
 */
export async function buildDelegationRelatedChanges(
  current: TaskSnapshotForDelegation,
  parsed: ParsedTaskPatchFields
): Promise<Record<string, { from: string | null; to: string | null }> | null> {
  const out: Record<string, { from: string | null; to: string | null }> = {};

  if (parsed.title !== undefined && parsed.title !== current.title) {
    out.title = {
      from: truncateText(current.title, 200),
      to: truncateText(parsed.title, 200),
    };
  }

  if (parsed.description !== undefined) {
    const next = parsed.description ?? null;
    const prev = current.description ?? null;
    if (next !== prev) {
      out.description = {
        from: prev ? truncateText(prev, 200) : null,
        to: next ? truncateText(next, 200) : null,
      };
    }
  }

  if (parsed.columnId !== undefined && parsed.columnId !== current.columnId) {
    const ids = [current.columnId, parsed.columnId].filter((id, i, a) => a.indexOf(id) === i);
    const nameById = new Map<string, string>();
    if (ids.length) {
      const rows = await db
        .select({ id: columns.id, name: columns.name })
        .from(columns)
        .where(inArray(columns.id, ids));
      for (const r of rows) nameById.set(r.id, r.name);
    }
    out.column = {
      from: nameById.get(current.columnId) ?? current.columnId,
      to: nameById.get(parsed.columnId) ?? parsed.columnId,
    };
  }

  if (parsed.priority !== undefined && parsed.priority !== current.priority) {
    out.priority = { from: current.priority, to: parsed.priority };
  }

  if (parsed.customerIds !== undefined) {
    const next = [...new Set(parsed.customerIds)];
    const prev = current.customerIds;
    if (sortedIdsKey(next) !== sortedIdsKey(prev)) {
      const ids = [...new Set([...prev, ...next])];
      const nameById = new Map<string, string>();
      if (ids.length) {
        const rows = await db
          .select({ id: customers.id, customerName: customers.customerName })
          .from(customers)
          .where(inArray(customers.id, ids));
        for (const r of rows) nameById.set(r.id, r.customerName);
      }
      const formatNames = (list: string[]) =>
        list.length
          ? list.map((id) => nameById.get(id) ?? id).join(", ")
          : null;
      out.customers = {
        from: formatNames(prev),
        to: formatNames(next),
      };
    }
  }

  if (parsed.dueDate !== undefined) {
    const nextKey = parsed.dueDate ? parsed.dueDate.slice(0, 10) : null;
    const prevKey = dueKey(current.dueDate);
    if (nextKey !== prevKey) {
      out.dueDate = { from: prevKey, to: nextKey };
    }
  }

  return Object.keys(out).length ? out : null;
}

/** Load current task fields needed for delegation diff. */
export async function getTaskSnapshotForDelegation(taskId: string): Promise<TaskSnapshotForDelegation | null> {
  const [row] = await db
    .select({
      title: tasks.title,
      description: tasks.description,
      columnId: tasks.columnId,
      priority: tasks.priority,
      dueDate: tasks.dueDate,
    })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);
  if (!row) return null;

  const customerRows = await db
    .select({ customerId: taskCustomers.customerId })
    .from(taskCustomers)
    .where(eq(taskCustomers.taskId, taskId));

  return {
    title: row.title,
    description: row.description ?? null,
    columnId: row.columnId,
    priority: row.priority,
    customerIds: customerRows.map((r) => r.customerId),
    dueDate: row.dueDate,
  };
}
