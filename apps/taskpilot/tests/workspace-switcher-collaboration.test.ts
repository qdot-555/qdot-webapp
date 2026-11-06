// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

// The workspace dropdown follows the open collaboration: on a partner's screen, delegated board
// or delegated task it shows that partner (ticked in Collaborators); choosing the own workspace
// goes back home. Elsewhere it shows the active workspace as before.

const h = vi.hoisted(() => ({
  workspaces: { workspaces: [] as Array<Record<string, unknown>>, activeWorkspaceId: "" },
  push: vi.fn(),
  mutateAsync: vi.fn(),
  pathname: "/dashboard",
  search: "",
}));
vi.mock("@/lib/hooks/useWorkspaces", () => ({
  useWorkspaces: () => ({ data: h.workspaces, isLoading: false, error: null }),
  useSwitchWorkspace: () => ({ mutate: vi.fn(), mutateAsync: h.mutateAsync, isPending: false }),
  useCreateOrganization: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/lib/hooks/useInvitations", () => ({ usePendingInvitations: () => ({ data: { invitations: [] } }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push, refresh: () => {}, replace: () => {} }),
  usePathname: () => h.pathname,
  useSearchParams: () => new URLSearchParams(h.search),
}));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WorkspaceSwitcher } from "@/components/workspace/WorkspaceSwitcher";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const APPLE = uuid(1);
const XENO = uuid(2);
const BOARD = uuid(10);
const MIXED = uuid(11);
const TASK = uuid(20);

afterEach(() => { cleanup(); h.push.mockReset(); h.mutateAsync.mockReset(); });

function renderAt(pathname: string, search = "") {
  h.pathname = pathname;
  h.search = search;
  h.workspaces = {
    workspaces: [{ id: "ws-3p", name: "3rd party Workspace", slug: "3p", type: "organization", orgId: "org-3p", role: "admin", createdAt: "2026-10-01T00:00:00Z" }],
    activeWorkspaceId: "ws-3p",
  };
  global.fetch = vi.fn(async () => ({
    ok: true,
    json: async () => ({
      ok: true,
      partners: [
        { id: APPLE, name: "apple", relation: "upstream", taskCount: 1, incomingTaskIds: [TASK], incomingBoardIds: [BOARD, MIXED] },
        { id: XENO, name: "xeno", relation: "upstream", taskCount: 1, incomingTaskIds: [uuid(21)], incomingBoardIds: [MIXED] },
      ],
    }),
  })) as unknown as typeof fetch;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(createElement(QueryClientProvider, { client }, createElement(WorkspaceSwitcher, {})));
  return screen.getByRole("combobox", { name: /select workspace/i });
}

describe("workspace dropdown follows the open collaboration", () => {
  it("shows the workspace on ordinary pages (no partner list fetched)", async () => {
    const trigger = renderAt("/dashboard");
    expect(trigger.textContent).toContain("3rd party Workspace");
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("on the partner's screen it shows the partner, ticked under Collaborators", async () => {
    const trigger = renderAt(`/collaborations/${APPLE}`);
    await waitFor(() => expect(trigger.textContent).toContain("apple"));
    expect(trigger.textContent).not.toContain("3rd party Workspace");
    fireEvent.click(trigger);
    const row = within(await screen.findByTestId("switcher-collaborators")).getByRole("link", { name: /apple/i });
    expect(row.getAttribute("aria-current")).toBe("page");
  });

  it("on the delegated board and on a delegated task it shows the delegating partner", async () => {
    let trigger = renderAt(`/collaborations/board/${BOARD}`, `task=${TASK}`);
    await waitFor(() => expect(trigger.textContent).toContain("apple"));
    cleanup();
    trigger = renderAt(`/tasks/${TASK}`);
    await waitFor(() => expect(trigger.textContent).toContain("apple"));
  });

  it("a board holding tasks from two partners shows a neutral label, naming no organization", async () => {
    const trigger = renderAt(`/collaborations/board/${MIXED}`);
    await waitFor(() => expect(trigger.textContent).toContain("Collaboration"));
    expect(trigger.textContent).not.toMatch(/apple|xeno|3rd party Workspace/);
  });

  it("choosing the own workspace while viewing a partner goes home without switching", async () => {
    const trigger = renderAt(`/collaborations/${APPLE}`);
    await waitFor(() => expect(trigger.textContent).toContain("apple"));
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByText("3rd party Workspace"));
    expect(h.push).toHaveBeenCalledWith("/dashboard");
    expect(h.mutateAsync).not.toHaveBeenCalled();
  });
});
