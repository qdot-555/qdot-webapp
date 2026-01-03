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
 * Extracts workspace ID from request in order of precedence.
 *
 * The workspace ID is extracted from the request in the following order:
 * 1. X-Workspace-Id header (highest priority - for API calls)
 * 2. taskpilot_workspace cookie (for browser requests)
 * 3. workspace query parameter (fallback)
 *
 * This allows clients to specify the workspace context in multiple ways:
 * - API clients can use the header
 * - Browser clients automatically use the cookie
 * - Direct links can use query parameters
 *
 * @param req - The Next.js request object
 * @returns The workspace ID if found, null otherwise
 *
 * @example
 * ```typescript
 * export async function GET(req: NextRequest) {
 *   const user = await getServerUser();
 *   if (!user) {
 *     return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
 *   }
 *
 *   const workspaceId = await extractWorkspaceId(req);
 *   if (!workspaceId) {
 *     return NextResponse.json({ ok: false, error: "No workspace specified" }, { status: 400 });
 *   }
 *
 *   const workspace = await validateWorkspaceAccess(user.id, workspaceId);
 *   // ...
 * }
 * ```
 *
 * @see WORKSPACE_HEADER_NAME for the header name
 * @see WORKSPACE_COOKIE_NAME for the cookie name
 * @see WORKSPACE_QUERY_PARAM for the query parameter name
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
 * Sets the workspace cookie to persist workspace context across requests.
 *
 * This function is typically called when:
 * - User switches to a different workspace
 * - User logs in and their active workspace is set
 * - User creates a new workspace and it becomes active
 *
 * The cookie is:
 * - HttpOnly (not accessible via JavaScript)
 * - Secure in production (HTTPS only)
 * - SameSite=Lax (CSRF protection)
 * - Valid for 30 days
 *
 * @param workspaceId - The workspace ID to store in the cookie
 *
 * @example
 * ```typescript
 * // After switching workspace
 * await setWorkspaceCookie(newWorkspaceId);
 *
 * // Update user's active workspace in database
 * await db.update(profiles)
 *   .set({ activeWorkspaceId: newWorkspaceId })
 *   .where(eq(profiles.userId, user.id));
 *
 * return NextResponse.json({ ok: true, message: "Workspace switched" });
 * ```
 *
 * @see clearWorkspaceCookie to remove the cookie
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
 * Clears the workspace cookie.
 *
 * This function is typically called when:
 * - User logs out
 * - User's workspace access is revoked
 * - Workspace is deleted
 *
 * @example
 * ```typescript
 * // On logout
 * await clearWorkspaceCookie();
 * await supabase.auth.signOut();
 * ```
 */
export async function clearWorkspaceCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(WORKSPACE_COOKIE_NAME);
}

/**
 * Adds workspace context to response headers.
 *
 * This helper function adds workspace information to the response headers,
 * which can be useful for:
 * - Client-side workspace context synchronization
 * - Debugging and logging
 * - API clients that need workspace info
 *
 * Headers added:
 * - X-Workspace-Id: The workspace ID
 * - X-Workspace-Type: "personal" or "organization"
 * - X-Workspace-Role: User's role in the workspace
 *
 * @param response - The Next.js response object to modify
 * @param workspace - The workspace context to add to headers
 * @returns The modified response object
 *
 * @example
 * ```typescript
 * const response = NextResponse.json({ ok: true, data: items });
 * return addWorkspaceToResponse(response, workspace);
 * ```
 *
 * @see withWorkspace which automatically adds these headers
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
 *
 * This is a convenience function that combines:
 * 1. User authentication (getServerUser)
 * 2. Workspace ID extraction (extractWorkspaceId)
 * 3. Workspace access validation (validateWorkspaceAccess)
 *
 * Use this when you need both user and workspace context in a single call.
 *
 * @param req - The Next.js request object
 * @returns Object with user and workspace context, or null if validation fails
 *
 * @example
 * ```typescript
 * export async function GET(req: NextRequest) {
 *   const context = await validateRequestWorkspace(req);
 *   if (!context) {
 *     return NextResponse.json(
 *       { ok: false, error: "Unauthorized or invalid workspace" },
 *       { status: 401 }
 *     );
 *   }
 *
 *   const { user, workspace } = context;
 *
 *   // Use workspace context for queries
 *   const items = await db
 *     .select()
 *     .from(tasks)
 *     .where(eq(tasks.workspaceId, workspace.workspaceId));
 *
 *   return NextResponse.json({ ok: true, data: items });
 * }
 * ```
 *
 * @see withWorkspace for a higher-order function wrapper
 * @see getUserContext for getting user's active workspace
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
 * Higher-order function that wraps API route handlers with workspace validation.
 *
 * This wrapper automatically:
 * 1. Validates user authentication
 * 2. Extracts and validates workspace context
 * 3. Returns appropriate error responses if validation fails
 * 4. Adds workspace headers to successful responses
 * 5. Passes validated context to your handler
 *
 * **Note:** For most cases, it's clearer to use validateRequestWorkspace directly
 * in your route handler. Use this wrapper only when you have many similar routes
 * that all need workspace validation.
 *
 * @param handler - Your route handler function that receives validated context
 * @returns Wrapped handler with automatic workspace validation
 *
 * @example
 * ```typescript
 * // Using withWorkspace wrapper
 * export const GET = withWorkspace(async (req, { user, workspace }) => {
 *   // user and workspace are guaranteed to be valid here
 *   const items = await db
 *     .select()
 *     .from(tasks)
 *     .where(eq(tasks.workspaceId, workspace.workspaceId));
 *
 *   return NextResponse.json({ ok: true, data: items });
 * });
 *
 * // Equivalent without wrapper (more explicit, recommended)
 * export async function GET(req: NextRequest) {
 *   const context = await validateRequestWorkspace(req);
 *   if (!context) {
 *     return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
 *   }
 *
 *   const { user, workspace } = context;
 *   const items = await db
 *     .select()
 *     .from(tasks)
 *     .where(eq(tasks.workspaceId, workspace.workspaceId));
 *
 *   return NextResponse.json({ ok: true, data: items });
 * }
 * ```
 *
 * @see validateRequestWorkspace for manual validation (recommended)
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

