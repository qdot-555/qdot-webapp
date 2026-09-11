import Link from "next/link";
import {
  AlertCircle,
  BookOpen,
  Building2,
  FileBarChart,
  FolderOpen,
  LayoutGrid,
  Settings,
  Store,
  Users,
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
  // Files is gated on the feature flag and the viewer's role, so the tile only
  // appears for someone who could open it.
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
      <header
        className="mb-8 rounded-2xl border bg-card/70 p-5 shadow-elevation-1 backdrop-blur-sm sm:p-6"
        data-tour="dashboard-greeting"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-primary">{greeting}</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
              {firstName}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">
              {workspaceLabel
                ? `Here’s what’s happening in ${workspaceLabel}.`
                : "Choose a workspace to get started, or open one of your apps below."}
            </p>
          </div>
          {workspaceLabel && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              <Building2 className="h-3.5 w-3.5" aria-hidden />
              {workspaceLabel}
            </span>
          )}
        </div>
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

      {/* Every app one click from the home screen. The header's apps menu lists
          the same set for the pages that have no tiles of their own. */}
      <section
        aria-labelledby="dashboard-quick-actions"
        className="mb-10"
        data-tour="dashboard-quick-actions"
      >
        <h2 id="dashboard-quick-actions" className="sr-only">
          Quick actions
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
            href="/catalogue"
            title="Catalogue"
            description="Everything you sell, with HSN codes, tax and totals."
            icon={BookOpen}
          />
          <DashboardQuickActionCard
            href="/marketplace/shop"
            title="Marketplace"
            description="The shop your buyers browse, stocked from the items you promoted."
            icon={Store}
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
        // Carries the boards anchor too, so the guided tour has something to
        // point at before a workspace is picked.
        <section
          className="rounded-2xl border border-dashed bg-muted/30 p-8 text-center"
          data-tour="dashboard-boards"
        >
          <p className="text-sm text-muted-foreground">
            Select a workspace from the header to view and create boards.
          </p>
        </section>
      )}
    </div>
  );
}
