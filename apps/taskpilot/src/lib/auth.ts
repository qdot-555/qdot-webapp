import { createSupabaseServer } from "./supabase/server";
import { cache } from "react";
import { headers } from "next/headers";
import { db } from "@/data/store";
import { profiles, workspaces, memberships, organizations, tasks, taskCollaborators } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import {
  canAccessFileExplorer,
  canAccessOrgReports,
  canViewAllTasks,
  canManageCollaborators,
  isCollaboratorRole,
  type OrgMembershipRole,
} from "./auth/roles";
import { sessionNeedsMfaChallenge } from "./auth/mfa";

/** Must match `WORKSPACE_HEADER_NAME` in workspace-middleware (avoid circular import). */
const WORKSPACE_HEADER_NAME = "X-Workspace-Id";

export {
  canAccessOrgReports,
  canAccessFileExplorer,
  canViewAllTasks,
  canManageCollaborators,
  isCollaboratorRole,
};
export type { OrgMembershipRole };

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
    role: OrgMembershipRole;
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
  role: OrgMembershipRole;
  orgId: string | null;
};

/**
 * Resolved organization context for org-scoped features (e.g. Reports).
 */
export type OrgContext = {
  readonly orgId: string;
  readonly organizationName: string;
  readonly role: OrgMembershipRole;
};

/**
 * Returns the user's active membership in the given organization, if any.
 */
export async function getOrgMembership(userId: string, orgId: string): Promise<OrgContext | null> {
  const rows = await db
    .select({
      orgId: memberships.orgId,
      role: memberships.role,
      organizationName: organizations.name,
    })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.orgId))
    .where(
      and(eq(memberships.userId, userId), eq(memberships.orgId, orgId), eq(memberships.status, "active"))
    )
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  // Collaborators only have org access if they have at least 1 assigned task in this org
  if (row.role === "collaborator") {
    const [assignedTask] = await db
      .select({ id: taskCollaborators.id })
      .from(taskCollaborators)
      .innerJoin(tasks, eq(tasks.id, taskCollaborators.taskId))
      .where(
        and(
          eq(tasks.orgId, orgId),
          eq(taskCollaborators.userId, userId)
        )
      )
      .limit(1);

    if (!assignedTask) return null;
  }

  return {
    orgId: row.orgId,
    organizationName: row.organizationName,
    role: row.role as OrgMembershipRole,
  };
}

/**
 * Validates that the user is an active org member with owner or admin role.
 * Use for `/reports` and `/api/org/[orgId]/reports/*`.
 */
export async function validateOrgAdminAccess(userId: string, orgId: string): Promise<OrgContext | null> {
  const ctx = await getOrgMembership(userId, orgId);
  if (!ctx || !canAccessOrgReports(ctx.role)) return null;
  return ctx;
}

/**
 * Org context for the user's active organization workspace (any membership role).
 * Use with `canAccessOrgReports` for Reports UI gating.
 */
export async function getOrgContext(): Promise<OrgContext | null> {
  const full = await getUserContext();
  if (!full?.activeWorkspace?.orgId) return null;
  return getOrgMembership(full.id, full.activeWorkspace.orgId);
}

/**
 * Returns the current authenticated user from the Supabase session.
 *
 * This function should be called at the start of EVERY API route to verify
 * authentication.
 *
 * @returns User object with id and email, or null if not authenticated.
 */
export async function getServerUser(): Promise<AppUser | null> {
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.email || !user?.id) {
    return null;
  }

  if (await sessionNeedsMfaChallenge(supabase)) {
    return null;
  }

  return { id: user.id, email: user.email };
}

/**
 * Returns the full user context including profile and active workspace.
 *
 * Use this function when you need workspace-scoped operations. It provides:
 * - User authentication info (id, email)
 * - User profile data (displayName, avatarUrl, etc.)
 * - Active workspace context (id, type, role, etc.)
 *
 * @returns UserContext object or null if not authenticated
 *
 * @example
 * ```typescript
 * export async function GET(req: NextRequest) {
 *   const ctx = await getUserContext();
 *   if (!ctx?.activeWorkspace) {
 *     return NextResponse.json({ ok: false, error: "No active workspace" }, { status: 400 });
 *   }
 *
 *   const workspaceId = ctx.activeWorkspace.id;
 *   const boards = await db.select().from(boards).where(eq(boards.workspaceId, workspaceId));
 *   // ...
 * }
 * ```
 *
 * @see getServerUser for simple authentication check
 * @see validateWorkspaceAccess for validating access to a specific workspace
 */
export async function getUserContext(): Promise<UserContext | null> {
  return getUserContextCached();
}

