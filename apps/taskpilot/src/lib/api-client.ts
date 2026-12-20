/**
 * Central API client for consistent fetch, JSON parse, and error handling.
 * Replaces repeated patterns: fetch → res.json() → check res.ok/data.ok → throw.
 */

import { API_ERRORS } from "@/lib/constants";
import { fileNameOf } from "./save-file";

/** Must match `WORKSPACE_HEADER_NAME` in workspace-middleware (avoid importing server modules). */
const WORKSPACE_HEADER_NAME = "X-Workspace-Id";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly body?: unknown
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type ApiResponseBody = { ok?: boolean; error?: string; [key: string]: unknown };

/**
 * Optional per-request workspace for Organization Settings when the active
 * workspace must stay unchanged (e.g. editing Org B while working in Org A).
 */
let workspaceIdOverride: string | null = null;

export function setApiWorkspaceOverride(workspaceId: string | null): void {
  workspaceIdOverride = workspaceId;
}

export function getApiWorkspaceOverride(): string | null {
  return workspaceIdOverride;
}

function withDefaultHeaders(init?: RequestInit): RequestInit {
  const headers = new Headers(defaultOptions.headers);
  if (init?.headers) {
    new Headers(init.headers).forEach((value, key) => {
      headers.set(key, value);
    });
  }
  if (workspaceIdOverride) {
    headers.set(WORKSPACE_HEADER_NAME, workspaceIdOverride);
  }
  return { ...defaultOptions, ...init, headers };
}

async function parseResponse(res: Response): Promise<ApiResponseBody | null> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as ApiResponseBody;
  } catch {
    return null;
  }
}

async function handleResponse<T>(
  res: Response,
  defaultError: string
): Promise<T> {
  const data = await parseResponse(res);
  const message = data?.error ?? defaultError;
  if (!res.ok) {
    throw new ApiError(message, res.status, data);
  }
  if (data && data.ok === false) {
    throw new ApiError(message, res.status, data);
  }
  return data as unknown as T;
}

const defaultOptions: RequestInit = {
  headers: { "Content-Type": "application/json" },
  credentials: "same-origin",
};

/** Warnings an export sent with its file: a URI-encoded JSON list of messages. */
function warningsOf(header: string | null): string[] {
  if (!header) return [];
  try {
    const v: unknown = JSON.parse(decodeURIComponent(header));
    return Array.isArray(v) ? v.filter((m): m is string => typeof m === "string") : [];
  } catch {
    return [];
  }
}

export const apiClient = {
  async get<T = ApiResponseBody>(
    path: string,
    errorMessage: string = API_ERRORS.FAILED_TO_FETCH,
    init?: RequestInit
  ): Promise<T> {
    const res = await fetch(path, {
      ...withDefaultHeaders(init),
      method: "GET",
      cache: "no-store",
    });
    return handleResponse<T>(res, errorMessage);
  },

  async post<T = ApiResponseBody>(
    path: string,
    body?: unknown,
    errorMessage: string = API_ERRORS.FAILED_TO_SAVE
  ): Promise<T> {
    const res = await fetch(path, {
      ...withDefaultHeaders(),
      method: "POST",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return handleResponse<T>(res, errorMessage);
  },

  async patch<T = ApiResponseBody>(
    path: string,
    body: unknown,
    errorMessage: string = API_ERRORS.FAILED_TO_SAVE
  ): Promise<T> {
    const res = await fetch(path, {
      ...withDefaultHeaders(),
      method: "PATCH",
      body: JSON.stringify(body),
    });
    return handleResponse<T>(res, errorMessage);
  },

  async put<T = ApiResponseBody>(
    path: string,
    body: unknown,
    errorMessage: string = API_ERRORS.FAILED_TO_SAVE
  ): Promise<T> {
    const res = await fetch(path, {
      ...withDefaultHeaders(),
      method: "PUT",
      body: JSON.stringify(body),
    });
    return handleResponse<T>(res, errorMessage);
  },

  async delete<T = ApiResponseBody>(path: string, errorMessage: string = API_ERRORS.FAILED_TO_SAVE): Promise<T> {
    const res = await fetch(path, { ...withDefaultHeaders(), method: "DELETE" });
    return handleResponse<T>(res, errorMessage);
  },

  /** A file the server sends back; a failure still answers with the usual JSON error. */
  async blob(path: string, errorMessage: string = API_ERRORS.FAILED_TO_FETCH): Promise<Blob> {
    const res = await fetch(path, { ...withDefaultHeaders(), method: "GET", cache: "no-store" });
    if (!res.ok) {
      const data = await parseResponse(res);
      throw new ApiError(data?.error ?? errorMessage, res.status, data);
    }
    return res.blob();
  },

  /**
   * A file from a GET, or from a POST when `body` is given, with the name the
   * server gave it. A failure still answers with the usual JSON error.
   */
  async file(
    path: string,
    body?: unknown,
    errorMessage: string = API_ERRORS.FAILED_TO_FETCH
  ): Promise<{ blob: Blob; fileName: string | null; warnings: string[] }> {
    const res = await fetch(path, {
      ...withDefaultHeaders(),
      method: body === undefined ? "GET" : "POST",
      cache: "no-store",
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!res.ok) {
      const data = await parseResponse(res);
      throw new ApiError(data?.error ?? errorMessage, res.status, data);
    }
    return {
      blob: await res.blob(),
      fileName: fileNameOf(res.headers.get("content-disposition")),
      warnings: warningsOf(res.headers.get("x-export-warnings")),
    };
  },
};
