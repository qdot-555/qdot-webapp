/**
 * Migration Script: Convert branchInfo JSON to branches table
 * 
 * This script migrates existing branch office data from the companyProfiles.branchInfo
 * JSONB field to proper records in the branches table with type='office'.
 * 
 * Usage:
 *   npx tsx scripts/migrate-branch-info-to-branches.ts [--dry-run]
 * 
 * Options:
 *   --dry-run    Preview changes without applying them
 */

import { db } from "../src/data/store";
import { companyProfiles, branches } from "../src/db/schema";
import { eq, sql } from "drizzle-orm";

// ============================================================================
// Types
// ============================================================================

interface LegacyBranchInfo {
  name: string;
  address?: string;
  phone?: string;
  email?: string;
}

interface MigrationResult {
  profileId: string;
  orgId: string;
  companyName: string;
  branchesFound: number;
  branchesCreated: number;
  errors: string[];
}

// ============================================================================
// Helper Functions
// ============================================================================

function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function ensureUniqueSlug(orgId: string, baseSlug: string): Promise<string> {
  let slug = baseSlug;
  let counter = 1;

  while (true) {
    const existing = await db
      .select({ id: branches.id })
      .from(branches)
      .where(
        sql`${branches.orgId} = ${orgId} AND ${branches.slug} = ${slug}`
      )
      .limit(1);

    if (existing.length === 0) break;
    slug = `${baseSlug}-${counter}`;
    counter++;
  }

  return slug;
}

// ============================================================================
// Migration Logic
// ============================================================================

async function migrateProfile(
  profile: any,
  dryRun: boolean,
  systemUserId: string
): Promise<MigrationResult> {
  const result: MigrationResult = {
    profileId: profile.id,
    orgId: profile.orgId || "unknown",
    companyName: profile.companyName || "Unknown Company",
    branchesFound: 0,
    branchesCreated: 0,
    errors: [],
  };

  // Parse branchInfo
  const branchInfo = profile.branchInfo as LegacyBranchInfo[] | null;
  if (!branchInfo || !Array.isArray(branchInfo) || branchInfo.length === 0) {
    return result;
  }

  result.branchesFound = branchInfo.length;

  // Skip if no orgId
  if (!profile.orgId) {
    result.errors.push("No orgId found - skipping migration");
    return result;
  }

  // Get max position for ordering
  const maxPositionResult = await db
    .select({ maxPos: sql<number>`coalesce(max(${branches.position}), -1)` })
    .from(branches)
    .where(
      sql`${branches.orgId} = ${profile.orgId} AND ${branches.type} = 'office'`
    );

  let nextPosition = (maxPositionResult[0]?.maxPos ?? -1) + 1;

  // Migrate each branch
  for (const branch of branchInfo) {
    try {
      if (!branch.name || branch.name.trim() === "") {
        result.errors.push("Skipped branch with empty name");
        continue;
      }

      // Check if branch already exists by name
      const existing = await db
        .select({ id: branches.id })
        .from(branches)
        .where(
          sql`${branches.orgId} = ${profile.orgId} 
              AND ${branches.type} = 'office' 
              AND ${branches.name} = ${branch.name}`
        )
        .limit(1);

      if (existing.length > 0) {
        result.errors.push(`Branch "${branch.name}" already exists - skipping`);
        continue;
      }

      const slug = await ensureUniqueSlug(profile.orgId, generateSlug(branch.name));

      // Build contact info for settings
      const contact: any = {};
      if (branch.address) contact.address = branch.address;
      if (branch.phone) contact.phone = branch.phone;
      if (branch.email) contact.email = branch.email;

      if (!dryRun) {
        await db.insert(branches).values({
          orgId: profile.orgId,
          name: branch.name,
          slug,
          description: null,
          type: "office",
          position: nextPosition,
          depth: 0,
          parentBranchId: null,
          path: null,
          settings: Object.keys(contact).length > 0 ? { contact } : {},
          isActive: true,
          createdByUserId: systemUserId,
        });
      }

      result.branchesCreated++;
      nextPosition++;
    } catch (error) {
      result.errors.push(`Error migrating "${branch.name}": ${String(error)}`);
    }
  }

  return result;
}

// ============================================================================
// Main Migration
// ============================================================================

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");

  console.log("=".repeat(80));
  console.log("Branch Info Migration Script");
  console.log("=".repeat(80));
  console.log(`Mode: ${dryRun ? "DRY RUN (no changes will be made)" : "LIVE MIGRATION"}`);
  console.log("");

  try {
    // Fetch all company profiles with branchInfo
    const profiles = await db
      .select({
        id: companyProfiles.id,
        orgId: companyProfiles.orgId,
        companyName: companyProfiles.companyName,
        branchInfo: companyProfiles.branchInfo,
        createdAt: companyProfiles.createdAt,
      })
      .from(companyProfiles)
      .where(sql`${companyProfiles.branchInfo} IS NOT NULL`);

    console.log(`Found ${profiles.length} company profile(s) with branch info\n`);

    if (profiles.length === 0) {
      console.log("✓ No profiles to migrate");
      return;
    }

    // Use a system user ID for created branches
    // In production, you might want to use the organization owner's ID
    const systemUserId = "00000000-0000-0000-0000-000000000000";

    const results: MigrationResult[] = [];

    for (const profile of profiles) {
      console.log(`Processing: ${profile.companyName} (${profile.id})`);
      const result = await migrateProfile(profile, dryRun, systemUserId);
      results.push(result);

      console.log(`  - Found ${result.branchesFound} branch(es)`);
      console.log(`  - ${dryRun ? "Would create" : "Created"} ${result.branchesCreated} office(s)`);
      if (result.errors.length > 0) {
        console.log(`  - Errors:`);
        result.errors.forEach((err) => console.log(`    • ${err}`));
      }
      console.log("");
    }

    // Summary
    console.log("=".repeat(80));
    console.log("Migration Summary");
    console.log("=".repeat(80));
    const totalFound = results.reduce((sum, r) => sum + r.branchesFound, 0);
    const totalCreated = results.reduce((sum, r) => sum + r.branchesCreated, 0);
    const totalErrors = results.reduce((sum, r) => sum + r.errors.length, 0);

    console.log(`Total branches found: ${totalFound}`);
    console.log(`Total offices ${dryRun ? "to create" : "created"}: ${totalCreated}`);
    console.log(`Total errors: ${totalErrors}`);

    if (dryRun) {
      console.log("\n⚠️  This was a DRY RUN. No changes were made.");
      console.log("Run without --dry-run to apply the migration.");
    } else {
      console.log("\n✓ Migration completed successfully!");
    }
  } catch (error) {
    console.error("\n❌ Migration failed:", error);
    process.exit(1);
  }
}

main();

