// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), back: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
// The columns' own content is the ordinary task panel, tested elsewhere: here it is a marker.
vi.mock("@/app/tasks/[taskId]/TaskDetailClient", () => ({
  TaskDetailClient: (props: { task: { title: string }; presentation?: string }) =>
    createElement("div", { "data-testid": "task-panel", "data-presentation": props.presentation }, props.task.title),
}));
vi.mock("@/components/collaborators/CollaborationPanel", () => ({
  CollaborationPanel: (props: { task: { title: string }; partnerName: string; open: boolean }) =>
    createElement("div", { "data-testid": "collaboration-panel", "data-open": String(props.open) }, `${props.task.title} · ${props.partnerName}`),
}));

import { CollaborationSplitView, type SplitCollaboration } from "@/components/collaborators/CollaborationSplitView";
import { recordLocation, resetLocations } from "@/lib/navigation/previous-location";

const taskProps = (id: string, title: string, columnName = "To Do") =>
  ({
    task: { id, title },
    column: { id: `${id}-col`, name: columnName },
    boardId: "board-1",
    boardName: "Main board",
    currentUserId: "u1",
  }) as never;

const collab = (c: Pick<SplitCollaboration, "subtaskId" | "partnerOrgName" | "status"> & Partial<SplitCollaboration>): SplitCollaboration => ({
  delegationId: `d-${c.subtaskId}`,
  waitingNote: null,
  endedReason: null,
  columnName: null,
  ...c,
});

const collabs: SplitCollaboration[] = [
  collab({ subtaskId: "s1", partnerOrgName: "BuildCo", status: "active" }),
  collab({ subtaskId: "s2", partnerOrgName: "LabourPro", status: "pending" }),
];

function renderView(selected: string | null = "s1", list = collabs, canManage = true) {
  const chosen = list.find((c) => c.subtaskId === selected);
  return render(
    createElement(CollaborationSplitView, {
      taskId: "t1",
      original: taskProps("t1", "Road project"),
      originalLabel: "Original",
      originalHref: "/board/board-1?task=t1",
      collaborations: list,
      canManage,
      selected: chosen ? { collaboration: chosen, props: taskProps(chosen.subtaskId, `Road project (${chosen.partnerOrgName})`) } : null,
    })
  );
}

