/**
 * Backfill File Explorer index (+ Drive remap) for all organizations.
 *
 * Usage:
 *   cd apps/taskpilot && yarn files:backfill-all
 *   yarn files:backfill-all -- --force
 *   yarn files:backfill-all -- --org <orgId>
 *
 * Requires DATABASE_URL in .env.local (and Google Drive env if remap should run).
 *
 * Default: create/resume checkpoints; skip orgs already at phase "done".
 * --force: restart done orgs from index.
 */

import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local" });
loadEnv();

type Args = {
  force: boolean;
  orgId: string | null;
  maxRounds: number;
  drainOutbox: boolean;
};

function parseArgs(argv: string[]): Args {
  const args: Args = {
    force: false,
    orgId: null,
    maxRounds: 10_000,
    drainOutbox: true,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--force") args.force = true;
    else if (a === "--org") args.orgId = argv[++i] ?? null;
    else if (a === "--max-rounds") args.maxRounds = Number(argv[++i] ?? args.maxRounds);
    else if (a === "--no-outbox") args.drainOutbox = false;
  }
  return args;
}

async function backfillOrg(
  orgId: string,
  name: string,
  opts: Args
): Promise<{ phase: string; indexed: number; remapped: number; rounds: number }> {
  const {
    ensureBackfillCheckpoint,
    advanceBackfillForOrg,
    startOrResumeBackfill,
  } = await import("@/lib/files/backfill");
  const { eq } = await import("drizzle-orm");
  const { fileExplorerBackfillCheckpoint } = await import("@/db/schema");
  const { db } = await import("@/data/store");

  const label = name ? `${name} (${orgId})` : orgId;

  if (opts.force) {
    await startOrResumeBackfill(orgId);
  } else {
    const cp = await ensureBackfillCheckpoint(orgId);
    if (cp.phase === "done") {
      console.log(`  skip (already done): ${label}`);
      return { phase: "done", indexed: 0, remapped: 0, rounds: 0 };
    }
  }

  let rounds = 0;
  let last = { phase: "index", indexed: 0, remapped: 0 };

  while (rounds < opts.maxRounds) {
    rounds += 1;
    last = await advanceBackfillForOrg(orgId);
    if (rounds === 1 || rounds % 10 === 0 || last.phase === "done") {
      console.log(
        `  [${label}] round=${rounds} phase=${last.phase} indexed=${last.indexed} remapped=${last.remapped}`
      );
    }
    if (last.phase === "done") break;

    // Re-read checkpoint in case advance returned mid-phase with empty batch transitions
    const [cp] = await db
      .select()
      .from(fileExplorerBackfillCheckpoint)
      .where(eq(fileExplorerBackfillCheckpoint.orgId, orgId))
      .limit(1);
    if (cp?.phase === "done") {
      last = { ...last, phase: "done" };
      break;
    }
  }

  if (last.phase !== "done") {
    throw new Error(
      `Org ${orgId} did not finish within ${opts.maxRounds} rounds (phase=${last.phase})`
    );
  }

  return { ...last, rounds };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is required (.env.local)");
    process.exit(1);
  }

  const { db } = await import("@/data/store");
  const { organizations } = await import("@/db/schema");
  const { eq } = await import("drizzle-orm");
  const { processFileExplorerOutbox } = await import("@/lib/files/worker");

  const orgs = args.orgId
    ? await db
        .select({ id: organizations.id, name: organizations.name })
        .from(organizations)
        .where(eq(organizations.id, args.orgId))
    : await db
        .select({ id: organizations.id, name: organizations.name })
        .from(organizations)
        .orderBy(organizations.name);

  if (orgs.length === 0) {
    console.error(args.orgId ? `Org not found: ${args.orgId}` : "No organizations found");
    process.exit(1);
  }

  console.log(
    `File Explorer backfill: ${orgs.length} org(s)` +
      (args.force ? " [force restart]" : "") +
      (args.orgId ? ` [filter=${args.orgId}]` : "")
  );

  let done = 0;
  let skipped = 0;
  let failed = 0;

  for (const org of orgs) {
    console.log(`\n→ ${org.name ?? "(unnamed)"} ${org.id}`);
    try {
      const result = await backfillOrg(org.id, org.name, args);
      if (result.rounds === 0 && result.phase === "done") skipped += 1;
      else done += 1;
    } catch (e) {
      failed += 1;
      console.error(`  ERROR:`, e instanceof Error ? e.message : e);
    }
  }

  if (args.drainOutbox) {
    console.log("\nDraining file-explorer outbox…");
    let totalProcessed = 0;
    for (let i = 0; i < 50; i++) {
      const r = await processFileExplorerOutbox(50);
      totalProcessed += r.processed;
      if (r.processed === 0) break;
      console.log(`  outbox batch: processed=${r.processed} failed=${r.failed}`);
    }
    console.log(`  outbox total processed≈${totalProcessed}`);
  }

  console.log(`\nSummary: finished=${done} skipped=${skipped} failed=${failed}`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
