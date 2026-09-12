import {
  findActiveNavItem,
  findNavSectionForHref,
  overviewItem,
  orgOverviewItem,
  type NavItem,
  type SettingsShell,
  isOrganizationSettingsPath,
} from "@/config/settings-navigation";
import { APP_ROUTES } from "@/lib/app-routes";

export interface SettingsPageMeta {
  title: string;
  description?: string;
  section?: string;
  breadcrumbs: Array<{ label: string; href?: string }>;
}

const PERSONAL_DEFAULT: SettingsPageMeta = {
  title: "Settings",
  description: "Manage your personal account preferences",
  breadcrumbs: [{ label: "Settings", href: APP_ROUTES.SETTINGS }],
};

const ORG_DEFAULT: SettingsPageMeta = {
  title: "Organization Settings",
  description: "Manage team, customers, and company configuration",
  breadcrumbs: [
    { label: "Organization Settings", href: APP_ROUTES.ORG_SETTINGS_HUB },
  ],
};

/** Page-specific overrides when nav metadata is not enough */
const PAGE_OVERRIDES: Record<string, Partial<SettingsPageMeta>> = {
  [APP_ROUTES.ORG_SETUP]: {
    title: "Organization Setup",
    description: "Complete your organization profile step by step",
  },
};

function resolveShell(pathname: string, shell?: SettingsShell): SettingsShell {
  if (shell) return shell;
  return isOrganizationSettingsPath(pathname) ? "organization" : "personal";
}

export function getSettingsPageMeta(
  pathname: string,
  shell?: SettingsShell
): SettingsPageMeta {
  const resolvedShell = resolveShell(pathname, shell);
  const isOrg = resolvedShell === "organization";
  const rootLabel = isOrg ? "Organization Settings" : "Settings";
  const rootHref = isOrg ? APP_ROUTES.ORG_SETTINGS_HUB : APP_ROUTES.SETTINGS;

  if (pathname === APP_ROUTES.SETTINGS) {
    return {
      title: overviewItem.title,
      description: overviewItem.description,
      breadcrumbs: [{ label: "Settings" }],
    };
  }

  if (pathname === APP_ROUTES.ORG_SETTINGS_HUB) {
    return {
      title: orgOverviewItem.title,
      description: orgOverviewItem.description,
      breadcrumbs: [{ label: "Organization Settings" }],
    };
  }

  const override = PAGE_OVERRIDES[pathname];
  const activeItem = findActiveNavItem(pathname);
  const defaults = isOrg ? ORG_DEFAULT : PERSONAL_DEFAULT;

  if (!activeItem) {
    return { ...defaults, ...override };
  }

  const section = findNavSectionForHref(activeItem.href);

  const breadcrumbs = [
    { label: rootLabel, href: rootHref },
    ...(section && section.title !== activeItem.title
      ? [{ label: section.title }]
      : []),
    { label: activeItem.title },
  ];

  return {
    title: activeItem.title,
    description: activeItem.description,
    section: section?.title,
    breadcrumbs,
    ...override,
  };
}

export function getSettingsSearchPlaceholder(item?: NavItem): string {
  if (!item) return "Search settings…";
  return item.title;
}
