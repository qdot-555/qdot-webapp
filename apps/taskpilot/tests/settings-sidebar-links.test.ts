// @vitest-environment jsdom
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  usePathname: () => "/settings",
}));

import SettingsSidebar from "@/app/settings/SettingsSidebar";

describe("settings sidebar navigation", () => {
  it("keeps in-app navigation in the same tab (personal shell)", () => {
    const { container } = render(createElement(SettingsSidebar, { shell: "personal" }));

    const anchors = Array.from(container.querySelectorAll("a"));
    expect(anchors.length).toBeGreaterThan(0);

    const newTab = anchors.filter((a) => a.getAttribute("target") === "_blank");
    expect(newTab.map((a) => a.getAttribute("href"))).toEqual([]);
  });

  it("keeps in-app navigation in the same tab (organization shell)", () => {
    const { container } = render(
      createElement(SettingsSidebar, { shell: "organization" })
    );

    const anchors = Array.from(container.querySelectorAll("a"));
    expect(anchors.length).toBeGreaterThan(0);

    const newTab = anchors.filter((a) => a.getAttribute("target") === "_blank");
    expect(newTab.map((a) => a.getAttribute("href"))).toEqual([]);
  });

  it("shows personal account links without team/customers", () => {
    render(createElement(SettingsSidebar, { shell: "personal" }));

    expect(screen.getByRole("link", { name: /Personal Profile/i })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /^Team Management$/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /^Customer Management$/i })).toBeNull();
  });

  it("shows org admin links including team and customers", () => {
    render(
      createElement(SettingsSidebar, {
        shell: "organization",
        organizationName: "Acme Corp",
      })
    );

    expect(screen.getByRole("link", { name: /^Team Management$/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: /^Customer Management$/i })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Personal Profile/i })).toBeNull();
    expect(screen.getByText("Acme Corp")).toBeTruthy();
  });

  it("leaves going back to the header's Back control", () => {
    render(createElement(SettingsSidebar, { shell: "personal" }));

    expect(screen.queryByRole("link", { name: /Back to app/ })).toBeNull();
  });
});
