import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { organizations, workspaces, memberships, profiles } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { setWorkspaceCookie } from "@/lib/workspace-middleware";

interface RouteParams {
  params: Promise<{ identifier: string }>;
}

/**
 * API Route Handler for organization deep link switching
 * GET /api/org/[identifier]/switch
 * 
 * This handles the workspace switch and cookie setting, then redirects appropriately.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  const { identifier } = await params;
  const baseUrl = request.nextUrl.origin;

  // Check if user is authenticated
  const user = await getServerUser();
  
  if (!user) {
    // Redirect to login with return URL to come back after auth
    const returnUrl = encodeURIComponent(`/org/${identifier}`);
    return NextResponse.redirect(`${baseUrl}/login?redirect=${returnUrl}`);
  }

  // Find the organization by org_identifier
  const [org] = await db
    .select({
      id: organizations.id,
      name: organizations.name,
      orgIdentifier: organizations.orgIdentifier,
    })
    .from(organizations)
    .where(eq(organizations.orgIdentifier, identifier))
    .limit(1);

  if (!org) {
    // Redirect to the page which will show "not found" UI
    return NextResponse.redirect(`${baseUrl}/org/${identifier}?error=not_found`);
  }

  // Find the workspace for this organization
  const [orgWorkspace] = await db
    .select({
      id: workspaces.id,
      name: workspaces.name,
    })
    .from(workspaces)
    .where(eq(workspaces.orgId, org.id))
    .limit(1);

  if (!orgWorkspace) {
    return NextResponse.redirect(`${baseUrl}/org/${identifier}?error=not_found`);
  }

  // Check if user has active membership in this organization
  const [membership] = await db
    .select({
      id: memberships.id,
      role: memberships.role,
      status: memberships.status,
    })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, org.id),
        eq(memberships.userId, user.id),
        eq(memberships.status, "active")
      )
    )
    .limit(1);

  if (!membership) {
    // Redirect to page which will show "no access" UI
    return NextResponse.redirect(`${baseUrl}/org/${identifier}?error=no_access`);
  }

  // User has access - switch to this workspace
  const now = new Date();

  // Update user's active workspace in profile
  await db
    .update(profiles)
    .set({
      activeWorkspaceId: orgWorkspace.id,
      updatedAt: now,
    })
    .where(eq(profiles.userId, user.id));

  // Set workspace cookie (allowed in Route Handlers!)
  await setWorkspaceCookie(orgWorkspace.id);

  // Redirect to dashboard
  return NextResponse.redirect(`${baseUrl}/dashboard`);
}

