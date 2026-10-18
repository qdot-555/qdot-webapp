// @vitest-environment jsdom
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { DelegatedTasksSection } from "@/components/collaborators/DelegatedTasksSection";
import { PartnerCollaborationView } from "@/components/collaborators/PartnerCollaborationView";
import { collaborationTaskHref, delegatedBoardTaskHref } from "@/lib/tasks/collaboration-links";

// Collaboration Stage 5 — every way into a delegated task opens it over the board projection,
// never a standalone page; the caller's own tasks open on its own board.

describe("delegated task links", () => {
  it("open over the projection of the owner's board", () => {
    expect(delegatedBoardTaskHref("board-a", "task-1")).toBe("/collaborations/board/board-a?task=task-1");
    expect(collaborationTaskHref({ id: "task-1", boardId: "board-a", ownBoard: false })).toBe("/collaborations/board/board-a?task=task-1");
    expect(collaborationTaskHref({ id: "task-2", boardId: "board-b", ownBoard: true })).toBe("/board/board-b?task=task-2");
  });

  it('"Delegated to Us" → Open task goes to the projection', () => {
    render(createElement(DelegatedTasksSection, {
      currentUserId: "u",
      tasks: [{ id: "task-1", title: "Install site sensors", priority: "medium", dueDate: null, updatedAt: "2026-10-18T00:00:00Z",
        boardId: "board-a", boardName: "Delegated tasks", columnId: "c", columnName: "Todo", delegatedByOrgId: "org-a", delegatedByOrgName: "Acme Local" }],
    }));
    expect(screen.getByRole("link", { name: /install site sensors/i }).getAttribute("href")).toBe("/collaborations/board/board-a?task=task-1");
  });

  it("the partner view links each task to the right place", () => {
    render(createElement(PartnerCollaborationView, {
      partner: { id: "org-a", name: "Acme Local" },
      tasks: [
        { id: "task-1", title: "From them", priority: "medium", status: "Todo", completed: false, direction: "from_partner", boardId: "board-a", ownBoard: false, boardLabel: "Delegated tasks" },
        { id: "task-2", title: "From us", priority: "low", status: "Done", completed: true, direction: "to_partner", boardId: "board-b", ownBoard: true, boardLabel: "Our board" },
      ],
    }));
    expect(screen.getByRole("link", { name: /from them/i }).getAttribute("href")).toBe("/collaborations/board/board-a?task=task-1");
    expect(screen.getByRole("link", { name: /from us/i }).getAttribute("href")).toBe("/board/board-b?task=task-2");
  });
});

describe("partner screen tabs", () => {
  const row = (id: string, direction: "from_partner" | "to_partner") => ({
    id, title: `Task ${id}`, priority: "medium", status: "Todo", completed: false, direction, boardId: "b", ownBoard: direction === "to_partner", boardLabel: "Board",
  });
  it("one direction only: no tabs (All would be the same list)", () => {
    render(createElement(PartnerCollaborationView, { partner: { id: "o", name: "Acme Local" }, tasks: [row("1", "from_partner")] }));
    expect(screen.queryByRole("tablist")).toBeNull();
  });
  it("both directions: All / Delegated to us / Delegated by us", () => {
    render(createElement(PartnerCollaborationView, { partner: { id: "o", name: "Acme Local" }, tasks: [row("1", "from_partner"), row("2", "to_partner")] }));
    expect(screen.getAllByRole("tab").map((t) => t.textContent?.replace(/\d+$/, ""))).toEqual(["All", "Delegated to us", "Delegated by us"]);
  });
});
