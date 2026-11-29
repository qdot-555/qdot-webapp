import { eq, inArray } from "drizzle-orm";
import { customers, taskCustomers } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";

export type TaskCustomerLite = {
  id: string;
  customerName: string;
  companyName?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  gstin?: string | null;
};

/**
 * Validate customers exist and belong to the board workspace.
 * Returns an error message, or null when valid.
 *
 * `allowRemovedIds` keeps existing task links when a customer was later
 * removed from the account. New links to removed customers are rejected.
 */
export async function validateTaskCustomerIds(
  db: DbExecutor,
  customerIds: string[],
  boardWorkspaceId: string | null,
  options?: { allowRemovedIds?: Iterable<string> }
): Promise<string | null> {
  if (customerIds.length === 0) return null;

  const uniqueIds = [...new Set(customerIds)];
  const allowRemoved = new Set(options?.allowRemovedIds ?? []);
  const rows = await db
    .select({
      id: customers.id,
      workspaceId: customers.workspaceId,
      removedAt: customers.removedAt,
    })
    .from(customers)
    .where(inArray(customers.id, uniqueIds));

  if (rows.length !== uniqueIds.length) {
    return "One or more customers were not found";
  }
  for (const row of rows) {
    if (row.removedAt && !allowRemoved.has(row.id)) {
      return "Cannot link a customer that was removed from the account";
    }
    if (row.workspaceId !== boardWorkspaceId) {
      return "Customer not found or does not belong to this board's workspace";
    }
  }
  return null;
}

/** Replace all customer links for a task (delete missing + insert new). */
export async function syncTaskCustomers(
  db: DbExecutor,
  taskId: string,
  customerIds: string[]
): Promise<void> {
  const uniqueIds = [...new Set(customerIds)];

  await db.delete(taskCustomers).where(eq(taskCustomers.taskId, taskId));

  if (uniqueIds.length === 0) return;

  await db.insert(taskCustomers).values(
    uniqueIds.map((customerId) => ({
      taskId,
      customerId,
    }))
  );
}

/** Load customer links for many tasks, grouped by task id. */
export async function loadTaskCustomersByTaskIds(
  db: DbExecutor,
  taskIds: string[]
): Promise<Map<string, TaskCustomerLite[]>> {
  const map = new Map<string, TaskCustomerLite[]>();
  if (taskIds.length === 0) return map;

  const rows = await db
    .select({
      taskId: taskCustomers.taskId,
      id: customers.id,
      customerName: customers.customerName,
      companyName: customers.companyName,
      email: customers.email,
      phoneNumber: customers.phoneNumber,
      gstin: customers.gstin,
    })
    .from(taskCustomers)
    .innerJoin(customers, eq(customers.id, taskCustomers.customerId))
    .where(inArray(taskCustomers.taskId, taskIds));

  for (const row of rows) {
    const list = map.get(row.taskId) ?? [];
    list.push({
      id: row.id,
      customerName: row.customerName,
      companyName: row.companyName,
      email: row.email,
      phoneNumber: row.phoneNumber,
      gstin: row.gstin,
    });
    map.set(row.taskId, list);
  }
  return map;
}

export async function copyTaskCustomers(
  tx: DbExecutor,
  args: {
    taskMap: Map<string, string>;
    links: { taskId: string; customerId: string }[];
  }
): Promise<void> {
  const { taskMap, links } = args;
  const rows: Array<{ taskId: string; customerId: string }> = [];
  for (const link of links) {
    const newTaskId = taskMap.get(link.taskId);
    if (!newTaskId) continue;
    rows.push({
      taskId: newTaskId,
      customerId: link.customerId,
    });
  }
  if (rows.length > 0) {
    await tx.insert(taskCustomers).values(rows);
  }
}

/** Fetch contact fields for fan-out email/notify. */
export async function loadCustomersForNotify(
  db: DbExecutor,
  customerIds: string[]
): Promise<
  { id: string; email: string | null; customerName: string; userId: string | null }[]
> {
  if (customerIds.length === 0) return [];
  return db
    .select({
      id: customers.id,
      email: customers.email,
      customerName: customers.customerName,
      userId: customers.userId,
    })
    .from(customers)
    .where(inArray(customers.id, [...new Set(customerIds)]));
}

/** User ids that are linked to at least one customer portal account. */
export async function loadCustomerUserIdSet(
  db: DbExecutor,
  userIds: string[]
): Promise<Set<string>> {
  const unique = [...new Set(userIds)].filter(Boolean);
  if (unique.length === 0) return new Set();
  const rows = await db
    .select({ userId: customers.userId })
    .from(customers)
    .where(inArray(customers.userId, unique));
  const out = new Set<string>();
  for (const row of rows) {
    if (row.userId) out.add(row.userId);
  }
  return out;
}
