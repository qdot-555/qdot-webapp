/**
 * Navigation configuration for personal and organization settings shells.
 * Used by SettingsSidebar, settings hubs, and page metadata.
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
  Bell,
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

export type SettingsShell = "personal" | "organization";

// ============================================================================
// Navigation Items
// ============================================================================

export const overviewItem: NavItem = {
  title: "Overview",
  href: APP_ROUTES.SETTINGS,
  icon: LayoutGrid,
  description: "Browse your personal settings and appearance",
  keywords: ["home", "hub", "all settings", "account"],
};

export const orgOverviewItem: NavItem = {
  title: "Organization Hub",
  href: APP_ROUTES.ORG_SETTINGS_HUB,
  icon: Building2,
  description: "Setup checklist and organization health at a glance",
  keywords: ["home", "hub", "setup", "wizard", "onboarding"],
};

/** Personal account settings (no Credentials — that vault is org-scoped). */
export const accountItems: NavItem[] = [
  {
    title: "Personal Profile",
    href: APP_ROUTES.SETTINGS_PROFILE,
    icon: User,
    description: "Photo, contact, identity verification, and bank info",
    keywords: ["avatar", "banner", "pan", "identity", "bank", "appearance", "theme", "dark"],
  },
  {
    title: "Notifications",
    href: APP_ROUTES.SETTINGS_NOTIFICATIONS,
    icon: Bell,
    description: "Browser push alerts for Messages, tasks, and mentions",
    keywords: ["push", "alerts", "browser", "messages", "permission"],
  },
  {
    title: "Employee Profile",
    href: APP_ROUTES.SETTINGS_EMPLOYEE_PROFILE,
    icon: UserCircle,
    description: "Employment details, role metadata, and HR information",
    keywords: ["hr", "employment", "staff"],
  },
];

/**
 * Organization admin settings (sidebar section).
 * Hub is rendered separately as the org shell overview link.
 */
