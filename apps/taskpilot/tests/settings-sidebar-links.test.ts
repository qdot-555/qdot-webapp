// @vitest-environment jsdom
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  usePathname: () => "/settings",
}));

import SettingsSidebar from "@/app/settings/SettingsSidebar";

describe("settings sidebar navigation", () => {
  it("keeps in-app navigation in the same tab", () => {
    const { container } = render(createElement(SettingsSidebar));

    const anchors = Array.from(container.querySelectorAll("a"));
    expect(anchors.length).toBeGreaterThan(0);

    const newTab = anchors.filter((a) => a.getAttribute("target") === "_blank");
    // Every settings destination is an in-app route, so none should spawn a tab.
    expect(newTab.map((a) => a.getAttribute("href"))).toEqual([]);
  });

  it("leaves going back to the header's Back control", () => {
    render(createElement(SettingsSidebar));

    // The sidebar used to carry its own “Back to app” link, which meant two
    // back controls on one screen pointing at different places.
    expect(screen.queryByRole("link", { name: /Back to app/ })).toBeNull();
  });
});
