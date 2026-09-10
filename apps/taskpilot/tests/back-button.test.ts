// @vitest-environment jsdom
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const back = vi.fn();
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ back, push }),
}));

import BackButton from "@/components/layout/BackButton";

describe("back button", () => {
  beforeEach(() => {
    back.mockClear();
    push.mockClear();
  });

  it("pops history when the user has somewhere to go back to", async () => {
    // jsdom starts with a single entry; add one so there is history to pop.
    window.history.pushState({}, "", "/reports/tasks");
    render(createElement(BackButton, { fallbackHref: "/reports" }));

    await userEvent.click(screen.getByRole("button", { name: "Go back" }));

    expect(back).toHaveBeenCalledOnce();
    expect(push).not.toHaveBeenCalled();
  });

  it("navigates up when the page was opened directly", async () => {
    // A fresh tab has one entry, so router.back() would leave the app.
    const historySpy = vi
      .spyOn(window.history, "length", "get")
      .mockReturnValue(1);
    render(createElement(BackButton, { fallbackHref: "/reports" }));

    await userEvent.click(screen.getByRole("button", { name: "Go back" }));

    expect(push).toHaveBeenCalledWith("/reports");
    expect(back).not.toHaveBeenCalled();
    historySpy.mockRestore();
  });

  it("is a button, so it can never open a new tab", () => {
    render(createElement(BackButton, { fallbackHref: "/reports" }));

    const button = screen.getByRole("button", { name: "Go back" });
    expect(button.tagName).toBe("BUTTON");
    expect(button.getAttribute("target")).toBeNull();
    expect(document.querySelector("a")).toBeNull();
  });
});
