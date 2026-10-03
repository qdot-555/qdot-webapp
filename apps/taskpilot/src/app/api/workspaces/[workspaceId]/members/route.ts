import { NextResponse } from "next/server";
import { db } from "@/data/store";
import { workspaces, memberships, profiles } from "@/db/schema";
import { eq, and, inArray } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { validateWorkspaceAccess } from "@/lib/auth";

type RouteContext = {
  params: Promise<{ workspaceId: string }>;
};

/**
 * GET /api/workspaces/[workspaceId]/members
 * List workspace members for assignee dropdown (e.g. task assignment)
 *
 * For personal workspaces: returns the owner only.
 * For organization workspaces: returns all active members.
 * For collaborator role: returns only the collaborator and their own company's employees.
 */
export async function GET(_req: Request, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { workspaceId } = await context.params;

  if (!workspaceId) {
    return NextResponse.json(
      { ok: false, error: "Workspace ID is required" },
      { status: 400 }
    );
  }

  try {
    const workspace = await validateWorkspaceAccess(user.id, workspaceId);
    if (!workspace) {
      return NextResponse.json(
        { ok: false, error: "Workspace not found or access denied" },
        { status: 404 }
      );
    }

    // Collaborator role: Never leak delegating company's internal employees!
    // Return only the collaborator themselves and employees of the collaborator's own organization.
    if (workspace.role === "collaborator") {
      const ownOrgMemberships = await db
        .select({ orgId: memberships.orgId })
        .from(memberships)
        .where(
          and(
            eq(memberships.userId, user.id),
            eq(memberships.status, "active"),
            inArray(memberships.role, ["owner", "admin", "member"])
          )
        );

      const ownOrgIds = ownOrgMemberships
        .map((m) => m.orgId)
        .filter((id): id is string => Boolean(id) && id !== workspace.orgId);

      if (ownOrgIds.length > 0) {
        const ownMembers = await db
          .select({
            userId: memberships.userId,
            email: profiles.email,
            displayName: profiles.displayName,
            avatarUrl: profiles.avatarUrl,
          })
          .from(memberships)
          .leftJoin(profiles, eq(profiles.userId, memberships.userId))
          .where(
            and(
              inArray(memberships.orgId, ownOrgIds),
              eq(memberships.status, "active"),
              inArray(memberships.role, ["owner", "admin", "member"])
            )
          );

        const uniqueMembers = Array.from(
          new Map(ownMembers.map((m) => [m.userId, m])).values()
        );

        return NextResponse.json({
          ok: true,
          members: uniqueMembers.map((m) => ({
            userId: m.userId,
            email: m.email ?? "",
            displayName: m.displayName ?? m.email ?? "Unknown",
            avatarUrl: m.avatarUrl,
          })),
        });
      }

      // If collaborator has no separate org, return only themselves
      const [callerProfile] = await db
        .select({
          userId: profiles.userId,
          email: profiles.email,
          displayName: profiles.displayName,
          avatarUrl: profiles.avatarUrl,
        })
        .from(profiles)
        .where(eq(profiles.userId, user.id))
        .limit(1);

      return NextResponse.json({
        ok: true,
        members: callerProfile
          ? [
              {
                userId: callerProfile.userId,
                email: callerProfile.email ?? "",
                displayName: callerProfile.displayName ?? callerProfile.email ?? "Unknown",
                avatarUrl: callerProfile.avatarUrl,
              },
            ]
          : [],
      });
    }

    if (workspace.workspaceType === "personal") {
      // Personal workspace: get owner from workspaces
      const [ws] = await db
        .select({ ownerUserId: workspaces.ownerUserId })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .limit(1);

      if (!ws?.ownerUserId) {
        return NextResponse.json({ ok: true, members: [] });
      }

      const [owner] = await db
        .select({
          userId: profiles.userId,
          email: profiles.email,
          displayName: profiles.displayName,
          avatarUrl: profiles.avatarUrl,
        })
        .from(profiles)
        .where(eq(profiles.userId, ws.ownerUserId))
        .limit(1);

      return NextResponse.json({
        ok: true,
        members: owner
          ? [
              {
                userId: owner.userId,
                email: owner.email,
                displayName: owner.displayName ?? owner.email,
                avatarUrl: owner.avatarUrl,
              },
            ]
          : [],
      });
    }

    // Organization workspace: get all active internal members (owner, admin, member)
    const members = await db
      .select({
        userId: memberships.userId,
        email: profiles.email,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
      })
      .from(memberships)
      .leftJoin(profiles, eq(profiles.userId, memberships.userId))
      .where(
        and(
          eq(memberships.orgId, workspace.orgId!),
          eq(memberships.status, "active"),
          inArray(memberships.role, ["owner", "admin", "member"])
        )
      );

    return NextResponse.json({
      ok: true,
      members: members.map((m) => ({
        userId: m.userId,
        email: m.email ?? "",
        displayName: m.displayName ?? m.email ?? "Unknown",
        avatarUrl: m.avatarUrl,
      })),
    });
  } catch (error) {
    console.error("Error fetching workspace members:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch members" },
      { status: 500 }
    );
  }
}
