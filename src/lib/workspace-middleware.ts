import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { 
  getServerUser, 
  validateWorkspaceAccess, 
  WorkspaceContext,
  AppUser 
} from "./auth";

// Cookie name for workspace context
export const WORKSPACE_COOKIE_NAME = "taskpilot_workspace";

// Header name for workspace context
export const WORKSPACE_HEADER_NAME = "X-Workspace-Id";

// Query param name for workspace context
export const WORKSPACE_QUERY_PARAM = "workspace";

/**
 * Request with workspace context attached
 */
export interface WorkspaceRequest {
  user: AppUser;
  workspace: WorkspaceContext;
}

/**
 * Extracts workspace ID from request in order of precedence:
 * 1. X-Workspace-Id header
 * 2. taskpilot_workspace cookie
 * 3. workspace query parameter
 */
export async function extractWorkspaceId(req: NextRequest): Promise<string | null> {
  // 1. Check header first (highest priority for API calls)
  const headerWorkspaceId = req.headers.get(WORKSPACE_HEADER_NAME);
  if (headerWorkspaceId) {
    return headerWorkspaceId;
  }

  // 2. Check cookie
  const cookieStore = await cookies();
  const cookieWorkspaceId = cookieStore.get(WORKSPACE_COOKIE_NAME)?.value;
  if (cookieWorkspaceId) {
    return cookieWorkspaceId;
  }

  // 3. Check query parameter
  const queryWorkspaceId = req.nextUrl.searchParams.get(WORKSPACE_QUERY_PARAM);
  if (queryWorkspaceId) {
    return queryWorkspaceId;
  }

  return null;
}

/**
 * Sets the workspace cookie
 */
export async function setWorkspaceCookie(workspaceId: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(WORKSPACE_COOKIE_NAME, workspaceId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30, // 30 days
    path: "/",
  });
}

/**
 * Clears the workspace cookie
 */
export async function clearWorkspaceCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(WORKSPACE_COOKIE_NAME);
}

/**
 * Response helper to include workspace context in response headers
 */
export function addWorkspaceToResponse(
  response: NextResponse,
  workspace: WorkspaceContext
): NextResponse {
  response.headers.set("X-Workspace-Id", workspace.workspaceId);
  response.headers.set("X-Workspace-Type", workspace.workspaceType);
  response.headers.set("X-Workspace-Role", workspace.role);
  return response;
}

/**
 * Validates workspace access for a request.
 * Returns user and workspace context if valid, or null if invalid.
 */
export async function validateRequestWorkspace(
  req: NextRequest
): Promise<WorkspaceRequest | null> {
  // Get authenticated user
  const user = await getServerUser();
  if (!user) {
    return null;
  }

  // Extract workspace ID
  const workspaceId = await extractWorkspaceId(req);
  if (!workspaceId) {
    return null;
  }

  // Validate workspace access
  const workspace = await validateWorkspaceAccess(user.id, workspaceId);
  if (!workspace) {
    return null;
  }

  return { user, workspace };
}

/**
 * API route handler wrapper that requires workspace context.
 * Note: This is a higher-order function for workspace-scoped routes.
 * For most cases, use validateRequestWorkspace directly in route handlers.
 */
export function withWorkspace<T>(
  handler: (
    req: NextRequest,
    context: WorkspaceRequest
  ) => Promise<NextResponse<T>>
) {
  return async (req: NextRequest): Promise<NextResponse<T | { ok: false; error: string }>> => {
    const workspaceContext = await validateRequestWorkspace(req);

    if (!workspaceContext) {
      const user = await getServerUser();
      if (!user) {
        return NextResponse.json(
          { ok: false as const, error: "Unauthorized" },
          { status: 401 }
        );
      }

      return NextResponse.json(
        { ok: false as const, error: "No workspace context. Please select a workspace." },
        { status: 400 }
      );
    }

    const response = await handler(req, workspaceContext);
    return addWorkspaceToResponse(response, workspaceContext.workspace) as NextResponse<T>;
  };
}

