import dotenv from "dotenv";
import { randomUUID } from "node:crypto";
import { db } from "@/data/store";
import { boards, columns, organizations, tasks, workspaces } from "@/db/schema";

dotenv.config({ path: ".env.local" });

function generateOrgIdentifier(): string {
  const chars = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let result = "";
  for (let i = 0; i < 8; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set. Please set it in .env.local");
    process.exit(1);
  }

  console.log("Seeding demo data...");

  const orgId = randomUUID();
  const workspaceId = randomUUID();

  // Create org
  await db.insert(organizations).values({
    id: orgId,
    name: "Demo Org",
    organizationCode: "DEMO-ORG",
    orgIdentifier: generateOrgIdentifier(),
  });

  // Create workspace for the org
  await db.insert(workspaces).values({
    id: workspaceId,
    type: "organization",
    orgId,
    name: "Demo Org",
  });

  // Create board scoped to workspace
  const boardId = randomUUID();
  await db.insert(boards).values({ id: boardId, orgId, workspaceId, name: "Demo Board" });

  // Create columns
  const colIds = {
    todo: randomUUID(),
    inprogress: randomUUID(),
    done: randomUUID(),
  };
  await db.insert(columns).values([
    { id: colIds.todo, boardId, name: "To Do", position: 0 },
    { id: colIds.inprogress, boardId, name: "In Progress", position: 1 },
    { id: colIds.done, boardId, name: "Done", position: 2 },
  ]);

  // Create tasks scoped to workspace
  await db.insert(tasks).values([
    { orgId, workspaceId, boardId, columnId: colIds.todo, title: "Design wireframes", position: 0 },
    { orgId, workspaceId, boardId, columnId: colIds.todo, title: "Draft PRD", position: 1 },
    { orgId, workspaceId, boardId, columnId: colIds.inprogress, title: "Build auth flow", position: 0 },
    { orgId, workspaceId, boardId, columnId: colIds.done, title: "Set up repo", position: 0 },
  ]);

  console.log("Seed complete.");
  console.log(`Org ID: ${orgId}`);
  console.log(`Workspace ID: ${workspaceId}`);
  console.log(`Board ID: ${boardId}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
