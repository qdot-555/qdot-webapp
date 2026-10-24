// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import type { TaskDTO, ColumnDTO } from "@/components/board/board-types";

// The task page (/tasks/:id) must send only what the user changed and is allowed to
// change. A status click must not resend description, priority, assignees or due
// date (which cleared them), and a delegate's save must not carry the title.

const h = vi.hoisted(() => ({ props: null as null | Record<string, any> }));
vi.mock("@/components/board/TaskFormSheet", () => ({
  TaskFormSheet: (p: Record<string, any>) => { h.props = p; return null; },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));

import { TaskDetailClient } from "@/app/tasks/[taskId]/TaskDetailClient";

const COL_TODO: ColumnDTO = { id: "col-todo", name: "Todo", columnKind: "active", position: 0, quickAddEnabled: false };
const COL_DONE: ColumnDTO = { id: "col-done", name: "Done", columnKind: "done", position: 1, quickAddEnabled: false };
const TASK: TaskDTO = {
  id: "task-1", columnId: COL_TODO.id, title: "Install site sensors", description: "<p>Keep this</p>", priority: "high",
  position: 0, dueDate: "2026-11-30T00:00:00.000Z", completedAt: null, originalEstimateMinutes: 120, remainingEstimateMinutes: 90,
  createdAt: "2026-10-01T00:00:00.000Z", updatedAt: "2026-10-01T00:00:00.000Z",
  assignees: [{ userId: "b-staff", displayName: "B staff", avatarUrl: null }], collaborators: [], customers: [],
} as TaskDTO;

const sentBodies: Array<Record<string, unknown>> = [];
function mount(editableFields?: string[]) {
  sentBodies.length = 0;
  global.fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    sentBodies.push(JSON.parse(String(init?.body ?? "{}")));
    return { ok: true, json: async () => ({ ok: true }) } as Response;
  }) as unknown as typeof fetch;
  render(createElement(TaskDetailClient, {
    task: TASK, column: COL_TODO, columns: [COL_TODO, COL_DONE], boardId: "board-1", boardName: "Board",
    currentUserId: "u-1", currentUserRole: "admin", editableFields,
  } as never));
  return h.props!;
}
const values = (over: Record<string, unknown> = {}) => ({
  title: TASK.title, description: TASK.description, columnId: TASK.columnId, priority: TASK.priority,
  assigneeUserIds: ["b-staff"], customerIds: [], dueDate: "2026-11-30", originalEstimate: "2h", remainingEstimate: "1h 30m",
  ...over,
});

const originalFetch = global.fetch;
afterEach(() => { global.fetch = originalFetch; vi.restoreAllMocks(); });

describe("task page update payloads", () => {
  it("a status change sends only the new column", async () => {
    const props = mount([ "columnId", "description", "priority", "dueDate", "originalEstimateMinutes", "remainingEstimateMinutes", "assigneeUserIds" ]);
    await props.onStatusChange(TASK, COL_DONE.id);
    expect(sentBodies).toEqual([{ columnId: COL_DONE.id }]);
  });

  it("a delegate's save sends only changed, permitted fields (never the title)", async () => {
    const props = mount([ "columnId", "description", "priority", "dueDate", "originalEstimateMinutes", "remainingEstimateMinutes", "assigneeUserIds" ]);
    await props.executeEditTaskPatch(TASK, values({ title: "Renamed by delegate", priority: "urgent", description: "<p>New notes</p>" }));
    expect(sentBodies).toEqual([{ priority: "urgent", description: "<p>New notes</p>" }]);
  });

  it("an owner's save still sends a changed title", async () => {
    const props = mount([ "title", "description", "columnId", "priority", "assigneeUserIds", "customerIds", "dueDate", "originalEstimateMinutes", "remainingEstimateMinutes" ]);
    await props.executeEditTaskPatch(TASK, values({ title: "Renamed by owner" }));
    expect(sentBodies).toEqual([{ title: "Renamed by owner" }]);
  });

  it("estimates are sent in minutes when changed", async () => {
    const props = mount([ "originalEstimateMinutes", "remainingEstimateMinutes" ]);
    await props.executeEditTaskPatch(TASK, values({ originalEstimate: "3h" }));
    expect(sentBodies).toEqual([{ originalEstimateMinutes: 180 }]);
  });

  it("passes the server's editable fields to the form", () => {
    const props = mount(["columnId"]);
    expect(props.editableFields).toEqual(["columnId"]);
  });
});
