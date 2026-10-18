// @vitest-environment jsdom
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { DescriptionHistoryRow } from "@/components/board/DescriptionHistoryRows";

// Activity history: an edit by someone outside the viewer's organization shows no identity.
describe("description history row", () => {
  const base = { id: "h1", taskId: "t1", createdAt: "2026-10-18T00:00:00Z", previousText: "a", nextText: "b", attachments: [] };
  it("names an editor from the viewer's own organization", () => {
    render(createElement(DescriptionHistoryRow, { entry: { ...base, editedByUserId: "u1", editorDisplayName: "Bea Member", editorAvatarUrl: null }, isLast: true }));
    expect(screen.getByText("Bea Member")).toBeTruthy();
  });
  it("shows another organization's edit without a name", () => {
    render(createElement(DescriptionHistoryRow, { entry: { ...base, editedByUserId: null, editorDisplayName: null, editorAvatarUrl: null, editorIsExternal: true }, isLast: true } as never));
    expect(screen.getByText("Another organization")).toBeTruthy();
    expect(screen.queryByText("Someone")).toBeNull();
  });
});
