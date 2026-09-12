import { getEnabledApps } from "@/config/app-drawer-config";
import { isOrganizationSettingsPath } from "@/config/settings-navigation";
import { APP_ROUTES } from "@/lib/app-routes";

/** The app's home screen — the last resort for a Back control. */
export const BACK_HOME = "/dashboard";

/**
 * Where a Back control should land when there is no in-app history to pop —
 * someone opened the page from a bookmark, an email link or a fresh tab.
 *
 * Inside an app it goes up to that app's root, so Back out of
 * `/files/customers/abc` lands on `/files` rather than jumping to the home
 * screen. From an app's own root there is nowhere left to go but home.
 *
 * Organization Settings pages fall back to the org hub (not personal Settings).
 *
 * Returns null on the home screen itself, where a Back control makes no sense.
 */
export function resolveBackFallback(pathname: string): string | null {
  if (pathname === BACK_HOME || pathname.startsWith(`${BACK_HOME}/`)) {
    return null;
  }

  // Longest match wins, so /settings/doc-in-out resolves to Documents rather
  // than to the Settings app whose path is a prefix of it.
  const app = getEnabledApps()
    .filter((item) => item.href !== BACK_HOME)
    .filter(
      (item) =>
        pathname === item.href || pathname.startsWith(`${item.href}/`)
    )
    .sort((a, b) => b.href.length - a.href.length)[0];

  if (app && pathname !== app.href) {
    // Personal Settings is only a prefix of org-admin URLs; send those to the
    // organization hub instead of the personal overview.
    if (
      app.href === APP_ROUTES.SETTINGS &&
      isOrganizationSettingsPath(pathname)
    ) {
      return APP_ROUTES.ORG_SETTINGS_HUB;
    }
    return app.href;
  }
  return BACK_HOME;
}
