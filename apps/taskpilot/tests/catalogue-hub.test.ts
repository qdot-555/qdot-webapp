// @vitest-environment jsdom
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { catalogueModules, PRODUCTS_AND_SERVICES_HREF } from "@/app/catalogue/modules";
import ModuleGrid from "@/app/catalogue/ModuleGrid";
import { getEnabledApps } from "@/config/app-drawer-config";

/**
 * The Catalogue is its own app in the drawer, and Products & Services is what is
 * inside it. The Marketplace next door keeps only the buyer's side.
 */
describe("catalogue", () => {
  it("is an app in the drawer, pointing at its own hub", () => {
    const app = getEnabledApps().find((item) => item.name === "Catalogue");

    expect(app?.href).toBe("/catalogue");
  });

  it("holds Products & Services and nothing else", () => {
    expect(catalogueModules.map((entry) => entry.id)).toEqual([
      "products-and-services",
    ]);
  });

  it("owns the route, which no longer sits under the Marketplace", () => {
    expect(catalogueModules[0].href).toBe(PRODUCTS_AND_SERVICES_HREF);
    expect(PRODUCTS_AND_SERVICES_HREF.startsWith("/catalogue/")).toBe(true);
  });

  it("links the module from the hub", () => {
    render(createElement(ModuleGrid, { modules: catalogueModules }));

    const link = screen.getByRole("link", { name: /Products & Services/ });
    expect(link.getAttribute("href")).toBe(PRODUCTS_AND_SERVICES_HREF);
    // The shop is the buyer's side and stays out of the Catalogue.
    expect(screen.queryByRole("link", { name: /Shop/ })).toBeNull();
  });

  it("shows the card locked, not linked, without catalogue access", () => {
    render(
      createElement(ModuleGrid, {
        modules: catalogueModules,
        lockedIds: ["products-and-services"],
        orgName: "Acme",
        email: "ravi@x.com",
      })
    );

    expect(screen.queryByRole("link", { name: /Products & Services/ })).toBeNull();
    expect(
      screen.getByRole("group", { name: "Products & Services — no access" })
    ).toBeTruthy();
  });
});
