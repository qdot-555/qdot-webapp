import postgres from "postgres";
import * as dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

const sql = postgres(process.env.DATABASE_URL, { max: 1, ssl: "require" });

async function main() {
  console.log("=== APPLYING PHASE 5H MIGRATION 0072 ===");

  // 1. Verify pre-check
  const [tableExists] = await sql`
    SELECT EXISTS (
      SELECT FROM information_schema.tables 
      WHERE table_schema = 'public' 
        AND table_name = 'task_collaborator_invitations'
    ) AS exists
  `;

  if (tableExists?.exists) {
    const [rowCount] = await sql`SELECT count(*)::int AS count FROM task_collaborator_invitations`;
    console.log(`Pre-check: task_collaborator_invitations row count = ${rowCount.count}`);
    if (rowCount.count > 0) {
      throw new Error(`Gate 3 safety violation: task_collaborator_invitations has ${rowCount.count} rows! Expected 0.`);
    }

    // Check referencing foreign keys
    const referencingFks = await sql`
      SELECT
        tc.table_name, kcu.column_name,
        ccu.table_name AS foreign_table_name,
        ccu.column_name AS foreign_column_name
      FROM information_schema.table_constraints AS tc
      JOIN information_schema.key_column_usage AS kcu
        ON tc.constraint_name = kcu.constraint_name
      JOIN information_schema.constraint_column_usage AS ccu
        ON ccu.constraint_name = tc.constraint_name
      WHERE tc.constraint_type = 'FOREIGN KEY'
        AND ccu.table_name = 'task_collaborator_invitations'
    `;
    if (referencingFks.length > 0) {
      throw new Error(`Gate 3 safety violation: Foreign keys referencing task_collaborator_invitations found: ${JSON.stringify(referencingFks)}`);
    }

    // 2. Perform drop inside transaction
    console.log("Executing DROP TABLE task_collaborator_invitations inside transaction...");
    await sql.begin(async (tx) => {
      await tx`DROP TABLE IF EXISTS "task_collaborator_invitations"`;
    });
    console.log("DROP TABLE completed successfully.");
  } else {
    console.log("task_collaborator_invitations already does not exist.");
  }

  // 3. Post-check database invariants
  console.log("Verifying post-cleanup database invariants...");
  const [tasksCount] = await sql`SELECT count(*)::int AS count FROM tasks`;
  const [orgsCount] = await sql`SELECT count(*)::int AS count FROM organizations`;
  const [delegationsCount] = await sql`SELECT count(*)::int AS count FROM task_delegations`;
  const [activeDelegationsCount] = await sql`SELECT count(*)::int AS count FROM task_delegations WHERE status = 'active'`;
  const [collabsCount] = await sql`SELECT count(*)::int AS count FROM task_collaborators`;
  const [rosterCount] = await sql`SELECT count(*)::int AS count FROM contractor_roster`;
  const [assigneesCount] = await sql`SELECT count(*)::int AS count FROM task_assignees`;
  const [archivedClonesCount] = await sql`
    SELECT count(*)::int AS count FROM tasks 
    WHERE id IN ('874aff31-bae4-401f-a652-af4369777a7b', '47305020-875c-4387-a118-069f1a430423')
  `;

  console.log("Post-cleanup counts:", {
    tasks: tasksCount.count,
    organizations: orgsCount.count,
    task_delegations: delegationsCount.count,
    active_task_delegations: activeDelegationsCount.count,
    task_collaborators: collabsCount.count,
    contractor_roster: rosterCount.count,
    task_assignees: assigneesCount.count,
    archived_clones: archivedClonesCount.count,
  });

  if (tasksCount.count !== 125) throw new Error(`Tasks count changed: ${tasksCount.count} !== 125`);
  if (orgsCount.count !== 18) throw new Error(`Organizations count changed: ${orgsCount.count} !== 18`);
  if (delegationsCount.count !== 3) throw new Error(`Delegations count changed: ${delegationsCount.count} !== 3`);
  if (activeDelegationsCount.count !== 3) throw new Error(`Active delegations count changed: ${activeDelegationsCount.count} !== 3`);
  if (collabsCount.count !== 4) throw new Error(`Task collaborators count changed: ${collabsCount.count} !== 4`);
  if (rosterCount.count !== 3) throw new Error(`Contractor roster count changed: ${rosterCount.count} !== 3`);
  if (assigneesCount.count !== 82) throw new Error(`Task assignees count changed: ${assigneesCount.count} !== 82`);
  if (archivedClonesCount.count !== 2) throw new Error(`Archived clones count changed: ${archivedClonesCount.count} !== 2`);

  console.log("All invariants PASSED! Migration 0072 applied cleanly.");
  await sql.end();
}

main().catch((err) => {
  console.error("Migration 0072 failed:", err);
  process.exit(1);
});
