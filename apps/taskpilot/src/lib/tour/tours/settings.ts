import type { TourDefinition } from "@/lib/tour/types";
import { APP_ROUTES } from "@/lib/app-routes";

function settingsPageTour(
  id: string,
  pathname: string,
  contentTourId: string,
  title: string,
  description: string,
  options?: { includeSidebar?: boolean; orgShell?: boolean }
): TourDefinition {
  const includeSidebar = options?.includeSidebar ?? true;
  const sidebarSelector = options?.orgShell
    ? '[data-tour="org-settings-sidebar"]'
    : '[data-tour="settings-sidebar"]';
  const sidebarTitle = options?.orgShell
    ? "Organization settings navigation"
    : "Settings navigation";
  const sidebarDescription = options?.orgShell
    ? "Use the sidebar to move between organization settings — team, customers, company profile, and more."
    : "Use the sidebar to move between your personal settings pages. Search finds any page by name.";

  const steps = includeSidebar
    ? [
        {
          id: `${id}-sidebar`,
          element: sidebarSelector,
          title: sidebarTitle,
          description: sidebarDescription,
          side: "right" as const,
        },
        {
          id: `${id}-content`,
          element: `[data-tour="${contentTourId}"]`,
          title,
          description,
          side: "top" as const,
        },
      ]
    : [
        {
          id: `${id}-content`,
          element: `[data-tour="${contentTourId}"]`,
          title,
          description,
          side: "top" as const,
        },
      ];

  return { id, match: (p) => p === pathname, steps };
}

export const settingsHubTour: TourDefinition = {
  id: "settings.hub",
  match: (pathname) => pathname === APP_ROUTES.SETTINGS,
  steps: [
    {
      id: "settings-sidebar",
      element: '[data-tour="settings-sidebar"]',
      title: "Personal settings",
      description:
        "Manage your profile and appearance here. Team, customers, and company configuration live under Organization Settings.",
      side: "right",
    },
    {
      id: "settings-hero",
      element: '[data-tour="settings-hero"]',
      title: "Settings hub",
      description:
        "Browse your personal account settings from this overview.",
      side: "bottom",
    },
    {
      id: "settings-sections",
      element: '[data-tour="settings-sections"]',
      title: "Account settings",
      description:
        "Open Personal Profile or Employee Profile from these cards.",
      side: "top",
    },
  ],
};

export const settingsOrgHubTour: TourDefinition = {
  id: "settings.organization.hub",
  match: (pathname) => pathname === APP_ROUTES.ORG_SETTINGS_HUB,
  steps: [
    {
      id: "org-settings-sidebar",
      element: '[data-tour="org-settings-sidebar"]',
      title: "Organization settings",
      description:
        "Configure the active organization — team, customers, structure, integrations, and more. Open this from the workspace switcher gear.",
      side: "right",
    },
    {
      id: "settings-page-content",
      element: '[data-tour="settings-page-content"]',
      title: "Organization hub",
      description:
        "Track setup progress and jump to team, customers, structure, or company profile.",
      side: "top",
    },
  ],
};

export const settingsProfileTour = settingsPageTour(
  "settings.profile",
  APP_ROUTES.SETTINGS_PROFILE,
  "settings-page-content",
  "Personal profile",
  "Update your avatar, contact details, identity verification, and bank information."
);

export const settingsPasswordTour = settingsPageTour(
  "settings.password",
  APP_ROUTES.ORG_CREDENTIALS,
  "settings-page-content",
  "Credential manager",
  "Store usernames and passwords for external apps (portals, vendors, government sites) in one secure place. Organization owners and admins can add, edit, and export credentials for the team.",
  { orgShell: true }
);

export const settingsEmployeeProfileTour = settingsPageTour(
  "settings.employee-profile",
  APP_ROUTES.SETTINGS_EMPLOYEE_PROFILE,
  "settings-page-content",
  "Employee profile",
  "Manage employment details, role metadata, and HR information."
);

export const settingsOrganizationTour = settingsPageTour(
  "settings.organization",
  APP_ROUTES.ORG_COMPANY_PROFILE,
  "settings-page-content",
  "Company profile",
  "Configure legal name, registration, addresses, and branch details.",
  { orgShell: true }
);

export const settingsOrganizationSetupTour = settingsPageTour(
  "settings.organization.setup",
  APP_ROUTES.ORG_SETUP,
  "settings-page-content",
  "Organization setup",
  "Follow the setup wizard to configure structure, invites, and company details.",
  { orgShell: true }
);

export const settingsOrganizationStructureTour = settingsPageTour(
  "settings.organization-structure",
  APP_ROUTES.ORG_STRUCTURE,
  "settings-page-content",
  "Organization structure",
  "Manage departments, offices, branches, and your team hierarchy.",
  { orgShell: true }
);

export const settingsTeamTour = settingsPageTour(
  "settings.team",
  APP_ROUTES.ORG_TEAM,
  "settings-page-content",
  "Team management",
  "Invite members, manage roles, and configure branch assignments for your organization.",
  { orgShell: true }
);

export const settingsCustomersTour = settingsPageTour(
  "settings.customers",
  APP_ROUTES.ORG_CUSTOMERS,
  "settings-page-content",
  "Customer management",
  "Add customers, link contacts, and invite them to the customer portal.",
  { orgShell: true }
);

function wipModuleTour(
  id: string,
  pathname: string,
  title: string,
  description: string
): TourDefinition {
  return settingsPageTour(
    id,
    pathname,
    "settings-wip-content",
    title,
    `${description} Full controls are coming in an upcoming release.`,
    { orgShell: true }
  );
}

export const settingsClientTour = wipModuleTour(
  "settings.client",
  "/settings/client",
  "Client module",
  "You will manage client records and linked projects here."
);
export const settingsVendorTour = wipModuleTour(
  "settings.vendor",
  "/settings/vendor",
  "Vendor module",
  "You will track vendor contacts, contracts, and procurement here."
);
export const settingsTaskTour = wipModuleTour(
  "settings.task",
  "/settings/task",
  "Task settings",
  "You will configure task templates, defaults, and workflow rules here."
);
export const settingsDocInOutTour = wipModuleTour(
  "settings.doc-in-out",
  "/settings/doc-in-out",
  "Document tracking",
  "You will log incoming and outgoing documents here."
);
export const settingsDscTour = wipModuleTour(
  "settings.dsc",
  "/settings/dsc",
  "Digital signature certificates",
  "You will manage DSC tokens and expiry reminders here."
);
export const settingsLicensesTour = wipModuleTour(
  "settings.licenses",
  "/settings/licenses",
  "Licenses",
  "You will track business licenses and renewal dates here."
);
export const settingsBillingTour = wipModuleTour(
  "settings.billing",
  "/settings/billing",
  "Billing",
  "You will configure invoices, plans, and payment settings here."
);

/** @deprecated Use settingsOrgHubTour — kept as alias for any external imports */
export const settingsOrganizationHubTour = settingsOrgHubTour;

export const allSettingsTours: TourDefinition[] = [
  settingsHubTour,
  settingsProfileTour,
  settingsPasswordTour,
  settingsEmployeeProfileTour,
  settingsOrgHubTour,
  settingsOrganizationTour,
  settingsOrganizationSetupTour,
  settingsOrganizationStructureTour,
  settingsTeamTour,
  settingsCustomersTour,
  settingsClientTour,
  settingsVendorTour,
  settingsTaskTour,
  settingsDocInOutTour,
  settingsDscTour,
  settingsLicensesTour,
  settingsBillingTour,
];
