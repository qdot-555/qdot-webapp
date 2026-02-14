import { NextRequest } from "next/server";

export interface MockRequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  searchParams?: Record<string, string>;
  cookies?: Record<string, string>;
}

/**
 * Create a mock NextRequest for testing API routes
 */
export function createMockRequest(
  url: string,
  options: MockRequestOptions = {}
): NextRequest {
  const {
    method = "GET",
    body,
    headers = {},
    searchParams = {},
    cookies = {},
  } = options;

  // Build URL with search params
  const urlObj = new URL(url, "http://localhost:3000");
  Object.entries(searchParams).forEach(([key, value]) => {
    urlObj.searchParams.set(key, value);
  });

  // Build headers
  const reqHeaders = new Headers(headers);
  if (body && !reqHeaders.has("content-type")) {
    reqHeaders.set("content-type", "application/json");
  }

  // Build cookie header
  if (Object.keys(cookies).length > 0) {
    const cookieString = Object.entries(cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
    reqHeaders.set("cookie", cookieString);
  }

  // Create request - use type assertion to handle NextRequest's stricter RequestInit type
  const requestInit = {
    method,
    headers: reqHeaders,
    body: body && method !== "GET" && method !== "HEAD" ? JSON.stringify(body) : undefined,
  };

  return new NextRequest(urlObj.toString(), requestInit as ConstructorParameters<typeof NextRequest>[1]);
}

/**
 * Helper to extract JSON response data
 */
export async function getResponseJson<T = unknown>(
  response: Response | { json: () => Promise<T>; status: number }
): Promise<{ data: T; status: number }> {
  const data = await response.json();
  return {
    data: data as T,
    status: response.status,
  };
}

/**
 * Create POST request with JSON body
 */
export function createPostRequest(
  url: string,
  body: unknown,
  options: Omit<MockRequestOptions, "method" | "body"> = {}
): NextRequest {
  return createMockRequest(url, { ...options, method: "POST", body });
}

/**
 * Create PATCH request with JSON body
 */
export function createPatchRequest(
  url: string,
  body: unknown,
  options: Omit<MockRequestOptions, "method" | "body"> = {}
): NextRequest {
  return createMockRequest(url, { ...options, method: "PATCH", body });
}

/**
 * Create DELETE request
 */
export function createDeleteRequest(
  url: string,
  options: Omit<MockRequestOptions, "method"> = {}
): NextRequest {
  return createMockRequest(url, { ...options, method: "DELETE" });
}

/**
 * Create request with workspace header
 */
export function createWorkspaceRequest(
  url: string,
  workspaceId: string,
  options: MockRequestOptions = {}
): NextRequest {
  return createMockRequest(url, {
    ...options,
    headers: {
      ...options.headers,
      "X-Workspace-Id": workspaceId,
    },
  });
}

/**
 * Create request with workspace cookie
 */
export function createWorkspaceCookieRequest(
  url: string,
  workspaceId: string,
  options: MockRequestOptions = {}
): NextRequest {
  return createMockRequest(url, {
    ...options,
    cookies: {
      ...options.cookies,
      taskpilot_workspace: workspaceId,
    },
  });
}

