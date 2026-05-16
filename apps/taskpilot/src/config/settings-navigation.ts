/**
 * Centralized navigation configuration for settings pages
 * Used by SettingsSidebar and any other navigation components
 */

import {
  Home,
  LayoutGrid,
  Building2,
  Users,
  Store,
  ClipboardList,
  Receipt,
  KeyRound,
  FileKey,
  FileText,
  BarChart3,
  FileBarChart,
  UserCircle,
  Lock,
  GitBranch,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { APP_ROUTES } from "@/lib/app-routes";

// ============================================================================
// Types
// ============================================================================

export interface NavItem {
  /** Display title for the navigation item */
  title: string;
  /** Route path (undefined for parent items with children) */
  href?: string;
  /** Lucide icon component */
  icon: LucideIcon;
  /** Child navigation items for expandable sections */
  children?: NavItem[];
}

export interface NavSection {
  /** Section key (used for state management) */
  key: string;
  /** Display title for the section */
  title: string;
  /** Navigation items in this section */
  items: NavItem[];
  /** Whether this section is collapsible/expandable */
  expandable?: boolean;
  /** Default expanded state (only for expandable sections) */
  defaultExpanded?: boolean;
  /** Optional icon for expandable section headers */
  icon?: LucideIcon;
}

// ============================================================================
// Navigation Items Configuration
// ============================================================================

/** Main navigation items (Home, Boards) */
export const navigationItems: NavItem[] = [
  { title: "Home", href: "/dashboard", icon: Home },
  { title: "Boards", href: "/board", icon: LayoutGrid },
];

/** Management section items */
export const managementItems: NavItem[] = [
  { title: "Client", href: "/settings/client", icon: Users },
  { title: "Vendor", href: "/settings/vendor", icon: Store },
  { title: "Task", href: "/settings/task", icon: ClipboardList },
];

/** Documents section items */
export const documentsItems: NavItem[] = [
  { title: "Doc In-Out", href: "/settings/doc-in-out", icon: FileText },
  { title: "DSC", href: "/settings/dsc", icon: FileKey },
  { title: "Licenses", href: "/settings/licenses", icon: KeyRound },
];

/** Finance section items */
export const financeItems: NavItem[] = [
  { title: "Billing", href: "/settings/billing", icon: Receipt },
];

/** Reports section items (operational views live under main app; link out from Settings) */
export const reportsItems: NavItem[] = [
  { title: "Reports hub", href: APP_ROUTES.REPORTS, icon: FileBarChart },
  { title: "Team workload", href: APP_ROUTES.WORKLOAD, icon: BarChart3 },
];

/** User profiles section items */
export const userProfilesItems: NavItem[] = [
  { title: "Employee Profile", href: "/settings/employee-profile", icon: UserCircle },
];

/** Core settings section items */
export const settingsItems: NavItem[] = [
  { title: "Organization Settings", href: "/settings/organization/hub", icon: Building2 },
  { title: "Company Profile", href: "/settings/organization", icon: Building2 },
  { title: "Organization Structure", href: "/settings/organization-structure", icon: GitBranch },
  { title: "Team Management", href: "/settings/team", icon: Users },
  { title: "Customer Management", href: "/settings/customers", icon: UserPlus },
  { title: "Password", href: "/settings/password", icon: Lock },
];

// ============================================================================
// Full Navigation Configuration
// ============================================================================

/**
 * Complete navigation configuration with all sections
 * Use this for building the full sidebar
 */
export const settingsNavSections: NavSection[] = [
  { key: "navigation", title: "Navigation", items: navigationItems },
  { key: "management", title: "Management", items: managementItems },
  { key: "documents", title: "Documents", items: documentsItems },
  { key: "finance", title: "Finance", items: financeItems },
  { key: "reports", title: "Reports", items: reportsItems },
  {
    key: "userProfiles",
    title: "User Profiles",
    items: userProfilesItems,
    expandable: true,
    defaultExpanded: false,
    icon: Users,
  },
  {
    key: "settings",
    title: "Settings",
    items: settingsItems,
    expandable: true,
    defaultExpanded: true,
  },
];

/**
 * Default expanded state for all expandable sections
 */
export const defaultExpandedSections: Record<string, boolean> = settingsNavSections
  .filter((section) => section.expandable)
  .reduce(
    (acc, section) => ({
      ...acc,
      [section.key]: section.defaultExpanded ?? false,
    }),
    {} as Record<string, boolean>
  );

/**
 * Check if a route is active based on the current pathname
 */
export function isRouteActive(href: string, pathname: string): boolean {
  if (href === "/board") {
    return pathname.startsWith("/board");
  }
  if (href === "/dashboard") {
    return pathname === "/dashboard" || pathname.startsWith("/dashboard/");
  }
  return pathname === href;
}

