import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { profiles, workspaces, memberships } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getServerUser, validateWorkspaceAccess } from "@/lib/auth";
import { setWorkspaceCookie } from "@/lib/workspace-middleware";

type RouteContext = {
  params: Promise<{ workspaceId: string }>;
};

/**
 * POST /api/workspaces/[workspaceId]/switch
 * Switch the user's active workspace context
 */
export async function POST(
  req: NextRequest,
  context: RouteContext
) {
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
    // Validate user has access to the workspace
    const workspaceContext = await validateWorkspaceAccess(user.id, workspaceId);
    
    if (!workspaceContext) {
      return NextResponse.json(
        { ok: false, error: "Workspace not found or access denied" },
        { status: 404 }
      );
    }

    // Update user's active workspace in profile
    await db
      .update(profiles)
      .set({ 
        activeWorkspaceId: workspaceId,
        updatedAt: new Date(),
      })
      .where(eq(profiles.userId, user.id));

    // Set workspace cookie
    await setWorkspaceCookie(workspaceId);

    // Return workspace details
    return NextResponse.json({
      ok: true,
      workspace: {
        id: workspaceContext.workspaceId,
        type: workspaceContext.workspaceType,
        name: workspaceContext.workspaceName,
        role: workspaceContext.role,
      },
    });
  } catch (error) {
    console.error("Error switching workspace:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to switch workspace" },
      { status: 500 }
    );
  }
}