const getUserContextCached = cache(async function getUserContextImpl(): Promise<UserContext | null> {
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

  // Prefer request-scoped workspace override (Organization Settings can target
  // an org without switching the profile's active workspace).
  let requestWorkspaceId: string | null = null;
  try {
    const headerList = await headers();
    requestWorkspaceId = headerList.get(WORKSPACE_HEADER_NAME);
  } catch {
    // headers() unavailable outside a request context
  }

  const workspaceIdToUse = requestWorkspaceId || profile?.activeWorkspaceId || null;

  let activeWorkspace: UserContext["activeWorkspace"] = null;

  if (workspaceIdToUse) {
    const workspaceData = await getWorkspaceWithRole(user.id, workspaceIdToUse);
    if (workspaceData) {
      activeWorkspace = {
        id: workspaceData.workspaceId,
        type: workspaceData.workspaceType,
        name: workspaceData.workspaceName,
        slug: null,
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
});

/**
 * Get workspace details with user's role.
 *
 * This function validates that a user has access to a specific workspace and returns
 * the workspace context including the user's role.
 *
 * For personal workspaces: User must be the owner
 * For organization workspaces: User must have active membership
 *
 * @param userId - The user ID to check access for
 * @param workspaceId - The workspace ID to validate access to
 * @returns WorkspaceContext with role information, or null if no access
 *
 * @example
 * ```typescript
 * const workspace = await getWorkspaceWithRole(user.id, workspaceId);
 * if (!workspace) {
 *   return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });
 * }
 *
 * // Use workspace context
 * console.log(`User has ${workspace.role} role in ${workspace.workspaceName}`);
 * ```
 *
 * @internal This is typically called by validateWorkspaceAccess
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
    // Collaborators only have workspace access if they have at least 1 assigned task in this org
    if (orgWorkspace[0].role === "collaborator" && orgWorkspace[0].orgId) {
      const [assignedTask] = await db
        .select({ id: taskCollaborators.id })
        .from(taskCollaborators)
        .innerJoin(tasks, eq(tasks.id, taskCollaborators.taskId))
        .where(
          and(
            eq(tasks.orgId, orgWorkspace[0].orgId),
            eq(taskCollaborators.userId, userId)
          )
        )
        .limit(1);

      if (!assignedTask) {
        return null;
      }
    }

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
 * Validates that a user has access to a specific workspace.
 *
 * This function checks:
 * 1. For personal workspaces: User must be the owner
 * 2. For organization workspaces: User must have active membership
 *
 * Use this when you need to validate access to a workspace that may be different
 * from the user's active workspace (e.g., when switching workspaces or accessing
 * a workspace via URL parameter).
 *
 * @param userId - The user ID to check access for
 * @param workspaceId - The workspace ID to validate access to
 * @returns WorkspaceContext with role information, or null if no access
 *
 * @example
 * ```typescript
 * export async function GET(
 *   req: NextRequest,
 *   { params }: { params: Promise<{ workspaceId: string }> }
 * ) {
 *   const user = await getServerUser();
 *   if (!user) {
 *     return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
 *   }
 *
 *   const { workspaceId } = await params;
 *   const workspace = await validateWorkspaceAccess(user.id, workspaceId);
 *   if (!workspace) {
 *     return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });
 *   }
 *
 *   // Check permissions
 *   if (!canWriteInWorkspace(workspace.role)) {
 *     return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
 *   }
 *
 *   // ... rest of logic
 * }
 * ```
 *
 * @see getUserContext for getting the user's active workspace
 * @see canWriteInWorkspace for checking write permissions
 * @see canManageWorkspace for checking admin permissions
 */
export async function validateWorkspaceAccess(
  userId: string,
  workspaceId: string
): Promise<WorkspaceContext | null> {
  return getWorkspaceWithRole(userId, workspaceId);
}

/**
 * Check if user can perform write operations in workspace.
 *
 * Write operations include:
 * - Creating tasks, boards, columns
 * - Updating existing items
 * - Deleting items they created
 *
 * Roles with write access: owner, admin, member
 * Roles without write access: viewer
 *
 * @param role - The user's role in the workspace
 * @returns true if user can write, false otherwise
 *
 * @example
 * ```typescript
 * const workspace = await validateWorkspaceAccess(user.id, workspaceId);
 * if (!workspace) {
 *   return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });
 * }
 *
 * if (!canWriteInWorkspace(workspace.role)) {
 *   return NextResponse.json(
 *     { ok: false, error: "You don't have permission to create items" },
 *     { status: 403 }
 *   );
 * }
 *
 * // Proceed with write operation
 * await db.insert(tasks).values({ ... });
 * ```
 */
export function canWriteInWorkspace(role: WorkspaceContext["role"]): boolean {
  return ["owner", "admin", "member"].includes(role);
}

/**
 * Check if user can manage workspace (admin operations).
 *
 * Management operations include:
 * - Inviting/removing members
 * - Changing workspace settings
 * - Managing roles (except owner role)
 * - Creating/deleting boards
 *
 * Roles with management access: owner, admin
 * Roles without management access: member, viewer
 *
 * @param role - The user's role in the workspace
 * @returns true if user can manage, false otherwise
 *
 * @example
 * ```typescript
 * if (!canManageWorkspace(workspace.role)) {
 *   return NextResponse.json(
 *     { ok: false, error: "Only admins can invite members" },
 *     { status: 403 }
 *   );
 * }
 * ```
 */
export function canManageWorkspace(role: WorkspaceContext["role"]): boolean {
  return ["owner", "admin"].includes(role);
}

/**
 * Check if user is workspace owner.
 *
 * Owner-only operations include:
 * - Deleting the workspace
 * - Transferring ownership
 * - Changing workspace type
 * - Managing admin roles
 *
 * @param role - The user's role in the workspace
 * @returns true if user is owner, false otherwise
 *
 * @example
 * ```typescript
 * if (!isWorkspaceOwner(workspace.role)) {
 *   return NextResponse.json(
 *     { ok: false, error: "Only the workspace owner can delete the workspace" },
 *     { status: 403 }
 *   );
 * }
 * ```
 */
export function isWorkspaceOwner(role: WorkspaceContext["role"]): boolean {
  return role === "owner";
}
