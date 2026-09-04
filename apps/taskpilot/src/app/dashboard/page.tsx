import Link from "next/link";
import {
  FileBarChart,
  FolderOpen,
  LayoutGrid,
  Settings,
  Users,
  AlertCircle,
} from "lucide-react";
import { canAccessFileExplorer, getOrgContext, getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { boards, profiles } from "@/db/schema";
import { asc, desc, eq } from "drizzle-orm";
import { APP_ROUTES } from "@/lib/app-routes";
import { FILE_EXPLORER_ENABLED } from "@/lib/files/feature";
import { formatDisplayName } from "@/lib/format-display-name";
import { getDashboardGreeting } from "@/lib/dashboard-greeting";
import DashboardQuickActionCard from "@/components/dashboard/DashboardQuickActionCard";
import DashboardBoardsSection from "@/components/dashboard/DashboardBoardsSection";
import PendingInvitationsBanner from "@/components/invitations/PendingInvitationsBanner";
import { OptionalMfaEnrollPrompt } from "@/components/auth/OptionalMfaEnrollPrompt";
import { Button } from "@/components/ui/button";

export default async function DashboardPage() {
  const [ctx, org] = await Promise.all([getUserContext(), getOrgContext()]);
  const role = org?.role ?? ctx?.activeWorkspace?.role ?? null;
  const showFiles =
    FILE_EXPLORER_ENABLED &&
    !!role &&
    canAccessFileExplorer(role) &&
    !!(org?.orgId ?? ctx?.activeWorkspace?.orgId);

  let workspaceBoards: { id: string; name: string }[] = [];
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

  if (ctx?.activeWorkspace) {
    workspaceBoards = await db
      .select({ id: boards.id, name: boards.name })
      .from(boards)
      .where(eq(boards.workspaceId, ctx.activeWorkspace.id))
      .orderBy(desc(boards.updatedAt), asc(boards.createdAt))
      .limit(6);
  }

  const rawName =
    ctx?.profile?.displayName?.trim() ||
    ctx?.email?.split("@")[0] ||
    "there";
  const firstName = formatDisplayName(rawName).split(/\s+/)[0] || rawName;
  const greeting = getDashboardGreeting();
  const workspaceLabel = ctx?.activeWorkspace?.name
    ? formatDisplayName(ctx.activeWorkspace.name)
    : null;

  const reportsDescription = ctx?.activeWorkspace?.orgId
    ? "Organization-wide tasks, worklogs, productivity, audit, and members."
    : "Team workload and analytics for your workspace.";

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:py-8">
      <header className="mb-8" data-tour="dashboard-greeting">
        <p className="text-sm font-medium text-primary">{greeting}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
          {firstName}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">
          {workspaceLabel
            ? `Here’s what’s happening in ${workspaceLabel}.`
            : "Choose a workspace to get started, or open a quick action below."}
        </p>
      </header>

      <PendingInvitationsBanner />
      <OptionalMfaEnrollPrompt />

      {profileIncomplete && (
        <div
          role="status"
          className="mb-8 flex flex-col gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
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

      <section
        aria-labelledby="dashboard-quick-actions"
        className="mb-10"
        data-tour="dashboard-quick-actions"
      >
        <h2
          id="dashboard-quick-actions"
          className="sr-only"
        >
          Quick actions
        </h2>
        <div
          className={
            showFiles
              ? "grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
              : "grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          }
        >
          <DashboardQuickActionCard
            href="/board"
            title="Boards"
            description="Kanban boards for tasks, columns, and drag-and-drop workflow."
            icon={LayoutGrid}
            data-tour="dashboard-boards-quick"
          />
          {showFiles ? (
            <DashboardQuickActionCard
              href={
                ctx?.activeWorkspace?.id
                  ? `${APP_ROUTES.FILES}?workspaceId=${ctx.activeWorkspace.id}`
                  : APP_ROUTES.FILES
              }
              title="Files"
              description="Customer folders by financial year — statements, filings, and supporting documents."
              icon={FolderOpen}
              data-tour="dashboard-files"
            />
          ) : null}
          <DashboardQuickActionCard
            href={APP_ROUTES.REPORTS}
            title="Reports"
            description={reportsDescription}
            icon={FileBarChart}
            data-tour="dashboard-reports"
          />
          <DashboardQuickActionCard
            href={APP_ROUTES.WORKLOAD}
            title="Team workload"
            description="See who’s carrying what and drill into open tasks by assignee."
            icon={Users}
            data-tour="dashboard-workload"
          />
          <DashboardQuickActionCard
            href="/settings"
            title="Settings"
            description="Profile, team invites, organization hub, and workspace preferences."
            icon={Settings}
          />
        </div>
      </section>

      {ctx?.activeWorkspace ? (
        <DashboardBoardsSection boards={workspaceBoards} />
      ) : (
        <section className="rounded-xl border border-dashed bg-muted/30 p-8 text-center">
          <p className="text-sm text-muted-foreground">
            Select a workspace from the header to view and create boards.
          </p>
        </section>
      )}
    </div>
  );
}
