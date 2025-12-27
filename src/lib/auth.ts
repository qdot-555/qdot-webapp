import { createSupabaseServer } from "./supabase/server";
import { db } from "@/data/store";
import { profiles, workspaces, memberships, organizations } from "@/db/schema";
import { eq, and, or } from "drizzle-orm";

/**
 * Basic user info from Supabase auth
 */
export type AppUser = {
  readonly id: string;
  readonly email: string;
};

/**
 * Extended user context including profile and workspace information
 */
export type UserContext = {
  readonly id: string;
  readonly email: string;
  readonly profile: {
    id: string;
    displayName: string | null;
    avatarUrl: string | null;
    activeWorkspaceId: string | null;
    signupSource: string | null;
  } | null;
  readonly activeWorkspace: {
    id: string;
    type: "personal" | "organization";
    name: string;
    slug: string | null;
    role: "owner" | "admin" | "member" | "viewer";
    orgId: string | null;
  } | null;
};

/**
 * Workspace context for scoped API operations
 */
export type WorkspaceContext = {
  workspaceId: string;
  workspaceType: "personal" | "organization";
  workspaceName: string;
  role: "owner" | "admin" | "member" | "viewer";
  orgId: string | null;
};

/**
 * Returns the current authenticated user from Supabase session.
 * Returns null if not authenticated.
 */
export async function getServerUser(): Promise<AppUser | null> {
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user?.email && user?.id) {
    return { id: user.id, email: user.email };
  }

  return null;
}

/**
 * Returns the full user context including profile and active workspace.
 * Useful for APIs that need workspace-scoped operations.
 */
export async function getUserContext(): Promise<UserContext | null> {
  const user = await getServerUser();
  if (!user) return null;

  // Get profile with active workspace
  const profileRows = await db
    .select({
      id: profiles.id,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
      activeWorkspaceId: profiles.activeWorkspaceId,
      signupSource: profiles.signupSource,
    })
    .from(profiles)
    .where(eq(profiles.userId, user.id))
    .limit(1);

  const profile = profileRows[0] || null;

  // Get active workspace details if profile has one
  let activeWorkspace: UserContext["activeWorkspace"] = null;

  if (profile?.activeWorkspaceId) {
    const workspaceData = await getWorkspaceWithRole(user.id, profile.activeWorkspaceId);
    if (workspaceData) {
      // Map WorkspaceContext to activeWorkspace format
      activeWorkspace = {
        id: workspaceData.workspaceId,
        type: workspaceData.workspaceType,
        name: workspaceData.workspaceName,
        slug: null, // Slug not returned by getWorkspaceWithRole
        role: workspaceData.role,
        orgId: workspaceData.orgId,
      };
    }
  }

  return {
    id: user.id,
    email: user.email,
    profile,
    activeWorkspace,
  };
}

/**
 * Get workspace details with user's role
 */
export async function getWorkspaceWithRole(
  userId: string,
  workspaceId: string
): Promise<WorkspaceContext | null> {
  // First check if it's a personal workspace owned by the user
  const personalWorkspace = await db
    .select({
      id: workspaces.id,
      type: workspaces.type,
      name: workspaces.name,
      slug: workspaces.slug,
      orgId: workspaces.orgId,
    })
    .from(workspaces)
    .where(
      and(
        eq(workspaces.id, workspaceId),
        eq(workspaces.type, "personal"),
        eq(workspaces.ownerUserId, userId)
      )
    )
    .limit(1);

  if (personalWorkspace[0]) {
    return {
      workspaceId: personalWorkspace[0].id,
      workspaceType: "personal",
      workspaceName: personalWorkspace[0].name,
      role: "owner",
      orgId: null,
    };
  }

  // Check organization workspace via membership
  const orgWorkspace = await db
    .select({
      workspaceId: workspaces.id,
      type: workspaces.type,
      name: workspaces.name,
      slug: workspaces.slug,
      orgId: workspaces.orgId,
      role: memberships.role,
    })
    .from(workspaces)
    .innerJoin(memberships, eq(memberships.orgId, workspaces.orgId))
    .where(
      and(
        eq(workspaces.id, workspaceId),
        eq(workspaces.type, "organization"),
        eq(memberships.userId, userId),
        eq(memberships.status, "active")
      )
    )
    .limit(1);

  if (orgWorkspace[0]) {
    return {
      workspaceId: orgWorkspace[0].workspaceId,
      workspaceType: "organization",
      workspaceName: orgWorkspace[0].name,
      role: orgWorkspace[0].role,
      orgId: orgWorkspace[0].orgId,
    };
  }

  return null;
}

/**
 * Validate that a user has access to a workspace and return the context.
 * Used by workspace middleware to validate requests.
 */
export async function validateWorkspaceAccess(
  userId: string,
  workspaceId: string
): Promise<WorkspaceContext | null> {
  return getWorkspaceWithRole(userId, workspaceId);
}

/**
 * Check if user can perform write operations in workspace
 */
export function canWriteInWorkspace(role: WorkspaceContext["role"]): boolean {
  return ["owner", "admin", "member"].includes(role);
}

/**
 * Check if user can manage workspace (admin operations)
 */
export function canManageWorkspace(role: WorkspaceContext["role"]): boolean {
  return ["owner", "admin"].includes(role);
}

/**
 * Check if user is workspace owner
 */
export function isWorkspaceOwner(role: WorkspaceContext["role"]): boolean {
  return role === "owner";
}
