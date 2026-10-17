import { describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { taskDelegations, tasks } from "@/db/schema";
import { makeFakeDb } from "../helpers/fake-db";

describe("makeFakeDb", () => {
  it("renders terminal queries with the Postgres dialect and logs them", async () => {
    const db = makeFakeDb((q) => (q.table === "tasks" ? [{ id: "t1" }] : []));

    const rows = await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.id, "t1")).limit(1);
    await db
      .update(taskDelegations)
      .set({ status: "active" })
      .where(and(eq(taskDelegations.id, "d1"), eq(taskDelegations.status, "pending")));

    expect(rows).toEqual([{ id: "t1" }]);
    expect(db.log.map((q) => [q.op, q.table])).toEqual([
      ["select", "tasks"],
      ["update", "task_delegations"],
    ]);
    expect(db.log[1].sql).toContain('"task_delegations"."status" = $2');
    expect(db.log[1].params).toEqual(["d1", "pending"]);
    expect(db.log[1].set).toEqual({ status: "active" });
  });

  it("counts transactions and runs the callback against the same executor", async () => {
    const db = makeFakeDb(() => []);
    await db.transaction(async (tx: typeof db) => {
      await tx.select().from(tasks);
    });
    expect(db.transactions).toBe(1);
    expect(db.log[0].table).toBe("tasks");
  });
});
