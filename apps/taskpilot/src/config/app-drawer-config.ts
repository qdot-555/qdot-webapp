/**
 * App Drawer Configuration
 * 
 * Centralized configuration for the Google-style app drawer component.
 * Add new applications/services here to have them appear in the app drawer.
 */

import {
  BookOpen,
  ClipboardList,
  LayoutDashboard,
  Settings,
  BarChart3,
  Store,
  Users,
  Building2,
  FileText,
  FileBarChart,
  FolderOpen,
  Receipt,
  type LucideIcon,
} from "lucide-react";
import { APP_ROUTES } from "@/lib/app-routes";
import { FILE_EXPLORER_ENABLED_PUBLIC } from "@/lib/files/feature";

// ============================================================================
// Types
// ============================================================================

/**
 * Represents an application/service item in the app drawer
 */
export interface AppDrawerItem {
  /** Unique identifier for the app */
  id: string;
  /** Display name shown below the icon */
  name: string;
  /** Optional description for tooltips */
  description?: string;
  /** Lucide icon component */
  icon: LucideIcon;
  /** Route path or external URL */
  href: string;
  /** Whether this opens in a new tab (for external links) */
  external?: boolean;
  /** Optional accent color for the icon background */
  color?: string;
  /** Whether the app is currently enabled/visible */
  enabled?: boolean;
}

/**
 * App drawer section for grouping related apps
 */
export interface AppDrawerSection {
  /** Section identifier */
  id: string;
  /** Section title (optional, for labeled sections) */
  title?: string;
  /** Apps in this section */
  items: AppDrawerItem[];
}

// ============================================================================
// Color Palette (Google-inspired muted colors)
// ============================================================================

export const appColors = {
  blue: "bg-blue-100 text-blue-600 dark:bg-blue-950 dark:text-blue-400",
  cyan: "bg-cyan-100 text-cyan-600 dark:bg-cyan-950 dark:text-cyan-400",
  green: "bg-green-100 text-green-600 dark:bg-green-950 dark:text-green-400",
  orange: "bg-orange-100 text-orange-600 dark:bg-orange-950 dark:text-orange-400",
  purple: "bg-purple-100 text-purple-600 dark:bg-purple-950 dark:text-purple-400",
  red: "bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-400",
  teal: "bg-teal-100 text-teal-600 dark:bg-teal-950 dark:text-teal-400",
  yellow: "bg-yellow-100 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-400",
  indigo: "bg-indigo-100 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400",
} as const;

// ============================================================================
// App Configuration
// ============================================================================

/**
 * Main applications available in the app drawer
 * Add new apps here to have them appear in the drawer
 */
export const appDrawerItems: AppDrawerItem[] = [
  {
    id: "task-bucket",
    name: "Task Bucket",
    description: "Manage your tasks and Kanban boards",
    icon: ClipboardList,
    href: "/board",
    color: appColors.blue,
    enabled: true,
  },
  {
    id: "dashboard",
    name: "Dashboard",
    description: "Overview and quick stats",
    icon: LayoutDashboard,
    href: "/dashboard",
    color: appColors.green,
    enabled: true,
  },
  {
    id: "workload",
    name: "Workload",
    description: "Team workload for assigned tasks",
    icon: BarChart3,
    href: APP_ROUTES.WORKLOAD,
    color: appColors.purple,
    enabled: true,
  },
  {
    id: "reports",
    name: "Reports",
    description: "Organization-wide reporting module",
    icon: FileBarChart,
    href: APP_ROUTES.REPORTS,
    color: appColors.red,
    enabled: true,
  },
  {
    id: "files",
    name: "File Explorer",
    description: "Customer files by financial year",
    icon: FolderOpen,
    href: APP_ROUTES.FILES,
    color: appColors.teal,
    enabled: FILE_EXPLORER_ENABLED_PUBLIC,
  },
  {
    id: "team",
    name: "Team",
    description: "Manage team members and invitations",
    icon: Users,
    href: APP_ROUTES.ORG_TEAM,
    color: appColors.teal,
    enabled: true,
  },
  {
    id: "organization",
    name: "Organization",
    description: "Organization settings hub",
    icon: Building2,
    href: APP_ROUTES.ORG_SETTINGS_HUB,
    color: appColors.orange,
    enabled: true,
  },
  {
    id: "documents",
    name: "Documents",
    description: "Document management",
    icon: FileText,
    href: "/settings/doc-in-out",
    color: appColors.yellow,
    enabled: true,
  },
  {
    id: "settings",
    name: "Settings",
    description: "Personal account settings",
    icon: Settings,
    href: APP_ROUTES.SETTINGS,
    color: appColors.indigo,
    enabled: true,
  },
  {
    // Straight to the shop. The Marketplace has nothing else in it now that the
    // catalogue is its own app, so a hub in between was a click for nothing.
    id: "marketplace",
    name: "Marketplace",
    description: "The shop your buyers browse",
    icon: Store,
    href: "/marketplace/shop",
    color: appColors.orange,
    enabled: true,
  },
  {
    // Products & Services is a module inside here, not an app of its own, so the
    // drawer lists the Catalogue and you pick the module from there.
    id: "catalogue",
    name: "Catalogue",
    description: "Everything you sell — items with HSN, tax and totals",
    icon: BookOpen,
    href: "/catalogue",
    color: appColors.cyan,
    enabled: true,
  },
  {
    id: "billing",
    name: "Billing",
    description: "GST invoices, quotations, delivery challans and payments",
    icon: Receipt,
    href: "/billing",
    color: appColors.green,
    enabled: true,
  },
  // Future apps can be added here:
  // {
  //   id: "calendar",
  //   name: "Calendar",
  //   description: "Schedule and events",
  //   icon: Calendar,
  //   href: "/calendar",
  //   color: appColors.red,
  //   enabled: false, // Set to true when ready
  // },
];

/**
 * Get only enabled app drawer items
 */
export function getEnabledApps(): AppDrawerItem[] {
  return appDrawerItems.filter((app) => app.enabled !== false);
}

/**
 * Get an app by its ID
 */
export function getAppById(id: string): AppDrawerItem | undefined {
  return appDrawerItems.find((app) => app.id === id);
}

/** Whether the current path matches an app drawer link (for shortcut active state). */
export function isAppDrawerHrefActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") {
    return pathname === "/dashboard";
  }
  if (href === "/board") {
    return pathname === "/board" || pathname.startsWith("/board/");
  }
  if (pathname === href) {
    return true;
  }
  return pathname.startsWith(`${href}/`);
}

