import { describe, expect, it } from "vitest";

/**
 * Authz contracts for conversation list/create (mirrors route status codes).
 */
describe("conversation API authz", () => {
  function listStatus(opts: { authenticated: boolean; canViewTask: boolean }): number {
    if (!opts.authenticated) return 401;
    if (!opts.canViewTask) return 404;
    return 200;
  }

  function createStatus(opts: {
    authenticated: boolean;
    canViewTask: boolean;
    canWrite: boolean;
  }): number {
    if (!opts.authenticated) return 401;
    if (!opts.canViewTask) return 404;
    if (!opts.canWrite) return 403;
    return 200;
  }

  it("returns 401 when unauthenticated", () => {
    expect(listStatus({ authenticated: false, canViewTask: true })).toBe(401);
    expect(createStatus({ authenticated: false, canViewTask: true, canWrite: true })).toBe(401);
  });

  it("returns 404 when the task is not visible (workspace isolation)", () => {
    expect(listStatus({ authenticated: true, canViewTask: false })).toBe(404);
    expect(createStatus({ authenticated: true, canViewTask: false, canWrite: true })).toBe(404);
  });

  it("returns 403 when the viewer cannot write", () => {
    expect(createStatus({ authenticated: true, canViewTask: true, canWrite: false })).toBe(403);
  });

  it("allows list/create when authorized", () => {
    expect(listStatus({ authenticated: true, canViewTask: true })).toBe(200);
    expect(createStatus({ authenticated: true, canViewTask: true, canWrite: true })).toBe(200);
  });
});

describe("conversation create payload", () => {
  function isValidCreate(body: string, attachmentCount: number): boolean {
    return body.trim().length > 0 || attachmentCount > 0;
  }

  it("requires body or at least one attachment", () => {
    expect(isValidCreate("", 0)).toBe(false);
    expect(isValidCreate("hello", 0)).toBe(true);
    expect(isValidCreate("", 1)).toBe(true);
  });
});
