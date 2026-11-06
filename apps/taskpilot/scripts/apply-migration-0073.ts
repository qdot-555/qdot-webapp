/**
 * Apply drizzle/0073_legacy_collaboration_convergence.sql and run idempotent legacy collaboration backfill.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import * as dotenv from "dotenv";

dotenv.config({ path: resolve(__dirname, "../.env.local") });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");

  const isDryRun = process.argv.includes("--dry-run");

  // 1. Apply SQL comments and deprecation metadata (skip in dry-run mode to ensure zero database modifications)
  if (!isDryRun) {
    const sqlPath = resolve(__dirname, "../drizzle/0073_legacy_collaboration_convergence.sql");
    const body = readFileSync(sqlPath, "utf8");
    const sql = postgres(url, { max: 1, ssl: { rejectUnauthorized: false } });

    try {
      await sql.unsafe(body);
      console.log("Applied 0073_legacy_collaboration_convergence.sql successfully.");
    } finally {
      await sql.end({ timeout: 5 });
    }
  } else {
    console.log("Dry run mode: Skipping SQL DDL execution (no database changes).");
  }

  // 2. Run idempotent legacy backfill audit
  const { db } = await import("../src/data/store");
  const {
    auditLegacyCollaborationData,
    migrateLegacyCollaborations,
  } = await import("../src/lib/tasks/delegation-migration");

  console.log("Auditing legacy collaboration records...");
  const { report: auditReport } = await auditLegacyCollaborationData(db);
  console.log("Preliminary Audit Summary:", {
    totalLegacyRecords: auditReport.totalLegacyRecords,
    categoryCounts: auditReport.categoryCounts,
    convertiblePreliminaryCount: auditReport.convertibleCount,
    alreadyMigratedCount: auditReport.alreadyMigratedCount,
    ambiguousCount: auditReport.ambiguousCount,
    clonedTasksCount: auditReport.clonedTasks.length,
  });

  if (isDryRun) {
    console.log("Executing dry run with shared final candidate validation...");
    const dryRunResult = await migrateLegacyCollaborations(db, { dryRun: true });

    console.log("=== FINAL DRY-RUN CANDIDATE DECISIONS ===");
    for (const d of dryRunResult.candidateDecisions ?? []) {
      console.log(`- Candidate ${d.legacyId} (Task: ${d.taskId}): [${d.decision}] ${d.reason}`);
    }

    const validatedCandidates = dryRunResult.candidateDecisions ?? [];
    const wouldConvertList = validatedCandidates.filter((d) => d.decision === "WOULD_CONVERT");
    const alreadyExistsList = validatedCandidates.filter((d) => d.decision === "ALREADY_EXISTS");
    const targetIsOwnerList = validatedCandidates.filter((d) => d.decision === "TARGET_IS_OWNER");
    const ambiguousList = validatedCandidates.filter((d) => d.decision === "AMBIGUOUS" || d.decision === "INVALID_PARENT");

    const totalDatasetConvertible = wouldConvertList.length + alreadyExistsList.length;

    console.log("=== FINAL DRY-RUN ACTIONABLE PREDICTION ===");
    console.log(JSON.stringify({
      recordsThatWouldBeConverted: totalDatasetConvertible,
      recordsAlreadyExistingInDb: alreadyExistsList.length,
      newlyConvertiblePendingInsertion: wouldConvertList.length,
      rejectedRecordsTargetIsOwner: targetIsOwnerList.length,
      ambiguousRecordsReviewRequired: ambiguousList.length,
      invalidRecordsSkipped: dryRunResult.skippedCount,
      candidateDecisions: validatedCandidates.map((d) => ({
        id: d.legacyId,
        taskId: d.taskId,
        decision: d.decision,
        reason: d.reason,
      })),
    }, null, 2));

    console.log("Dry run mode: Zero database records created or modified.");
    return;
  }

  console.log("Executing idempotent backfill to task_delegations...");
  const migrationResult = await migrateLegacyCollaborations(db, { dryRun: false });
  console.log("Migration completed:", {
    migratedCount: migrationResult.migratedCount,
    skippedCount: migrationResult.skippedCount,
    ambiguousCount: migrationResult.ambiguousCount,
    errors: migrationResult.errors,
  });
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
