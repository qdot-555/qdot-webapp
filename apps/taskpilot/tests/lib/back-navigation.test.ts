import { describe, expect, it } from "vitest";
import { resolveBackFallback } from "@/lib/back-navigation";

describe("resolveBackFallback", () => {
  it("has nothing to go back to on the home screen", () => {
    expect(resolveBackFallback("/dashboard")).toBeNull();
    expect(resolveBackFallback("/dashboard/anything")).toBeNull();
  });

  it("goes home from an app's own root", () => {
    expect(resolveBackFallback("/catalogue")).toBe("/dashboard");
    expect(resolveBackFallback("/reports")).toBe("/dashboard");
    // The Marketplace app is the shop itself, so the shop is a root, not a page
    // inside one.
    expect(resolveBackFallback("/marketplace/shop")).toBe("/dashboard");
  });

  it("goes up to the app root from a page inside an app", () => {
    expect(resolveBackFallback("/reports/tasks")).toBe("/reports");
    // Back out of a module lands on its own app's hub, not home.
    expect(resolveBackFallback("/catalogue/products-and-services")).toBe("/catalogue");
    expect(resolveBackFallback("/marketplace/shop/abc")).toBe("/marketplace/shop");
  });

  it("prefers the most specific app when paths nest", () => {
    // Documents lives at /settings/doc-in-out, under the Settings app's path.
    expect(resolveBackFallback("/settings/doc-in-out/sub")).toBe(
      "/settings/doc-in-out"
    );
    expect(resolveBackFallback("/settings/doc-in-out")).toBe("/dashboard");
    // Team is its own drawer app pointing at Organization Settings → Team.
    expect(resolveBackFallback("/settings/team")).toBe("/dashboard");
    // Org-admin pages fall back to the organization hub, not personal Settings.
    expect(resolveBackFallback("/settings/password")).toBe(
      "/settings/organization/hub"
    );
    expect(resolveBackFallback("/settings/customers")).toBe(
      "/settings/organization/hub"
    );
    // Personal account pages still belong to Settings.
    expect(resolveBackFallback("/settings/profile")).toBe("/settings");
  });

  it("falls back home from a route that is not part of any app", () => {
    expect(resolveBackFallback("/some/unknown/route")).toBe("/dashboard");
  });
});