export const organizationItems: NavItem[] = [
  {
    title: "Company Profile",
    href: APP_ROUTES.ORG_COMPANY_PROFILE,
    icon: Building2,
    description: "Legal name, GST/PAN, statutory tax details, and company features",
    keywords: ["company", "business", "gst", "tds", "tcs", "msme", "cin", "features"],
  },
  {
    title: "Organization Structure",
    href: APP_ROUTES.ORG_STRUCTURE,
    icon: GitBranch,
    description: "Departments, offices, teams, and hierarchy",
    keywords: ["branches", "departments", "hierarchy"],
  },
  {
    title: "Team Management",
    href: APP_ROUTES.ORG_TEAM,
    icon: Users,
    description: "Members, invitations, roles, and org preferences",
    keywords: ["members", "invite", "roles"],
  },
  {
    title: "Customer Management",
    href: APP_ROUTES.ORG_CUSTOMERS,
    icon: UserPlus,
    description: "Customer profiles for portal access and collaboration",
    keywords: ["clients", "portal", "customers"],
  },
  {
    title: "Integrations",
    href: APP_ROUTES.ORG_INTEGRATIONS,
    icon: Plug,
    description: "Connect your own cloud storage and other services",
    keywords: ["storage", "google drive", "byo", "connect", "oauth"],
  },
  {
    title: "Credentials",
    href: APP_ROUTES.ORG_CREDENTIALS,
    icon: Lock,
    description: "Securely store external application login credentials",
    keywords: ["password", "secrets", "login"],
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
// Shell-specific Navigation Configuration
// ============================================================================

export const personalSettingsNavSections: NavSection[] = [
  {
    key: "account",
    title: "Account",
    description: "Your personal settings",
    items: accountItems,
  },
];

export const organizationSettingsNavSections: NavSection[] = [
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

/** @deprecated Prefer personalSettingsNavSections or organizationSettingsNavSections */
export const settingsNavSections: NavSection[] = [
  ...personalSettingsNavSections,
  ...organizationSettingsNavSections,
];

export const personalSettingsNavItems: NavItem[] = [overviewItem, ...accountItems];

export const organizationSettingsNavItems: NavItem[] = [
  orgOverviewItem,
  ...organizationItems,
  ...operationsItems,
  ...insightsItems,
];

/** All navigable settings items across both shells (flat list for cross-shell search/meta) */
export const allSettingsNavItems: NavItem[] = [
  ...personalSettingsNavItems,
  ...organizationSettingsNavItems,
];
function defaultExpandedForSections(sections: NavSection[]): Record<string, boolean> {
  return sections
    .filter((section) => section.collapsible)
    .reduce(
      (acc, section) => ({
        ...acc,
        [section.key]: section.defaultExpanded ?? false,
      }),
      {} as Record<string, boolean>
    );
}

export const personalDefaultExpandedSections =
  defaultExpandedForSections(personalSettingsNavSections);

export const organizationDefaultExpandedSections = defaultExpandedForSections(
  organizationSettingsNavSections
);

/** @deprecated Prefer shell-specific defaultExpanded maps */
export const defaultExpandedSections: Record<string, boolean> = {
  ...personalDefaultExpandedSections,
  ...organizationDefaultExpandedSections,
};

/**
 * Check if a route is active based on the current pathname
 */
export function isRouteActive(href: string, pathname: string): boolean {
  if (href === APP_ROUTES.SETTINGS) {
    return pathname === APP_ROUTES.SETTINGS;
  }
  if (href === APP_ROUTES.ORG_COMPANY_PROFILE) {
    // Company profile must not match /settings/organization/hub or /setup
    return pathname === APP_ROUTES.ORG_COMPANY_PROFILE;
  }
  if (href === APP_ROUTES.REPORTS) {
    return pathname === APP_ROUTES.REPORTS || pathname.startsWith(`${APP_ROUTES.REPORTS}/`);
  }
  if (href === APP_ROUTES.WORKLOAD) {
    return pathname === APP_ROUTES.WORKLOAD || pathname.startsWith(`${APP_ROUTES.WORKLOAD}/`);
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function findActiveNavItemIn(items: NavItem[], pathname: string): NavItem | undefined {
  const sorted = [...items].sort((a, b) => b.href.length - a.href.length);
  return sorted.find((item) => isRouteActive(item.href, pathname));
}

/** Find the nav item that best matches the current pathname (either shell) */
export function findActiveNavItem(pathname: string): NavItem | undefined {
  return findActiveNavItemIn(allSettingsNavItems, pathname);
}

export function findPersonalSettingsNavItem(pathname: string): NavItem | undefined {
  return findActiveNavItemIn(personalSettingsNavItems, pathname);
}

export function findOrgSettingsNavItem(pathname: string): NavItem | undefined {
  return findActiveNavItemIn(organizationSettingsNavItems, pathname);
}

function findNavSectionIn(sections: NavSection[], href: string): NavSection | undefined {
  return sections.find((section) => section.items.some((item) => item.href === href));
}

/** Find the section containing a nav item href across both shells */
export function findNavSectionForHref(href: string): NavSection | undefined {
  return (
    findNavSectionIn(personalSettingsNavSections, href) ??
    findNavSectionIn(organizationSettingsNavSections, href)
  );
}

export function findPersonalNavSectionForHref(href: string): NavSection | undefined {
  return findNavSectionIn(personalSettingsNavSections, href);
}

export function findOrgNavSectionForHref(href: string): NavSection | undefined {
  return findNavSectionIn(organizationSettingsNavSections, href);
}

function filterItems(items: NavItem[], query: string): NavItem[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return items;

  return items.filter((item) => {
    const haystack = [item.title, item.description ?? "", ...(item.keywords ?? [])]
      .join(" ")
      .toLowerCase();
    return haystack.includes(normalized);
  });
}

/** Filter nav items by a search query (both shells) */
export function filterNavItems(query: string): NavItem[] {
  return filterItems(allSettingsNavItems, query);
}

export function filterPersonalNavItems(query: string): NavItem[] {
  return filterItems(personalSettingsNavItems, query);
}

export function filterOrgNavItems(query: string): NavItem[] {
  return filterItems(organizationSettingsNavItems, query);
}

/** Whether a pathname belongs to the organization settings shell */
export function isOrganizationSettingsPath(pathname: string): boolean {
  if (
    pathname === APP_ROUTES.SETTINGS ||
    pathname === APP_ROUTES.SETTINGS_PROFILE ||
    pathname.startsWith(`${APP_ROUTES.SETTINGS_PROFILE}/`) ||
    pathname === APP_ROUTES.SETTINGS_EMPLOYEE_PROFILE ||
    pathname.startsWith(`${APP_ROUTES.SETTINGS_EMPLOYEE_PROFILE}/`)
  ) {
    return false;
  }
  if (!pathname.startsWith("/settings")) {
    return false;
  }
  return true;
}