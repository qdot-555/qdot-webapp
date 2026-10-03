import Image from "next/image";
import Link from "next/link";
import { AlertCircle, Building2, CheckSquare, Clock, ShieldCheck, LayoutGrid, Plus, ArrowRight } from "lucide-react";
import { getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { profiles, taskCollaborators, tasks, boards } from "@/db/schema";
import { eq, desc, and, or } from "drizzle-orm";
import { formatDisplayName } from "@/lib/format-display-name";
import { getDashboardGreeting } from "@/lib/dashboard-greeting";
import HomeAssistant from "@/components/dashboard/HomeAssistant";
import PendingInvitationsBanner from "@/components/invitations/PendingInvitationsBanner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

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
  const greeting = getDashboardGreeting();

  const activeWs = ctx?.activeWorkspace;
  const isCollaborator = activeWs?.role === "collaborator";
  const workspaceName = activeWs?.name || "Workspace";

  const workspaceFilter = activeWs?.orgId
    ? or(
        eq(boards.workspaceId, activeWs.id),
        eq(boards.orgId, activeWs.orgId)
      )
    : eq(boards.workspaceId, activeWs?.id ?? "");

  let collaboratedTasks: Array<{
    id: string;
    title: string;
    boardId: string;
    boardName: string;
    priority: "low" | "medium" | "high" | "urgent";
    dueDate: Date | null;
  }> = [];

  if (isCollaborator && ctx?.id) {
    collaboratedTasks = await db
      .select({
        id: tasks.id,
        title: tasks.title,
        boardId: tasks.boardId,
        boardName: boards.name,
        priority: tasks.priority,
        dueDate: tasks.dueDate,
      })
      .from(taskCollaborators)
      .innerJoin(tasks, eq(tasks.id, taskCollaborators.taskId))
      .innerJoin(boards, eq(boards.id, tasks.boardId))
      .where(and(eq(taskCollaborators.userId, ctx.id), workspaceFilter))
      .orderBy(desc(tasks.updatedAt));
  }

  let workspaceBoards: Array<{
    id: string;
    name: string;
    updatedAt: Date;
  }> = [];

  if (!isCollaborator && activeWs?.id) {
    workspaceBoards = await db
      .select({
        id: boards.id,
        name: boards.name,
        updatedAt: boards.updatedAt,
      })
      .from(boards)
      .where(workspaceFilter)
      .orderBy(desc(boards.updatedAt))
      .limit(6);
  }

  if (isCollaborator) {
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
            {fullName ? `Welcome, ${fullName}. ` : ""}You are collaborating on the following tasks in {workspaceName}. Click any task to view instructions,
            track progress, and communicate directly with the team.
          </p>
        </header>

        <section className="space-y-4 pt-4">
          <h2 className="text-lg font-semibold tracking-tight">Your Assigned Tasks</h2>
          {collaboratedTasks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border/80 p-8 text-center bg-card/40">
              <CheckSquare className="mx-auto h-10 w-10 text-muted-foreground/60 mb-3" />
              <p className="font-medium text-foreground">No tasks assigned yet in {workspaceName}</p>
              <p className="text-sm text-muted-foreground mt-1">
                When an organization assigns you to collaborate on a task in this workspace, it will appear here.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {collaboratedTasks.map((t) => (
                <Link
                  key={t.id}
                  href={`/board/${t.boardId}?task=${t.id}`}
                  className="group block rounded-xl border border-border bg-card p-4 transition-all hover:border-primary/40 hover:shadow-md"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-medium text-muted-foreground">
                      {t.boardName}
                    </span>
                    <Badge variant="secondary" className="capitalize text-[10px]">
                      {t.priority}
                    </Badge>
                  </div>
                  <h3 className="mt-2 text-base font-semibold group-hover:text-primary transition-colors line-clamp-2">
                    {t.title}
                  </h3>
                  {t.dueDate ? (
                    <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Clock className="h-3.5 w-3.5" />
                      Due {new Date(t.dueDate).toLocaleDateString()}
                    </p>
                  ) : null}
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:py-8">
      <header
        className="pt-10 text-center sm:pt-14"
        data-tour="dashboard-greeting"
      >
        <div className="relative mx-auto mb-7 flex h-24 w-24 items-center justify-center">
          <span
            aria-hidden
            className="absolute inset-2 rounded-full bg-primary/25 blur-2xl"
          />
          <span className="relative flex h-24 w-24 items-center justify-center rounded-full border border-primary/30 bg-card ring-4 ring-primary/10">
            <Image
              src="/assistant-bot.png"
              alt=""
              width={256}
              height={256}
              priority
              className="h-16 w-16 select-none"
            />
          </span>
        </div>
        <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-5xl sm:leading-[1.08]">
          {fullName ? `${greeting}, ${fullName}` : greeting}
        </h1>
        <p className="mx-auto mt-5 max-w-lg text-balance text-base leading-relaxed text-muted-foreground sm:text-lg">
          Ask a question and get the page that answers it. Say what you want made,
          and see it before it happens.
        </p>
        {/* The workspace's name is in the switcher at the top of every page, so
            it is only worth a line here when there isn't one yet. */}
        {!activeWs && (
          <p className="mt-4 flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
            <Building2 className="h-3.5 w-3.5" aria-hidden />
            Choose a workspace from the header to get started.
          </p>
        )}
      </header>

      <section className="mt-10 sm:mt-12" aria-label="Ask about this app">
        <HomeAssistant name={fullName} />
      </section>

      {/* Workspace Boards section */}
      {workspaceBoards.length > 0 && (
        <section className="mt-12 space-y-4">
          <div className="flex items-center justify-between">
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
            {workspaceBoards.map((b) => (
              <Link
                key={b.id}
                href={`/board/${b.id}`}
                className="group flex flex-col justify-between rounded-xl border border-border bg-card p-4 transition-all hover:border-primary/40 hover:shadow-md min-h-[90px]"
              >
                <h3 className="font-semibold text-foreground group-hover:text-primary transition-colors line-clamp-1">
                  {b.name}
                </h3>
                <span className="text-[11px] text-muted-foreground mt-2 flex items-center gap-1">
                  <Clock className="h-3 w-3" /> Updated {new Date(b.updatedAt).toLocaleDateString()}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Only things that need answering live below the box: an invitation waiting
          on you, and a profile that is missing what teammates need to reach you. */}
      <div className="mt-12 space-y-8">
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
