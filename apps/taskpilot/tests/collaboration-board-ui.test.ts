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

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WorkspaceSwitcher } from "@/components/workspace/WorkspaceSwitcher";
import { ProjectedBoardClient } from "@/components/collaborators/ProjectedBoardClient";

afterEach(() => { cleanup(); h.push.mockReset(); });

function openSwitcher(role: string, type: "organization" | "personal" = "organization") {
  h.workspaces = {
    workspaces: [{ id: "ws-b", name: "Beta Local", slug: "beta", type, orgId: "org-b", role, createdAt: "2026-10-01T00:00:00Z" }],
    activeWorkspaceId: "ws-b",
  };
  global.fetch = vi.fn(async () => ({
    ok: true,
    json: async () => ({ ok: true, partners: [{ id: "org-a", name: "Acme Local", relation: "upstream", taskCount: 2 }] }),
  })) as unknown as typeof fetch;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(createElement(QueryClientProvider, { client }, createElement(WorkspaceSwitcher, {})));
  fireEvent.click(screen.getByRole("combobox", { name: /select workspace/i }));
}

describe("workspace dropdown: collaborator organizations", () => {
  for (const role of ["owner", "admin", "member", "viewer"]) {
    it(`an organization ${role} sees the Collaborators section, and no separate Collaboration entry`, async () => {
      openSwitcher(role);
      expect(await screen.findByTestId("switcher-collaborators")).toBeTruthy();
      expect(screen.queryByRole("link", { name: /^collaboration$/i })).toBeNull();
    });
  }
  it("lists the active org's collaborator organizations, each opening its collaboration screen", async () => {
    openSwitcher("admin");
    const section = await screen.findByTestId("switcher-collaborators");
    expect(within(section).getByText("Collaborators")).toBeTruthy();
    const row = within(section).getByRole("link", { name: /acme local/i });
    expect(row.getAttribute("href")).toBe("/collaborations/org-a");
    expect(row.textContent).toMatch(/delegates to us.*2 shared tasks/i);
    expect(global.fetch).toHaveBeenCalledWith("/api/collaborations");
  });

  it("a legacy collaborator membership or a personal workspace gets no Collaborators section", () => {
    openSwitcher("collaborator");
    expect(screen.queryByTestId("switcher-collaborators")).toBeNull();
    cleanup();
    openSwitcher("owner", "personal");
    expect(screen.queryByTestId("switcher-collaborators")).toBeNull();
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

  it("search narrows the cards (the Filters popover is exercised in the browser test)", () => {
    renderBoard();
    fireEvent.change(screen.getByPlaceholderText(/search title/i), { target: { value: "calibrate" } });
    expect(screen.queryByText("Install site sensors")).toBeNull();
    expect(screen.getByText("Calibrate meters")).toBeTruthy();
    expect(screen.getByText(/showing 1 of 3 tasks/i)).toBeTruthy();
  });

  it("the toolbar has the owner's order: Search, Filters, Compact/Comfortable, board menu", () => {
    renderBoard();
    const order = [
      screen.getByPlaceholderText(/search title/i),
      screen.getByRole("button", { name: /^filters/i }),
      screen.getByRole("button", { name: /compact cards/i }),
      screen.getByRole("button", { name: /comfortable cards/i }),
      screen.getByRole("button", { name: /board menu/i }),
    ];
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(screen.queryByLabelText(/^priority$/i)).toBeNull(); // the old inline priority select is gone
  });

  it("the board menu shows the owner's options, all disabled for collaborators", async () => {
    const userEvent = (await import("@testing-library/user-event")).default;
    const user = userEvent.setup();
    renderBoard();
    await user.click(screen.getByRole("button", { name: /board menu/i }));
    for (const name of ["Rename board", "Duplicate board", "Board settings", "Add column"]) {
      const item = await screen.findByRole("menuitem", { name });
      expect(item.getAttribute("aria-disabled") ?? item.getAttribute("data-disabled")).not.toBeNull();
    }
    expect(screen.getByText(/only .* can change this board/i)).toBeTruthy();
  });

  it("opening a card opens its panel at once and loads it, without a page navigation", () => {
    window.history.replaceState(null, "", "/collaborations/board/board-a");
    const fetchMock = vi.fn(() => new Promise(() => {})); // still loading
    global.fetch = fetchMock as unknown as typeof fetch;
    renderBoard();
    fireEvent.click(screen.getByText("Install site sensors"));
    expect(window.location.search).toBe("?task=t1");
    expect(h.push).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith("/api/collaborations/board/board-a/tasks/t1", expect.objectContaining({ cache: "no-store" }));
    expect(screen.getByTestId("task-panel-loading")).toBeTruthy();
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

describe("follow-up 2: sorting, density and drag on the collaborator board", () => {
  const renderBoard = () =>
    render(createElement(ProjectedBoardClient, {
      boardId: "board-a",
      title: "Delegated tasks",
      workspaceName: "Beta Local",
      columns: COLUMNS,
      tasks: [card("t1", "Zeta survey", "c-todo", "low"), card("t2", "Alpha install", "c-todo", "urgent"), card("t3", "Mid check", "c-doing")],
    } as never));

  it("each column has the owner's Sort by… menu, with sort options only (no rename/delete)", async () => {
    const userEvent = (await import("@testing-library/user-event")).default;
    const user = userEvent.setup();
    renderBoard();
    const todo = screen.getAllByTestId("projected-column")[0];
    expect(within(todo).getAllByText(/survey|install/i).map((e) => e.textContent)).toEqual(["Zeta survey", "Alpha install"]);
    await user.click(within(todo).getByRole("button", { name: /todo sort options/i }));
    expect(screen.queryByRole("menuitem", { name: /rename/i })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: /delete/i })).toBeNull();
    await user.click(screen.getByText(/sort by/i));
    // Radix menu items select on keyboard in jsdom (real clicks are covered by the browser test).
    (await screen.findByRole("menuitemradio", { name: /title \(a–z\)/i })).focus();
    await user.keyboard("{Enter}");
    expect(within(screen.getAllByTestId("projected-column")[0]).getAllByText(/survey|install/i).map((e) => e.textContent)).toEqual(["Alpha install", "Zeta survey"]);
  });

  it("has the owner's Compact / Comfortable card toggle", () => {
    renderBoard();
    const compact = screen.getByRole("button", { name: /compact cards/i });
    const comfortable = screen.getByRole("button", { name: /comfortable cards/i });
    expect(compact.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(comfortable);
    expect(comfortable.getAttribute("aria-pressed")).toBe("true");
    expect(compact.getAttribute("aria-pressed")).toBe("false");
  });
});

describe("follow-up 2: what a drop on the collaborator board does", () => {
  it("between columns: a status move to that column; within a column, or onto nothing: no move (no reordering)", async () => {
    const { resolveProjectedMove } = await import("@/lib/tasks/projected-board-moves");
    const tasks = [
      { id: "t1", columnId: "c-todo" },
      { id: "t2", columnId: "c-todo" },
      { id: "t3", columnId: "c-doing" },
    ];
    const columnIds = ["c-todo", "c-doing", "c-done"];
    // Dropped on a column.
    expect(resolveProjectedMove({ tasks, columnIds, activeId: "t1", overId: "c-done" })).toEqual({ taskId: "t1", fromColumnId: "c-todo", toColumnId: "c-done" });
    // Dropped on a card in another column → that card's column.
    expect(resolveProjectedMove({ tasks, columnIds, activeId: "t1", overId: "t3" })).toEqual({ taskId: "t1", fromColumnId: "c-todo", toColumnId: "c-doing" });
    // Same column (onto the column or a sibling card): nothing — collaborators do not reorder.
    expect(resolveProjectedMove({ tasks, columnIds, activeId: "t1", overId: "c-todo" })).toBeNull();
    expect(resolveProjectedMove({ tasks, columnIds, activeId: "t1", overId: "t2" })).toBeNull();
    // Nowhere, unknown task or column.
    expect(resolveProjectedMove({ tasks, columnIds, activeId: "t1", overId: null })).toBeNull();
    expect(resolveProjectedMove({ tasks, columnIds, activeId: "nope", overId: "c-done" })).toBeNull();
    expect(resolveProjectedMove({ tasks, columnIds, activeId: "t1", overId: "other-board-col" })).toBeNull();
  });
});
