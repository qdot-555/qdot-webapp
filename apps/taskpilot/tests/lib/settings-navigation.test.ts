import { describe, expect, it } from "vitest";
import {
  isOrganizationSettingsPath,
  findOrgSettingsNavItem,
  findPersonalSettingsNavItem,
  isRouteActive,
} from "@/config/settings-navigation";
import { APP_ROUTES } from "@/lib/app-routes";

describe("settings navigation shells", () => {
  it("classifies personal vs organization paths", () => {
    expect(isOrganizationSettingsPath(APP_ROUTES.SETTINGS)).toBe(false);
    expect(isOrganizationSettingsPath(APP_ROUTES.SETTINGS_PROFILE)).toBe(false);
    expect(isOrganizationSettingsPath(APP_ROUTES.SETTINGS_EMPLOYEE_PROFILE)).toBe(
      false
    );
    expect(isOrganizationSettingsPath(APP_ROUTES.ORG_SETTINGS_HUB)).toBe(true);
    expect(isOrganizationSettingsPath(APP_ROUTES.ORG_TEAM)).toBe(true);
    expect(isOrganizationSettingsPath(APP_ROUTES.ORG_CUSTOMERS)).toBe(true);
    expect(isOrganizationSettingsPath(APP_ROUTES.ORG_CREDENTIALS)).toBe(true);
  });

  it("resolves active items within each shell", () => {
    expect(findPersonalSettingsNavItem(APP_ROUTES.SETTINGS_PROFILE)?.title).toBe(
      "Personal Profile"
    );
    expect(findOrgSettingsNavItem(APP_ROUTES.ORG_TEAM)?.title).toBe(
      "Team Management"
    );
    expect(findOrgSettingsNavItem(APP_ROUTES.ORG_CREDENTIALS)?.title).toBe(
      "Credentials"
    );
    expect(findPersonalSettingsNavItem(APP_ROUTES.ORG_TEAM)).toBeUndefined();
  });

  it("does not treat organization hub as company profile", () => {
    expect(
      isRouteActive(APP_ROUTES.ORG_COMPANY_PROFILE, APP_ROUTES.ORG_SETTINGS_HUB)
    ).toBe(false);
    expect(
      isRouteActive(APP_ROUTES.ORG_COMPANY_PROFILE, APP_ROUTES.ORG_COMPANY_PROFILE)
    ).toBe(true);
  });
});
