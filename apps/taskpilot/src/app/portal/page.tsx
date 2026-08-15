import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { tasks, boards, customers, workspaces, taskCustomers } from "@/db/schema";
import { eq, inArray } from "drizzle-orm";
import { portalCustomerForUser } from "@/lib/customers/portal";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { LayoutDashboard } from "lucide-react";

export default async function PortalPage() {
  const user = await getServerUser();
  if (!user) redirect("/login");

  const myCustomers = await db
    .select({ id: customers.id })
    .from(customers)
    .where(portalCustomerForUser(user.id));

  if (myCustomers.length === 0) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="mb-4 rounded-lg border border-primary/15 bg-primary/5 px-4 py-3" data-tour="portal-header">
          <h1 className="text-xl font-semibold text-primary">Customer Portal</h1>
        </div>
        <div data-tour="portal-boards">
        <p className="text-muted-foreground mb-4">
          You don&apos;t have any customer boards yet. When tasks are created for you and your contact invites you to the portal, you&apos;ll see them here.
        </p>
        <Link href="/dashboard">
          <Button variant="outline">
            <LayoutDashboard className="mr-2 h-4 w-4" />
            Go to Dashboard
          </Button>
        </Link>
        </div>
      </div>
    );
  }

  const customerIds = myCustomers.map((c) => c.id);
  const boardIdsRows = await db
    .selectDistinct({ boardId: tasks.boardId })
    .from(tasks)
    .innerJoin(taskCustomers, eq(taskCustomers.taskId, tasks.id))
    .where(inArray(taskCustomers.customerId, customerIds));
  const distinctBoardIds = [...new Set(boardIdsRows.map((b) => b.boardId))];

  let boardsList: { id: string; name: string; workspaceName?: string | null }[] = [];
  let groupedByWorkspace: { workspaceId: string; workspaceName: string; boards: { id: string; name: string }[] }[] = [];

  if (distinctBoardIds.length > 0) {
    const boardRows = await db
      .select({ id: boards.id, name: boards.name, workspaceId: boards.workspaceId })
      .from(boards)
      .where(inArray(boards.id, distinctBoardIds));

    const workspaceIds = [...new Set(boardRows.map((b) => b.workspaceId).filter(Boolean))] as string[];
    const workspaceNames: Record<string, string> = {};
    if (workspaceIds.length > 0) {
      const wsRows = await db
        .select({ id: workspaces.id, name: workspaces.name })
        .from(workspaces)
        .where(inArray(workspaces.id, workspaceIds));
      for (const w of wsRows) workspaceNames[w.id] = w.name;
    }

    const grouped: Record<string, { id: string; name: string }[]> = {};
    for (const b of boardRows) {
      const wsId = b.workspaceId ?? "unknown";
      if (!grouped[wsId]) grouped[wsId] = [];
      grouped[wsId].push({ id: b.id, name: b.name });
    }

    boardsList = boardRows.map((b) => ({
      id: b.id,
      name: b.name,
      workspaceName: b.workspaceId ? workspaceNames[b.workspaceId] : null,
    }));
    groupedByWorkspace = Object.entries(grouped).map(([wsId, boardsInGroup]) => ({
      workspaceId: wsId,
      workspaceName: workspaceNames[wsId] ?? "Unknown",
      boards: boardsInGroup,
    }));
  }

  if (boardsList.length === 0) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="mb-4 rounded-lg border border-primary/15 bg-primary/5 px-4 py-3" data-tour="portal-header">
          <h1 className="text-xl font-semibold text-primary">Customer Portal</h1>
        </div>
        <div data-tour="portal-boards">
        <p className="text-muted-foreground mb-4">
          No boards with your tasks yet. When tasks are created for you, they&apos;ll appear here.
        </p>
        <Link href="/dashboard">
          <Button variant="outline">
            <LayoutDashboard className="mr-2 h-4 w-4" />
            Go to Dashboard
          </Button>
        </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <div className="mb-4 rounded-lg border border-primary/15 bg-primary/5 px-4 py-3" data-tour="portal-header">
        <h1 className="text-xl font-semibold text-primary">Your Boards</h1>
      </div>
      <p className="text-muted-foreground text-sm mb-6">
        Boards that contain tasks created for you. View only — you cannot edit or move tasks.
      </p>
      <div className="space-y-6" data-tour="portal-boards">
        {groupedByWorkspace.length > 0 ? (
          groupedByWorkspace.map((group) => (
            <div key={group.workspaceId}>
              <h2 className="text-sm font-medium text-muted-foreground mb-2">{group.workspaceName}</h2>
              <div className="space-y-2">
                {group.boards.map((b) => (
                  <Link key={b.id} href={`/portal/board/${b.id}`}>
                    <Button variant="outline" className="w-full justify-start border-primary/20 hover:bg-primary/5 hover:text-primary">
                      {b.name}
                    </Button>
                  </Link>
                ))}
              </div>
            </div>
          ))
        ) : (
          <div className="space-y-2">
            {boardsList.map((b) => (
              <Link key={b.id} href={`/portal/board/${b.id}`}>
                <Button variant="outline" className="w-full justify-start border-primary/20 hover:bg-primary/5 hover:text-primary">
                  {b.name}
                </Button>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
