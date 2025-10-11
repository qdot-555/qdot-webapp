import dotenv from "dotenv";
import postgres from "postgres";

dotenv.config({ path: ".env.local" });

async function main() {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
  const boards = await sql<{ id: string; name: string }[]>`select id, name from public.boards limit 5`;
  const columns = await sql<{ id: string; name: string; board_id: string }[]>`select id, name, board_id from public."columns"`;
  const tasks = await sql<{ id: string; title: string; column_id: string; board_id: string }[]>`select id, title, column_id, board_id from public.tasks`;
  const counts = await sql<{ c: number; t: string }[]>`select 'org' t, count(*) c from public.organizations union all select 'boards', count(*) from public.boards union all select 'columns', count(*) from public."columns" union all select 'tasks', count(*) from public.tasks`;
  console.log(JSON.stringify({ boards, columnsCount: columns.length, tasksCount: tasks.length, counts }, null, 2));
  await sql.end({ timeout: 1 });
}

main().catch((e) => { console.error(e); process.exit(1); });

