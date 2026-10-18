// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

// Collaboration follow-up — UI: the workspace dropdown's Collaboration entry, and the
// collaborator's projected board (full board layout, restricted controls).

const h = vi.hoisted(() => ({
  workspaces: { workspaces: [] as Array<Record<string, unknown>>, activeWorkspaceId: "" },
  push: vi.fn(),
}));
vi.mock("@/lib/hooks/useWorkspaces", () => ({
  useWorkspaces: () => ({ data: h.workspaces, isLoading: false, error: null }),
  useSwitchWorkspace: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useCreateOrganization: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/lib/hooks/useInvitations", () => ({ usePendingInvitations: () => ({ data: { invitations: [] } }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push, refresh: () => {}, replace: () => {} }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));

import { WorkspaceSwitcher } from "@/components/workspace/WorkspaceSwitcher";
import { ProjectedBoardClient } from "@/components/collaborators/ProjectedBoardClient";

afterEach(() => { cleanup(); h.push.mockReset(); });

function openSwitcher(role: string, type: "organization" | "personal" = "organization") {
  h.workspaces = {
    workspaces: [{ id: "ws-b", name: "Beta Local", slug: "beta", type, orgId: "org-b", role, createdAt: "2026-10-01T00:00:00Z" }],
    activeWorkspaceId: "ws-b",
  };
  render(createElement(WorkspaceSwitcher, {}));
  fireEvent.click(screen.getByRole("combobox", { name: /select workspace/i }));
}

describe("workspace dropdown: Collaboration entry", () => {
  for (const role of ["owner", "admin", "member", "viewer"]) {
    it(`an organization ${role} sees Collaboration, linking to /collaborations`, () => {
      openSwitcher(role);
      const link = screen.getByRole("link", { name: /^collaboration$/i });
      expect(link.getAttribute("href")).toBe("/collaborations");
    });
  }
  it("a legacy collaborator membership does not", () => {
    openSwitcher("collaborator");
    expect(screen.queryByRole("link", { name: /^collaboration$/i })).toBeNull();
  });
  it("a personal workspace does not", () => {
    openSwitcher("owner", "personal");
    expect(screen.queryByRole("link", { name: /^collaboration$/i })).toBeNull();
  });
});

const COLUMNS = [
  { id: "c-todo", name: "Todo", position: 0, columnKind: "backlog", quickAddEnabled: false },
  { id: "c-doing", name: "In Progress", position: 1, columnKind: "active", quickAddEnabled: false },
  { id: "c-done", name: "Done", position: 2, columnKind: "done", quickAddEnabled: false },
];
const card = (id: string, title: string, columnId: string, priority = "medium") => ({
  id, title, priority, columnId, position: 0, dueDate: null, completedAt: null,
  assignees: [{ userId: "u-b", displayName: "Bea Member", avatarUrl: null }], upstreamName: "Acme Local",
});

describe("the collaborator's projected board", () => {
  const renderBoard = () =>
    render(createElement(ProjectedBoardClient, {
      boardId: "board-a",
      title: "Delegated tasks",
      workspaceName: "Beta Local",
      columns: COLUMNS,
      tasks: [card("t1", "Install site sensors", "c-doing", "high"), card("t2", "Calibrate meters", "c-todo"), card("t3", "Ship report", "c-done", "low")],
    } as never));

  it("shows every workflow column in order, each task in its column, under a neutral title", () => {
    renderBoard();
    expect(screen.getByRole("heading", { name: "Delegated tasks" })).toBeTruthy();
    const columns = screen.getAllByTestId("projected-column");
    expect(columns.map((c) => c.getAttribute("data-column-name"))).toEqual(["Todo", "In Progress", "Done"]);
    expect(within(columns[1]).getByText("Install site sensors")).toBeTruthy();
    expect(within(columns[0]).getByText("Calibrate meters")).toBeTruthy();
    expect(within(columns[2]).getByText("Ship report")).toBeTruthy();
  });

  it("search and the priority filter narrow the cards", () => {
    renderBoard();
    fireEvent.change(screen.getByPlaceholderText(/search title/i), { target: { value: "calibrate" } });
    expect(screen.queryByText("Install site sensors")).toBeNull();
    expect(screen.getByText("Calibrate meters")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/search title/i), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText(/priority/i), { target: { value: "high" } });
    expect(screen.getByText("Install site sensors")).toBeTruthy();
    expect(screen.queryByText("Calibrate meters")).toBeNull();
  });

  it("opening a card goes to the task over this projection", () => {
    renderBoard();
    fireEvent.click(screen.getByText("Install site sensors"));
    expect(h.push).toHaveBeenCalledWith("/collaborations/board/board-a?task=t1", { scroll: false });
  });

  it("has no creator-only controls (add task, add/rename/delete column, board settings)", () => {
    renderBoard();
    expect(screen.queryByRole("button", { name: /add task/i })).toBeNull();
    expect(screen.queryByText(/create column/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /column options/i })).toBeNull();
    expect(screen.queryByPlaceholderText(/task title/i)).toBeNull();
  });

  it("shows a clear empty state when nothing matches", () => {
    renderBoard();
    fireEvent.change(screen.getByPlaceholderText(/search title/i), { target: { value: "zzz-no-match" } });
    expect(screen.getByText(/no delegated tasks match/i)).toBeTruthy();
  });
});
