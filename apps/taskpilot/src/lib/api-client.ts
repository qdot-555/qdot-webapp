/**
 * Central API client for consistent fetch, JSON parse, and error handling.
 * Replaces repeated patterns: fetch → res.json() → check res.ok/data.ok → throw.
 */

import { API_ERRORS } from "@/lib/constants";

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

export const apiClient = {
  async get<T = ApiResponseBody>(
    path: string,
    errorMessage: string = API_ERRORS.FAILED_TO_FETCH,
    init?: RequestInit
  ): Promise<T> {
    const res = await fetch(path, { ...defaultOptions, ...init, method: "GET", cache: "no-store" });
    return handleResponse<T>(res, errorMessage);
  },

  async post<T = ApiResponseBody>(
    path: string,
    body?: unknown,
    errorMessage: string = API_ERRORS.FAILED_TO_SAVE
  ): Promise<T> {
    const res = await fetch(path, {
      ...defaultOptions,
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
      ...defaultOptions,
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
      ...defaultOptions,
      method: "PUT",
      body: JSON.stringify(body),
    });
    return handleResponse<T>(res, errorMessage);
  },

  async delete<T = ApiResponseBody>(path: string, errorMessage: string = API_ERRORS.FAILED_TO_SAVE): Promise<T> {
    const res = await fetch(path, { ...defaultOptions, method: "DELETE" });
    return handleResponse<T>(res, errorMessage);
  },
};
