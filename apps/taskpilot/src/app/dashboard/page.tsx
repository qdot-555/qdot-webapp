import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertCircle, Building2, CheckSquare, Clock, ShieldCheck, LayoutGrid, Plus, ArrowRight, RefreshCw } from "lucide-react";
import { getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { profiles, tasks, boards, workspaces, memberships, contractorRoster } from "@/db/schema";
import { eq, desc, and, or, ne, isNull, isNotNull, sql, inArray } from "drizzle-orm";
import { formatDisplayName } from "@/lib/format-display-name";
import { getDashboardGreeting } from "@/lib/dashboard-greeting";
import { liveDelegationEdgeCondition, taskAssigneeVisibilityCondition } from "@/lib/tasks/visibility";
import { excludeArchivedClonesCondition } from "@/lib/tasks/clone-exclusion";
import HomeAssistant from "@/components/dashboard/HomeAssistant";
import { AssistantMascot } from "@/components/dashboard/AssistantMascot";
import { CARD_TONES } from "@/components/dashboard/spotlight";
import { HeroBackdrop } from "@/components/dashboard/HeroBackdrop";
import { GreetingRotator } from "@/components/dashboard/GreetingRotator";
import PendingInvitationsBanner from "@/components/invitations/PendingInvitationsBanner";
import PendingDelegationsBanner from "@/components/collaborators/PendingDelegationsBanner";
import { DelegatedTasksSection } from "@/components/collaborators/DelegatedTasksSection";
import { DELEGATED_BOARD_LABEL } from "@/lib/tasks/collaboration-display";
import { WorkspaceSwitchRedirect } from "@/components/workspace/WorkspaceSwitchRedirect";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { columns, organizations, taskDelegations } from "@/db/schema";
import { standardBoardCondition } from "@/lib/boards/board-kind";

export default async function DashboardPage() {
  const ctx = await getUserContext();

  let profileIncomplete = false;

  if (ctx?.id) {
    const profileRow = await db
      .select({
        displayName: profiles.displayName,
        phoneNumber: profiles.phoneNumber,
        pinCode: profiles.pinCode,
      })
      .from(profiles)
      .where(eq(profiles.userId, ctx.id))
      .limit(1)
      .then((rows) => rows[0]);

    profileIncomplete =
      !profileRow?.phoneNumber?.trim() || !profileRow?.pinCode?.trim();
  }

  const rawName =
    ctx?.profile?.displayName?.trim() || ctx?.email?.split("@")[0] || "";
  const fullName = formatDisplayName(rawName);
  const firstName = fullName.split(/\s+/)[0] ?? "";
  const greeting = getDashboardGreeting();

  const activeWs = ctx?.activeWorkspace;
  const isCollaborator = activeWs?.role === "collaborator";
  const workspaceName = activeWs?.name || "Workspace";

  // Discover caller's active organization memberships
  const userMemberships = ctx?.id
    ? await db
        .select({ orgId: memberships.orgId, role: memberships.role })
        .from(memberships)
        .where(
          and(
            eq(memberships.userId, ctx.id),
            eq(memberships.status, "active")
          )
        )
    : [];
  const userOrgIds = userMemberships.map((m) => m.orgId);

  const workspaceFilter = activeWs?.orgId
    ? or(
        eq(boards.workspaceId, activeWs.id),
        eq(boards.orgId, activeWs.orgId)
      )
    : eq(boards.workspaceId, activeWs?.id ?? "");

  let personalWorkspace: { id: string; name: string } | null = null;
  if (isCollaborator && ctx?.id) {
    const [pWs] = await db
      .select({ id: workspaces.id, name: workspaces.name })
      .from(workspaces)
      .where(
        and(
          eq(workspaces.type, "personal"),
          eq(workspaces.ownerUserId, ctx.id)
        )
      )
      .limit(1);
    personalWorkspace = pWs || null;
  }

  let workspaceBoards: Array<{
    id: string;
    name: string;
    updatedAt: Date;
  }> = [];

  let activeDelegatedTasks: Array<{
    id: string;
    title: string;
    priority: "low" | "medium" | "high" | "urgent";
    dueDate: string | null;
    updatedAt: string;
    boardId: string;
    boardName: string;
    columnId: string;
    columnName: string;
    delegatedByOrgId: string;
    delegatedByOrgName: string;
  }> = [];

  if (activeWs?.orgId) {
    // If collaborator, query tasks delegated from this workspace's org to user's orgs.
    // If native org member, query tasks delegated to this workspace's org from partners.
    const delegationFilter = isCollaborator
      ? and(
          eq(taskDelegations.delegatedByOrgId, activeWs.orgId),
          userOrgIds.length > 0 ? inArray(taskDelegations.delegatedToOrgId, userOrgIds) : sql`false`,
          eq(taskDelegations.status, "active"),
          liveDelegationEdgeCondition(taskDelegations.id),
          excludeArchivedClonesCondition()
        )
      : and(
          eq(taskDelegations.delegatedToOrgId, activeWs.orgId),
          eq(taskDelegations.status, "active"),
          liveDelegationEdgeCondition(taskDelegations.id),
          excludeArchivedClonesCondition(),
          // Owners and admins see every task shared with the organization; members and viewers
          // only the ones they are assigned to.
          activeWs.role === "owner" || activeWs.role === "admin"
            ? undefined
            : sql`exists (select 1 from task_assignees ta where ta.task_id = ${tasks.id} and ta.user_id = ${ctx!.id})`
        );

    const rows = await db
      .select({
        id: tasks.id,
        title: tasks.title,
        priority: tasks.priority,
        dueDate: tasks.dueDate,
        updatedAt: tasks.updatedAt,
        boardId: tasks.boardId,
        boardName: boards.name,
        workspaceId: tasks.workspaceId,
        columnId: tasks.columnId,
        columnName: columns.name,
        delegatedByOrgId: taskDelegations.delegatedByOrgId,
        delegatedByOrgName: organizations.name,
      })
      .from(taskDelegations)
      .innerJoin(tasks, eq(tasks.id, taskDelegations.taskId))
      .leftJoin(boards, eq(boards.id, tasks.boardId))
      .leftJoin(columns, eq(columns.id, tasks.columnId))
      .leftJoin(organizations, eq(organizations.id, taskDelegations.delegatedByOrgId))
      .where(delegationFilter)
      .orderBy(desc(tasks.updatedAt));

    activeDelegatedTasks = rows.map((r) => ({
      id: r.id,
      title: r.title,
      priority: (r.priority as "low" | "medium" | "high" | "urgent") || "medium",
      dueDate: r.dueDate ? r.dueDate.toISOString() : null,
      updatedAt: r.updatedAt ? r.updatedAt.toISOString() : new Date().toISOString(),
      boardId: r.boardId,
      // Tasks delegated to us live on another org's board: its name and workspace stay private.
      boardName: isCollaborator ? r.boardName || "Board" : DELEGATED_BOARD_LABEL,
      workspaceId: isCollaborator ? r.workspaceId : null,
      columnId: r.columnId,
      columnName: r.columnName || "In Progress",
      delegatedByOrgId: r.delegatedByOrgId,
      delegatedByOrgName: r.delegatedByOrgName || "Partner",
    }));
  }

  // Load team members for task assignment:
  // If collaborator, load members of the caller's OWN organization(s) so Apple's internal members are protected.
  // If native org member, load members of activeWs.orgId.
  let orgMembers: Array<{ userId: string; displayName: string; avatarUrl: string | null; role: string }> = [];
  const targetMemberOrgIds = isCollaborator ? userOrgIds : (activeWs?.orgId ? [activeWs.orgId] : []);

  if (targetMemberOrgIds.length > 0) {
    const memberRows = await db
      .select({
        userId: memberships.userId,
        role: memberships.role,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
      })
      .from(memberships)
      .innerJoin(profiles, eq(profiles.userId, memberships.userId))
      .where(and(inArray(memberships.orgId, targetMemberOrgIds), eq(memberships.status, "active")));

    const seenUserIds = new Set<string>();
    for (const m of memberRows) {
      if (!seenUserIds.has(m.userId)) {
        seenUserIds.add(m.userId);
        orgMembers.push({
          userId: m.userId,
          displayName: m.displayName || "Teammate",
          avatarUrl: m.avatarUrl,
          role: m.role,
        });
      }
    }
  }

  if (!isCollaborator && activeWs?.id) {
    workspaceBoards = await db
      .select({
        id: boards.id,
        name: boards.name,
        updatedAt: boards.updatedAt,
      })
      .from(boards)
      .where(and(workspaceFilter, standardBoardCondition()))
      .orderBy(desc(boards.updatedAt))
      .limit(6);
  }

  if (isCollaborator) {
    if (activeDelegatedTasks.length > 0) {
      redirect("/board");
    }

    return (
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:py-8 space-y-6">
        <header className="pt-6 sm:pt-10">
          <div className="flex items-center gap-2 mb-2">
            <Badge
              variant="outline"
              className="text-xs uppercase font-semibold text-amber-600 dark:text-amber-400 border-amber-500/30 bg-amber-500/10"
            >
              <Building2 className="mr-1 h-3 w-3" />
              {workspaceName} · Collaborator
            </Badge>
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            {workspaceName}
          </h1>
          <p className="mt-2 text-base text-muted-foreground">
            {fullName ? `Welcome, ${fullName}. ` : ""}You are collaborating on delegated tasks from {workspaceName}.
          </p>
        </header>

        <div className="rounded-2xl border border-dashed border-border/80 p-8 sm:p-12 text-center bg-card/60 shadow-sm backdrop-blur-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 mb-5 ring-1 ring-amber-500/20">
            <Building2 className="h-7 w-7" />
          </div>

          <h2 className="text-2xl font-bold tracking-tight text-foreground">
            No tasks delegated yet
          </h2>

          <p className="text-sm text-muted-foreground mt-3 max-w-md mx-auto leading-relaxed">
            There are currently no active tasks delegated to your team from {workspaceName}.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            {personalWorkspace ? (
              <Button asChild variant="default" size="sm">
                <Link href={`/api/workspaces/${personalWorkspace.id}/switch?redirect=/dashboard`}>
                  Switch to Your Workspace
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard" className="flex items-center gap-1.5">
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="relative isolate">
        <HeroBackdrop />
        <header
          className="pt-12 text-center sm:pt-20"
          data-tour="dashboard-greeting"
        >
          <div className="home-rise mb-5 flex justify-center" style={{ "--i": 0 } as React.CSSProperties}>
            <AssistantMascot name={fullName} />
          </div>
          <h1 className="font-display text-balance text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-foreground sm:text-[36px] lg:text-[42px]">
            <span className="home-rise inline-block" style={{ "--i": 1 } as React.CSSProperties}>
              {firstName ? `Hey ${firstName},` : `${greeting},`}
            </span>{" "}
            <span className="home-rise inline-block" style={{ "--i": 2 } as React.CSSProperties}>
              <GreetingRotator />
            </span>
          </h1>
          {/* The workspace's name is in the switcher at the top of every page, so
              it is only worth a line here when there isn't one yet. */}
          {!activeWs && (
            <p
              className="home-rise mt-4 flex items-center justify-center gap-1.5 text-sm text-muted-foreground"
              style={{ "--i": 3 } as React.CSSProperties}
            >
              <Building2 className="h-3.5 w-3.5" aria-hidden />
              Choose a workspace from the header to get started.
            </p>
          )}
        </header>

        <section
          className="home-rise mt-8 sm:mt-10"
          style={{ "--i": 3 } as React.CSSProperties}
          aria-label="Ask about this app"
        >
          <HomeAssistant name={fullName} userId={ctx?.id} />
        </section>
      </div>

      {/* Workspace Boards section */}
      {workspaceBoards.length > 0 && (
        <section className="mt-12 space-y-4">
          <div className="home-rise flex items-center justify-between" style={{ "--i": 5 } as React.CSSProperties}>
            <h2 className="text-lg font-semibold tracking-tight flex items-center gap-2">
              <LayoutGrid className="h-5 w-5 text-primary" />
              Workspace Boards
            </h2>
            <Button variant="ghost" size="sm" asChild className="text-xs text-muted-foreground hover:text-foreground">
              <Link href="/board" className="flex items-center gap-1">
                View all <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
            {workspaceBoards.map((b, i) => (
              <Link
                key={b.id}
                href={`/board/${b.id}`}
                style={{ "--i": 6 + i, "--tone": CARD_TONES[i % CARD_TONES.length].tone } as React.CSSProperties}
                className="home-rise glow-border group flex min-h-[90px] items-center gap-3.5 rounded-2xl bg-card p-4"
              >
                <span
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-semibold ${CARD_TONES[i % CARD_TONES.length].tile}`}
                  aria-hidden
                >
                  {boardInitials(b.name)}
                </span>
                <span className="min-w-0">
                  <span className="line-clamp-1 block font-semibold capitalize text-foreground">{b.name}</span>
                  <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="h-3 w-3" aria-hidden /> Updated {updatedAgo(new Date(b.updatedAt))}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Delegated to Us (active cross-organization tasks) */}
      <DelegatedTasksSection
        tasks={activeDelegatedTasks}
        currentUserId={ctx?.id || ""}
        currentUserRole={activeWs?.role}
        activeOrgId={activeWs?.orgId}
        activeWorkspaceName={workspaceName}
        members={orgMembers}
      />

      {/* Pending delegations & invitations */}
      <div className="mt-12 space-y-8">
        <PendingDelegationsBanner orgId={activeWs?.orgId} />
        <PendingInvitationsBanner />

        {profileIncomplete && (
          <div
            role="status"
            className="flex flex-col gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex gap-3">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400"
                aria-hidden
              />
              <div>
                <p className="text-sm font-medium">Finish your profile</p>
                <p className="text-sm text-muted-foreground">
                  Add your phone number and PIN so teammates can reach you and
                  location details stay on file.
                </p>
              </div>
            </div>
            <Button variant="outline" size="sm" className="shrink-0" asChild>
              <Link href="/settings/profile">Complete profile</Link>
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Up to two letters for a board's tile: "Site Work" -> "SW". */
function boardInitials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? "")).toUpperCase() || "B";
}

/** "2 hours ago", "yesterday", "12 Nov": how long since a board changed. */
function updatedAgo(date: Date, now: Date = new Date()) {
  const minutes = Math.round((now.getTime() - date.getTime()) / 60000);
  const rtf = new Intl.RelativeTimeFormat("en-IN", { numeric: "auto" });
  if (minutes < 1) return "just now";
  if (minutes < 60) return rtf.format(-minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (hours < 24) return rtf.format(-hours, "hour");
  const days = Math.round(hours / 24);
  if (days < 7) return rtf.format(-days, "day");
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(date);
}
