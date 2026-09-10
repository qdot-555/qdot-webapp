import { configure } from "@testing-library/dom";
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

// jsdom ships no matchMedia, and anything that reacts to the OS colour scheme
// (next-themes, responsive hooks) calls it during render. Stub it as "no media
// query matches" for the jsdom-environment suites.
if (typeof window !== "undefined" && !window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

// Radix menus and dialogs animate open, and `findBy*` gives up after a second by
// default. On a loaded machine that second passes before the menu mounts, which
// failed a handful of the interaction suites at random. Waiting longer costs
// nothing on a passing run.
configure({ asyncUtilTimeout: 5000 });

// Global test utilities
declare global {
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
