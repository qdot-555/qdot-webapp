import * as dotenv from "dotenv";
import { resolve } from "node:path";
dotenv.config({ path: resolve(__dirname, "../.env.local") });

async function main() {
  const { db } = await import("../src/data/store");
  const { tasks, taskCollaborators } = await import("../src/db/schema");
  const { syncCrossOrgTaskDelegation } = await import("../src/lib/tasks/cross-org-delegation");
  const { eq, isNotNull } = await import("drizzle-orm");

  const allTasks = await db.select({ id: tasks.id, orgId: tasks.orgId }).from(tasks).where(isNotNull(tasks.orgId));
  for (const t of allTasks) {
    if (!t.orgId) continue;
    const collabs = await db.select({ userId: taskCollaborators.userId }).from(taskCollaborators).where(eq(taskCollaborators.taskId, t.id));
    if (collabs.length > 0) {
      console.log(`Syncing task ${t.id} with ${collabs.length} collaborators...`);
      await syncCrossOrgTaskDelegation(db, {
        sourceTaskId: t.id,
        sourceOrgId: t.orgId,
        collaboratorUserIds: collabs.map((c) => c.userId),
        delegatorUserId: collabs[0].userId,
      });
    }
  }
  console.log("Done syncing cross-org delegation!");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
