// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// The shared parts are tested elsewhere: here they are markers.
vi.mock("@/components/board/TaskConversationPanel", () => ({
  TaskConversationPanel: (p: { taskId: string; readOnly?: boolean }) =>
    createElement("div", { "data-testid": "conversation", "data-readonly": String(Boolean(p.readOnly)) }, p.taskId),
}));
vi.mock("@/components/board/DescriptionAttachmentsCumulative", () => ({
  DescriptionAttachmentsCumulative: () => createElement("div", { "data-testid": "files" }),
}));
vi.mock("@/components/richtext/RichTextEditor", () => ({
  RichTextEditor: (p: { value: string; onChange: (v: string) => void; ariaLabel?: string }) =>
    createElement("textarea", { "aria-label": p.ariaLabel, value: p.value, onChange: (e: { target: { value: string } }) => p.onChange(e.target.value) }),
}));
vi.mock("@/components/richtext/RichTextContent", () => ({
  RichTextContent: (p: { value: string }) => createElement("div", null, p.value),
}));

import { CollaborationPanel } from "@/components/collaborators/CollaborationPanel";
import { suggestOriginalDone } from "@/lib/tasks/collaboration-queries";

const task = {
  id: "sub-1",
  title: "Road project",
  description: "Lay 2 km of road",
  columnId: "c-todo",
  priority: "high" as const,
  dueDate: "2026-12-05T00:00:00.000Z",
};
const columns = [
  { id: "c-todo", name: "To Do", columnKind: "backlog" },
  { id: "c-quote", name: "Quotation", columnKind: "active" },
  { id: "c-done", name: "Done", columnKind: "done" },
];

function renderPanel(extra: Partial<Parameters<typeof CollaborationPanel>[0]> = {}) {
  const onChanged = vi.fn();
  render(
    createElement(CollaborationPanel, {
      task,
      columns,
      partnerName: "BuildCo",
      currentUserId: "u1",
      open: true,
      onChanged,
      ...extra,
    })
  );
  return { onChanged };
}

const fetchMock = vi.fn();

describe("CollaborationPanel", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ok: true, history: [] }) });
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("is not a second copy of the task: the brief is collapsed, no Save, no time or assignees", () => {
    renderPanel();
    expect(screen.queryByText("Lay 2 km of road")).toBeNull();
    expect(screen.getByRole("button", { name: /Brief sent to BuildCo/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Save$/ })).toBeNull();
    expect(screen.queryByText(/Log time|Assignees/)).toBeNull();
    expect(screen.getByTestId("conversation").textContent).toBe("sub-1");
    expect(screen.getByTestId("files")).toBeTruthy();
  });

  it("moves the collaboration to another column at once", async () => {
    const { onChanged } = renderPanel();
    expect(screen.getByRole("radio", { name: "To Do" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "Quotation" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/tasks/sub-1");
    expect(JSON.parse(init.body)).toEqual({ columnId: "c-quote" });
    expect(screen.getByRole("radio", { name: "Quotation" }).getAttribute("aria-checked")).toBe("true");
  });

  it("puts the column back when the move is refused", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ ok: false, error: "Not allowed" }) });
    const { onChanged } = renderPanel();
    fireEvent.click(screen.getByRole("radio", { name: "Done" }));
    await waitFor(() => expect(screen.getByRole("radio", { name: "To Do" }).getAttribute("aria-checked")).toBe("true"));
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("edits the brief: only what changed is sent", async () => {
    const { onChanged } = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /Edit brief/ }));
    fireEvent.change(screen.getByLabelText("Brief description"), { target: { value: "Lay 3 km of road" } });
    fireEvent.click(screen.getByRole("button", { name: "Save brief" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ description: "Lay 3 km of road" });
  });

  it("an ended collaboration is a read-only record", () => {
    renderPanel({ open: false });
    expect(screen.getAllByRole("radio").every((r) => (r as HTMLButtonElement).disabled)).toBe(true);
    expect(screen.queryByRole("button", { name: /Edit brief/ })).toBeNull();
    expect(screen.getByTestId("conversation").getAttribute("data-readonly")).toBe("true");
  });

  it("follows the fields the server allows", () => {
    renderPanel({ editableFields: ["priority"] });
    expect(screen.getAllByRole("radio").every((r) => (r as HTMLButtonElement).disabled)).toBe(true);
    expect(screen.queryByRole("button", { name: /Edit brief/ })).toBeNull();
  });

  it("loads the history when opened", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, history: [{ id: "e1", at: new Date().toISOString(), text: "Moved to Quotation", reason: null, actorName: "Chris", actorOrgName: "BuildCo" }] }),
    });
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /History/ }));
    await screen.findByText("Moved to Quotation");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/tasks/sub-1/collaboration-history");
  });
});

describe("suggestOriginalDone", () => {
  const done = { id: "o-done", name: "Done" };
  it("offers Done when every running collaboration is active and done", () => {
    expect(
      suggestOriginalDone(
        [
          { status: "active", columnKind: "done" },
          { status: "revoked", columnKind: "active" },
        ],
        { columnKind: "active", doneColumn: done }
      )
    ).toEqual({ columnId: "o-done", columnName: "Done" });
  });
  it("not while one is still working, invited or on hold, nor when the original is done or none run", () => {
    const original = { columnKind: "active", doneColumn: done };
    expect(suggestOriginalDone([{ status: "active", columnKind: "done" }, { status: "active", columnKind: "active" }], original)).toBeNull();
    expect(suggestOriginalDone([{ status: "active", columnKind: "done" }, { status: "on_hold", columnKind: "backlog" }], original)).toBeNull();
    expect(suggestOriginalDone([{ status: "revoked", columnKind: "done" }], original)).toBeNull();
    expect(suggestOriginalDone([{ status: "active", columnKind: "done" }], { columnKind: "done", doneColumn: done })).toBeNull();
    expect(suggestOriginalDone([{ status: "active", columnKind: "done" }], { columnKind: "active", doneColumn: null })).toBeNull();
  });
});
