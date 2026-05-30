import {
  findActiveNavItem,
  findNavSectionForHref,
  overviewItem,
  type NavItem,
} from "@/config/settings-navigation";

export interface SettingsPageMeta {
  title: string;
  description?: string;
  section?: string;
  breadcrumbs: Array<{ label: string; href?: string }>;
}

const DEFAULT_META: SettingsPageMeta = {
  title: "Settings",
  description: "Manage your account, organization, and workspace preferences",
  breadcrumbs: [{ label: "Settings", href: "/settings" }],
};

/** Page-specific overrides when nav metadata is not enough */
const PAGE_OVERRIDES: Record<string, Partial<SettingsPageMeta>> = {
  "/settings/organization/setup": {
    title: "Organization Setup",
    description: "Complete your organization profile step by step",
  },
};

export function getSettingsPageMeta(pathname: string): SettingsPageMeta {
  if (pathname === "/settings") {
    return {
      title: overviewItem.title,
      description: overviewItem.description,
      breadcrumbs: [{ label: "Settings" }],
    };
  }

  const override = PAGE_OVERRIDES[pathname];
  const activeItem = findActiveNavItem(pathname);

  if (!activeItem) {
    return { ...DEFAULT_META, ...override };
  }

  const section = findNavSectionForHref(activeItem.href);

  const breadcrumbs = [
    { label: "Settings", href: "/settings" },
    ...(section ? [{ label: section.title }] : []),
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