describe("CollaborationSplitView", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
  });
  afterEach(() => window.localStorage.clear());

  it("shows the original as its task panel and the collaboration as a collaboration panel, never the task twice", () => {
    renderView();
    const panels = screen.getAllByTestId("task-panel");
    expect(panels.map((p) => p.textContent)).toEqual(["Road project"]);
    expect(panels[0].getAttribute("data-presentation")).toBe("panel");
    expect(screen.getByTestId("collaboration-panel").textContent).toBe("Road project (BuildCo) · BuildCo");
    expect(screen.getByRole("separator", { name: /resize/i })).toBeTruthy();
  });

  it("collapses the original to a strip and expands it again", () => {
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Collapse the original" }));
    expect(screen.queryByTestId("task-panel")).toBeNull();
    expect(screen.getByTestId("collaboration-panel")).toBeTruthy();
    expect(screen.queryByRole("separator")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Expand Road project" }));
    expect(screen.getAllByTestId("task-panel")).toHaveLength(1);
  });

  it("resizes with the arrow keys, within limits, and remembers the split", () => {
    const { container } = renderView();
    const split = container.querySelector<HTMLElement>("[style]")!;
    const divider = screen.getByRole("separator");
    fireEvent.keyDown(divider, { key: "ArrowRight" });
    expect(split.style.getPropertyValue("--split-left")).toBe("45%");
    expect(window.localStorage.getItem("collab-split:left-pct")).toBe("45");
    for (let i = 0; i < 20; i++) fireEvent.keyDown(divider, { key: "ArrowLeft" });
    expect(split.style.getPropertyValue("--split-left")).toBe("20%");
  });

  it("restores a remembered split", () => {
    window.localStorage.setItem("collab-split:left-pct", "60");
    const { container } = renderView();
    expect(container.querySelector<HTMLElement>("[style]")!.style.getPropertyValue("--split-left")).toBe("60%");
  });

  it("switches between collaborations and closes back to the original", () => {
    renderView();
    fireEvent.change(screen.getByRole("combobox", { name: "Collaboration shown" }), { target: { value: "s2" } });
    expect(router.replace).toHaveBeenCalledWith("/tasks/t1/split?with=s2", { scroll: false });
    // Opened directly: closing replaces this page with the original (never adds one).
    fireEvent.click(screen.getByRole("button", { name: "Close the collaboration" }));
    expect(router.replace).toHaveBeenCalledWith("/board/board-1?task=t1", { scroll: false });
    expect(router.push).not.toHaveBeenCalled();
  });

  it("closing returns through history when it was opened from the original task", () => {
    resetLocations();
    recordLocation("/board/board-1?task=t1");
    recordLocation("/tasks/t1/split?with=s1");
    router.back.mockClear();
    window.history.pushState(null, "", "/tasks/t1/split?with=s1"); // there is a page to go back to
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(router.back).toHaveBeenCalledTimes(1);
    resetLocations();
  });

  it("offers the collaborations to choose from when none is open", () => {
    renderView(null);
    expect(screen.getAllByTestId("task-panel")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "LabourPro · Invited" }));
    expect(router.replace).toHaveBeenCalledWith("/tasks/t1/split?with=s2", { scroll: false });
  });

  it("says so when the task has no collaborations", () => {
    renderView(null, []);
    expect(screen.getByText(/no collaborations yet/i)).toBeTruthy();
  });

  it("phones: a toggle shows one task at a time", () => {
    renderView();
    const toggle = screen.getByRole("tab", { name: "Original" });
    expect(screen.getByRole("tab", { name: "Collaboration" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-selected")).toBe("true");
  });

  /** The header's ⋯ menu, opened; its items' names. */
  const menuItems = () => {
    fireEvent.pointerDown(screen.getByRole("button", { name: "More actions" }), { button: 0, ctrlKey: false, pointerType: "mouse" });
    return screen.queryAllByRole("menuitem").map((m) => m.textContent?.trim());
  };

  it("keeps two everyday actions in the header and the rest in its menu, Stop last", () => {
    renderView();
    for (const name of ["Waiting note", "Escalate"]) expect(screen.getByRole("button", { name })).toBeTruthy();
    for (const name of ["Hand over", "Columns", "Stop", "Start"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(menuItems()).toEqual(["Hand over…", "Columns…", "Stop collaboration…"]);
  });

  it("shows the waiting note under the header, with Edit note", () => {
    renderView("s1", [collab({ subtaskId: "s1", partnerOrgName: "BuildCo", status: "active", waitingNote: "Materials on the 20th" })]);
    expect(screen.getByTestId("collaboration-waiting-note").textContent).toContain("Materials on the 20th");
    expect(screen.getByRole("button", { name: /Edit note/ })).toBeTruthy();
    // Hand over needs a second open collaboration.
    expect(menuItems()).toEqual(["Columns…", "Stop collaboration…"]);
  });

  it("offers Start, and Withdraw in the menu, on a collaboration that is on hold", () => {
    renderView("s3", [...collabs, collab({ subtaskId: "s3", partnerOrgName: "FinishRight", status: "on_hold" })]);
    expect(screen.getByRole("button", { name: "Start" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Escalate" })).toBeNull();
    expect(menuItems()).toContain("Withdraw invitation…");
  });

  it("shows the reason, and no actions, on a stopped collaboration", () => {
    renderView("s1", [collab({ subtaskId: "s1", partnerOrgName: "BuildCo", status: "revoked", endedReason: "Budget cut" })]);
    expect(screen.getByText("Budget cut")).toBeTruthy();
    for (const name of ["Waiting note", "Escalate", "More actions"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.getByTestId("collaboration-state").textContent).toBe("Stopped");
  });

  it("gives members who are not owner or admin no lifecycle actions", () => {
    renderView("s1", collabs, false);
    expect(screen.queryByRole("button", { name: "Waiting note" })).toBeNull();
    expect(menuItems()).toEqual(["Columns…"]);
  });

  it("names the partner and, as a tag, its current column while active", () => {
    renderView("s1", [collab({ subtaskId: "s1", partnerOrgName: "BuildCo", status: "active", columnName: "Quotation" })]);
    expect(screen.getByText("BuildCo")).toBeTruthy();
    expect(screen.getByTestId("collaboration-state").textContent).toBe("Quotation");
    expect(screen.getByTestId("collaboration-panel").getAttribute("data-open")).toBe("true");
  });

  it("an ended collaboration's panel is read-only", () => {
    renderView("s1", [collab({ subtaskId: "s1", partnerOrgName: "BuildCo", status: "revoked", endedReason: "Budget cut" })]);
    expect(screen.getByTestId("collaboration-panel").getAttribute("data-open")).toBe("false");
  });

});
