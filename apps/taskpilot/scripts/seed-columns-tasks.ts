import dotenv from "dotenv";
import postgres from "postgres";

dotenv.config({ path: ".env.local" });

async function main() {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
  const boards = await sql<{ id: string; org_id: string }[]>`select id, org_id from public.boards order by created_at asc limit 1`;
  if (boards.length === 0) {
    console.error("No boards found. Please create a board first.");
    process.exit(1);
  }
  const { id: boardId, org_id: orgId } = boards[0];

  const colCount = await sql<{ c: number }[]>`select count(*)::int as c from public."columns" where board_id = ${boardId}`;
  if (colCount[0].c > 0) {
    console.log("Columns already exist for board, skipping column insert.");
  } else {
    const [todoId, inprogId, doneId] = await sql<{ id: string }[]>`
      with ids as (
        select gen_random_uuid() id
        union all select gen_random_uuid()
        union all select gen_random_uuid()
      ) select id from ids
    `;
    await sql`
      insert into public."columns" (id, board_id, name, position) values
      (${todoId.id}, ${boardId}, 'To Do', 0),
      (${inprogId.id}, ${boardId}, 'In Progress', 1),
      (${doneId.id}, ${boardId}, 'Done', 2)
    `;
    console.log("Inserted columns for board", boardId);

    await sql`
      insert into public.tasks (org_id, board_id, column_id, title, position) values
      (${orgId}, ${boardId}, ${todoId.id}, 'Design wireframes', 0),
      (${orgId}, ${boardId}, ${todoId.id}, 'Draft PRD', 1),
      (${orgId}, ${boardId}, ${inprogId.id}, 'Build auth flow', 0),
      (${orgId}, ${boardId}, ${doneId.id}, 'Set up repo', 0)
    `;
    console.log("Inserted sample tasks.");
  }

  await sql.end({ timeout: 1 });
}

main().catch((e) => { console.error(e); process.exit(1); });

