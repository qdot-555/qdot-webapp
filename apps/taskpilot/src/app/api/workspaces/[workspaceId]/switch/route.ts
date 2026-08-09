import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getServerUser, validateWorkspaceAccess, type WorkspaceContext } from "@/lib/auth";
import { setWorkspaceCookie } from "@/lib/workspace-middleware";

type RouteContext = {
  params: Promise<{ workspaceId: string }>;
};

async function switchActiveWorkspace(
  userId: string,
  workspaceId: string
): Promise<WorkspaceContext | null> {
  const workspaceContext = await validateWorkspaceAccess(userId, workspaceId);
  if (!workspaceContext) return null;

  await db
    .update(profiles)
    .set({
      activeWorkspaceId: workspaceId,
      updatedAt: new Date(),
    })
    .where(eq(profiles.userId, userId));

  await setWorkspaceCookie(workspaceId);
  return workspaceContext;
}

function safeInternalRedirectPath(raw: string | null, fallback: string): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return fallback;
  return raw;
}

/**
 * GET /api/workspaces/[workspaceId]/switch?redirect=/board/...
 * Switch workspace (for deep links) then redirect. Cookies require a Route Handler.
 */
export async function GET(req: NextRequest, context: RouteContext) {
  const baseUrl = req.nextUrl.origin;
  const { workspaceId } = await context.params;
  const redirectTo = safeInternalRedirectPath(
    req.nextUrl.searchParams.get("redirect"),
    "/dashboard"
  );

  const user = await getServerUser();
  if (!user) {
    const returnUrl = encodeURIComponent(redirectTo);
    return NextResponse.redirect(`${baseUrl}/login?redirect=${returnUrl}`);
  }

  if (!workspaceId) {
    return NextResponse.redirect(`${baseUrl}${redirectTo}`);
  }

  const switched = await switchActiveWorkspace(user.id, workspaceId);
  if (!switched) {
    // Avoid redirect loops when the board page re-attempts a switch.
    return NextResponse.redirect(`${baseUrl}/dashboard`);
  }

  return NextResponse.redirect(`${baseUrl}${redirectTo}`);
}

/**
 * POST /api/workspaces/[workspaceId]/switch
 * Switch the user's active workspace context
 */
export async function POST(
  _req: NextRequest,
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
    const workspaceContext = await switchActiveWorkspace(user.id, workspaceId);

    if (!workspaceContext) {
      return NextResponse.json(
        { ok: false, error: "Workspace not found or access denied" },
        { status: 404 }
      );
    }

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

