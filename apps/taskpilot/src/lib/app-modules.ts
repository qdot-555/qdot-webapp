import type { LucideIcon } from "lucide-react";

/**
 * A module inside an app — one card on that app's hub screen.
 *
 * The app drawer lists apps, not modules, so an app with more than one screen
 * gets a hub that lists these. Shared because more than one app now has a hub.
 */
export interface AppModule {
  id: string;
  name: string;
  description: string;
  href: string;
  icon: LucideIcon;
}
