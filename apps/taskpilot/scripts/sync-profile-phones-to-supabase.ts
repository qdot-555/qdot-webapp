/**
 * One-time script: sync profile phone numbers to Supabase auth.users and
 * audit duplicate phones in the profiles table.
 *
 * Usage:
 *   cd apps/taskpilot && tsx scripts/sync-profile-phones-to-supabase.ts
 *
 * Requires DATABASE_URL, NEXT_PUBLIC_SUPABASE_URL, and SUPABASE_SERVICE_ROLE_KEY
 * in .env.local (or the environment).
 */

import dotenv from "dotenv";
import { sql } from "drizzle-orm";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { syncPhoneToSupabaseAuth } from "@/lib/auth/sync-phone-to-supabase";

dotenv.config({ path: ".env.local" });

async function auditDuplicatePhones(): Promise<void> {
  const rows = await db.execute<{ phone_digits: string; count: string }>(sql`
    SELECT phone_digits, COUNT(*)::text AS count
    FROM profiles
    WHERE phone_digits IS NOT NULL AND phone_digits <> ''
    GROUP BY phone_digits
    HAVING COUNT(*) > 1
    ORDER BY COUNT(*) DESC
  `);

  if (rows.length === 0) {
    console.log("No duplicate phone_digits values found.");
    return;
  }

  console.warn(`Found ${rows.length} duplicate phone_digits value(s):`);
  for (const row of rows) {
    console.warn(`  phone_digits=${row.phone_digits} count=${row.count}`);
  }
}

async function syncAllProfilePhones(): Promise<void> {
  const rows = await db
    .select({
      userId: profiles.userId,
      email: profiles.email,
      phoneNumber: profiles.phoneNumber,
    })
    .from(profiles)
    .where(sql`${profiles.phoneNumber} IS NOT NULL AND ${profiles.phoneNumber} <> ''`);

  let synced = 0;
  let failed = 0;
  let skipped = 0;

  for (const row of rows) {
    if (!row.userId || !row.phoneNumber) {
      skipped += 1;
      continue;
    }

    const result = await syncPhoneToSupabaseAuth(row.userId, row.phoneNumber);
    if (result.ok) {
      synced += 1;
      console.log(`Synced ${row.email} (${row.phoneNumber})`);
    } else {
      failed += 1;
      console.error(`Failed ${row.email}: ${result.error}`);
    }
  }

  console.log(
    `\nDone. synced=${synced} failed=${failed} skipped=${skipped} total=${rows.length}`
  );
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set");
    process.exit(1);
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error("SUPABASE_SERVICE_ROLE_KEY is not set");
    process.exit(1);
  }

  console.log("=== Auditing duplicate phones ===");
  await auditDuplicatePhones();

  console.log("\n=== Syncing profile phones to Supabase auth.users ===");
  await syncAllProfilePhones();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
