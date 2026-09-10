/**
 * Centralized navigation configuration for settings pages
 * Used by SettingsSidebar, settings hub, and page metadata
 */

import {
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
  User,
  LayoutGrid,
  Plug,
  type LucideIcon,
} from "lucide-react";
import { APP_ROUTES } from "@/lib/app-routes";

// ============================================================================
// Types
// ============================================================================

export interface NavItem {
  /** Display title for the navigation item */
  title: string;
  /** Route path */
  href: string;
  /** Lucide icon component */
  icon: LucideIcon;
  /** Short description for the settings hub cards */
  description?: string;
  /** Opens outside the settings shell (e.g. reports) */
  external?: boolean;
  /** Search keywords beyond title */
  keywords?: string[];
}

export interface NavSection {
  /** Section key (used for state management) */
  key: string;
  /** Display title for the section */
  title: string;
  /** Optional section description for the hub page */
  description?: string;
  /** Navigation items in this section */
  items: NavItem[];
  /** Whether this section is collapsible in the sidebar */
  collapsible?: boolean;
  /** Default expanded state (only for collapsible sections) */
  defaultExpanded?: boolean;
}

// ============================================================================
// Navigation Items
// ============================================================================

export const overviewItem: NavItem = {
  title: "Overview",
  href: "/settings",
  icon: LayoutGrid,
  description: "Browse all settings and quick links",
  keywords: ["home", "hub", "all settings"],
};

/** Personal account settings */
export const accountItems: NavItem[] = [
  {
    title: "Personal Profile",
    href: "/settings/profile",
    icon: User,
    description: "Photo, contact, identity verification, and bank info",
    keywords: ["avatar", "banner", "pan", "identity", "bank", "appearance", "theme", "dark"],
  },
  {
    title: "Credentials",
    href: "/settings/password",
    icon: Lock,
    description: "Securely store external application login credentials",
    keywords: ["password", "secrets", "login"],
  },
  {
    title: "Employee Profile",
    href: "/settings/employee-profile",
    icon: UserCircle,
    description: "Employment details, role metadata, and HR information",
    keywords: ["hr", "employment", "staff"],
  },
];

/** Organization & team settings */
export const organizationItems: NavItem[] = [
  {
    title: "Organization Hub",
    href: "/settings/organization/hub",
    icon: Building2,
    description: "Setup checklist and organization health at a glance",
    keywords: ["setup", "wizard", "onboarding"],
  },
  {
    title: "Company Profile",
    href: "/settings/organization",
    icon: Building2,
    description: "Legal name, registration, addresses, and branch details",
    keywords: ["company", "business", "gst"],
  },
  {
    title: "Organization Structure",
    href: "/settings/organization-structure",
    icon: GitBranch,
    description: "Departments, offices, teams, and hierarchy",
    keywords: ["branches", "departments", "hierarchy"],
  },
  {
    title: "Team Management",
    href: "/settings/team",
    icon: Users,
    description: "Members, invitations, roles, and org preferences",
    keywords: ["members", "invite", "roles"],
  },
  {
    title: "Customer Management",
    href: "/settings/customers",
    icon: UserPlus,
    description: "Customer profiles for portal access and collaboration",
    keywords: ["clients", "portal", "customers"],
  },
  {
    title: "Integrations",
    href: "/settings/integrations",
    icon: Plug,
    description: "Connect your own cloud storage and other services",
    keywords: ["storage", "google drive", "byo", "connect", "oauth"],
  },
];

/** Day-to-day operational modules (many under development) */
export const operationsItems: NavItem[] = [
  {
    title: "Client",
    href: "/settings/client",
    icon: Users,
    description: "Manage client records and linked projects",
    keywords: ["clients"],
  },
  {
    title: "Vendor",
    href: "/settings/vendor",
    icon: Store,
    description: "Vendor contacts, contracts, and procurement",
    keywords: ["suppliers"],
  },
  {
    title: "Task",
    href: "/settings/task",
    icon: ClipboardList,
    description: "Task templates, defaults, and workflow rules",
    keywords: ["workflow", "templates"],
  },
  {
    title: "Doc In-Out",
    href: "/settings/doc-in-out",
    icon: FileText,
    description: "Track incoming and outgoing documents",
    keywords: ["documents", "correspondence"],
  },
  {
    title: "DSC",
    href: "/settings/dsc",
    icon: FileKey,
    description: "Digital signature certificates and expiry tracking",
    keywords: ["digital signature", "certificate"],
  },
  {
    title: "Licenses",
    href: "/settings/licenses",
    icon: KeyRound,
    description: "Business licenses and renewal reminders",
    keywords: ["permits", "renewal"],
  },
  {
    title: "Billing",
    href: "/settings/billing",
    icon: Receipt,
    description: "Invoices, plans, and payment configuration",
    keywords: ["invoice", "payments", "subscription"],
  },
];

/**
 * Links across to main-app reporting views. These are in-app routes, so they
 * navigate in place — `external` is only for links that leave the app.
 */
export const insightsItems: NavItem[] = [
  {
    title: "Reports hub",
    href: APP_ROUTES.REPORTS,
    icon: FileBarChart,
    description: "Operational reports and analytics catalog",
    keywords: ["analytics", "reports"],
  },
  {
    title: "Team workload",
    href: APP_ROUTES.WORKLOAD,
    icon: BarChart3,
    description: "Capacity, assignments, and workload trends",
    keywords: ["capacity", "workload"],
  },
];

// ============================================================================
// Full Navigation Configuration
// ============================================================================

export const settingsNavSections: NavSection[] = [
  { key: "account", title: "Account", description: "Your personal settings", items: accountItems },
  {
    key: "organization",
    title: "Organization",
    description: "Workspace, team, and company configuration",
    items: organizationItems,
  },
  {
    key: "operations",
    title: "Operations",
    description: "Business modules and compliance tools",
    items: operationsItems,
    collapsible: true,
    defaultExpanded: false,
  },
  {
    key: "insights",
    title: "Insights",
    description: "Reporting and analytics in the main app",
    items: insightsItems,
  },
];

/** All navigable settings items (flat list for search and hub) */
export const allSettingsNavItems: NavItem[] = [
  overviewItem,
  ...accountItems,
  ...organizationItems,
  ...operationsItems,
  ...insightsItems,
];

export const defaultExpandedSections: Record<string, boolean> = settingsNavSections
  .filter((section) => section.collapsible)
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
  if (href === "/settings") {
    return pathname === "/settings";
  }
  if (href === APP_ROUTES.REPORTS) {
    return pathname === APP_ROUTES.REPORTS || pathname.startsWith(`${APP_ROUTES.REPORTS}/`);
  }
  if (href === APP_ROUTES.WORKLOAD) {
    return pathname === APP_ROUTES.WORKLOAD || pathname.startsWith(`${APP_ROUTES.WORKLOAD}/`);
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Find the nav item that best matches the current pathname */
export function findActiveNavItem(pathname: string): NavItem | undefined {
  const sorted = [...allSettingsNavItems].sort((a, b) => b.href.length - a.href.length);
  return sorted.find((item) => isRouteActive(item.href, pathname));
}

/** Find the section containing a nav item href */
export function findNavSectionForHref(href: string): NavSection | undefined {
  return settingsNavSections.find((section) => section.items.some((item) => item.href === href));
}

/** Filter nav items by a search query */
export function filterNavItems(query: string): NavItem[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return allSettingsNavItems;

  return allSettingsNavItems.filter((item) => {
    const haystack = [
      item.title,
      item.description ?? "",
      ...(item.keywords ?? []),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(normalized);
  });
}
