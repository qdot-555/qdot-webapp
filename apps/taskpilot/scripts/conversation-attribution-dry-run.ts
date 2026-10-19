/**
 * DRY RUN ONLY — reports how legacy conversation messages would be attributed by a backfill of
 * migration 0073. It never writes:
 *   - it runs inside a READ ONLY transaction (PostgreSQL rejects any write in it);
 *   - it reads no message bodies and prints only counts, reasons and task ids.
 *
 * The target must be given explicitly; DATABASE_URL and .env files are deliberately ignored:
 *   npx tsx scripts/conversation-attribution-dry-run.ts --database-url <url> [--by-task]
 *
 * Evidence rules: src/lib/conversation/attribution-backfill.ts.
 */
import postgres from "postgres";
import {
  classifyLegacyMessage,
  type BackfillEdge,
  type BackfillMembership,
  type BackfillReason,
} from "../src/lib/conversation/attribution-backfill";

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] ?? null : null;
}

async function main() {
  const url = arg("--database-url");
  if (!url) {
    console.error("Refusing to run: pass --database-url explicitly (environment variables are ignored).");
    process.exit(2);
  }
  const byTask = process.argv.includes("--by-task");
  const target = new URL(url);
  console.log(`Dry run (read-only) against ${target.hostname}:${target.port || "5432"}${target.pathname}`);

  const sql = postgres(url, { max: 1, prepare: false });
  try {
    const report = await sql.begin("read only", async (tx) => {
      await tx`set local statement_timeout = '120s'`;
      const [cols] = await tx`
        select count(*)::int as n from information_schema.columns
        where table_schema = current_schema() and table_name = 'task_conversation_messages'
          and column_name in ('author_org_id', 'author_seat', 'author_delegation_id')`;
      const migrated = cols.n === 3;

      const messages = migrated
        ? await tx`select m.id, m.task_id, m.author_user_id, m.created_at, t.org_id
                   from task_conversation_messages m join tasks t on t.id = m.task_id
                   where m.author_seat is null`
        : await tx`select m.id, m.task_id, m.author_user_id, m.created_at, t.org_id
                   from task_conversation_messages m join tasks t on t.id = m.task_id`;

      const taskIds = [...new Set(messages.map((m) => m.task_id as string))];
      const authorIds = [...new Set(messages.map((m) => m.author_user_id as string))];
      const edges = taskIds.length
        ? await tx`select id, task_id, delegated_to_org_id, delegated_by_org_id, status, created_at, updated_at, revoked_at
                   from task_delegations where task_id in ${tx(taskIds)}`
        : [];
      const memberships = authorIds.length
        ? await tx`select user_id, org_id, role, created_at, updated_at from memberships where user_id in ${tx(authorIds)}`
        : [];
      const customerLinks = taskIds.length && authorIds.length
        ? await tx`select tc.task_id, c.user_id, c.created_at
                   from task_customers tc join customers c on c.id = tc.customer_id
                   where tc.task_id in ${tx(taskIds)} and c.user_id in ${tx(authorIds)}`
        : [];

      const edgesByTask = new Map<string, BackfillEdge[]>();
      for (const e of edges) {
        const list = edgesByTask.get(e.task_id) ?? [];
        list.push({
          id: e.id,
          delegatedToOrgId: e.delegated_to_org_id,
          delegatedByOrgId: e.delegated_by_org_id,
          status: e.status,
          createdAt: new Date(e.created_at),
          updatedAt: new Date(e.updated_at),
          revokedAt: e.revoked_at ? new Date(e.revoked_at) : null,
        });
        edgesByTask.set(e.task_id, list);
      }
      const membershipsByUser = new Map<string, BackfillMembership[]>();
      for (const m of memberships) {
        const list = membershipsByUser.get(m.user_id) ?? [];
        list.push({ orgId: m.org_id, role: m.role, createdAt: new Date(m.created_at), updatedAt: new Date(m.updated_at) });
        membershipsByUser.set(m.user_id, list);
      }

      const totals = new Map<BackfillReason, number>();
      const perTask = new Map<string, Map<BackfillReason, number>>();
      for (const m of messages) {
        const { reason } = classifyLegacyMessage({
          createdAt: new Date(m.created_at),
          ownerOrgId: m.org_id ?? null,
          edges: edgesByTask.get(m.task_id) ?? [],
          memberships: membershipsByUser.get(m.author_user_id) ?? [],
          customerLinkCreatedAt: customerLinks
            .filter((c) => c.task_id === m.task_id && c.user_id === m.author_user_id)
            .map((c) => new Date(c.created_at)),
        });
        totals.set(reason, (totals.get(reason) ?? 0) + 1);
        const t = perTask.get(m.task_id) ?? new Map<BackfillReason, number>();
        t.set(reason, (t.get(reason) ?? 0) + 1);
        perTask.set(m.task_id, t);
      }
      return { migrated, messageCount: messages.length, taskCount: taskIds.length, totals, perTask };
    });

    console.log(`Attribution columns present: ${report.migrated ? "yes (only unattributed messages counted)" : "no (all messages are legacy)"}`);
    console.log(`Legacy messages: ${report.messageCount} on ${report.taskCount} tasks`);
    const groups: Array<[string, (r: string) => boolean]> = [
      ["Confidently attributable", (r) => r.startsWith("attributable_")],
      ["Ambiguous (left unattributed)", (r) => r.startsWith("ambiguous_")],
      ["Unattributable (left unattributed)", (r) => r.startsWith("unattributable_")],
      ["Not applicable", (r) => r.startsWith("not_applicable")],
    ];
    for (const [label, match] of groups) {
      const rows = [...report.totals].filter(([r]) => match(r));
      console.log(`\n${label}: ${rows.reduce((n, [, c]) => n + c, 0)}`);
      for (const [r, c] of rows.sort()) console.log(`  ${r.padEnd(42)} ${c}`);
    }
    if (byTask) {
      console.log("\nBy task:");
      for (const [taskId, counts] of report.perTask) {
        console.log(`  ${taskId}  ${[...counts].map(([r, c]) => `${r}=${c}`).join("  ")}`);
      }
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error("Dry run failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
