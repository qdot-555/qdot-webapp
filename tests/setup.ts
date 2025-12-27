import { vi } from "vitest";

// Mock NextResponse for API route tests
vi.mock("next/server", async () => {
  const actual = await vi.importActual("next/server");
  return {
    ...actual,
    NextResponse: {
      json: (data: unknown, init?: ResponseInit) => {
        return {
          json: async () => data,
          status: init?.status ?? 200,
          ok: !init?.status || init.status < 400,
          headers: new Headers(init?.headers),
        };
      },
      redirect: (url: string) => ({
        redirect: true,
        url,
        status: 302,
      }),
    },
  };
});

// Global test utilities
declare global {
  // eslint-disable-next-line no-var
  var testDb: {
    profiles: Map<string, unknown>;
    workspaces: Map<string, unknown>;
    organizations: Map<string, unknown>;
    memberships: Map<string, unknown>;
    invitations: Map<string, unknown>;
  };
}

// Reset test database before each test
beforeEach(() => {
  global.testDb = {
    profiles: new Map(),
    workspaces: new Map(),
    organizations: new Map(),
    memberships: new Map(),
    invitations: new Map(),
  };
});

