import { describe, expect, it } from "vitest";
import { resolveNotificationHref } from "@/lib/notifications/href";

// Follow-up 3 — a task notification links each recipient straight to the right place:
// the real board for members of the task's workspace, the collaborator projection otherwise.
describe("task notification links per recipient", () => {
  const meta = { taskId: "task-1", boardId: "board-a", messageId: "m-1" };
  it("a member of the board's workspace gets the board", () => {
    expect(resolveNotificationHref({ type: "task_conversation_message", meta })).toBe("/board/board-a?task=task-1&tab=conversation&message=m-1");
    expect(resolveNotificationHref({ type: "task_assigned", meta: { taskId: "task-1", boardId: "board-a" }, audience: "board" })).toBe("/board/board-a?task=task-1");
  });
  it("a collaborator gets its projection of the board, with the same tab and message", () => {
    expect(resolveNotificationHref({ type: "task_conversation_message", meta, audience: "collaborator" })).toBe("/collaborations/board/board-a?task=task-1&tab=conversation&message=m-1");
    expect(resolveNotificationHref({ type: "task_escalation", meta: { taskId: "task-1", boardId: "board-a" }, audience: "collaborator" })).toBe("/collaborations/board/board-a?task=task-1&tab=escalate");
  });
  it("customers keep their portal link; a stored link always wins", () => {
    expect(resolveNotificationHref({ type: "task_assigned", meta: { taskId: "t", boardId: "b" }, recipientKind: "customer", audience: "collaborator" })).toBe("/portal/board/b?task=t");
    expect(resolveNotificationHref({ type: "task_delegation", meta: { taskId: "t", boardId: "b", href: "/dashboard" }, audience: "collaborator" })).toBe("/dashboard");
  });
});
