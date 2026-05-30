import type { TourDefinition } from "@/lib/tour/types";

function settingsPageTour(
  id: string,
  pathname: string,
  contentTourId: string,
  title: string,
  description: string,
  includeSidebar = true
): TourDefinition {
  const steps = includeSidebar
    ? [
        {
          id: `${id}-sidebar`,
          element: '[data-tour="settings-sidebar"]',
          title: "Settings navigation",
          description:
            "Use the sidebar to move between settings pages. Search finds any page by name.",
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
  match: (pathname) => pathname === "/settings",
  steps: [
    {
      id: "settings-sidebar",
      element: '[data-tour="settings-sidebar"]',
      title: "Settings navigation",
      description:
        "Manage your profile, invite teammates, and configure organization settings. Everything you need to run TaskPilot lives here.",
      side: "right",
    },
    {
      id: "settings-hero",
      element: '[data-tour="settings-hero"]',
      title: "Settings hub",
      description:
        "Browse all settings from this overview. Recommended items help you finish organization setup.",
      side: "bottom",
    },
    {
      id: "settings-sections",
      element: '[data-tour="settings-sections"]',
      title: "All settings",
      description:
        "Settings are grouped by area — account, organization, modules, and reports. Click any card to open it.",
      side: "top",
    },
  ],
};

export const settingsProfileTour = settingsPageTour(
  "settings.profile",
  "/settings/profile",
  "settings-page-content",
  "Personal profile",
  "Update your avatar, contact details, identity verification, and bank information."
);

export const settingsPasswordTour = settingsPageTour(
  "settings.password",
  "/settings/password",
  "settings-page-content",
  "Credential manager",
  "Store usernames and passwords for external apps (portals, vendors, government sites) in one secure place. Organization owners and admins can add, edit, and export credentials for the team."
);

export const settingsEmployeeProfileTour = settingsPageTour(
  "settings.employee-profile",
  "/settings/employee-profile",
  "settings-page-content",
  "Employee profile",
  "Manage employment details, role metadata, and HR information."
);

export const settingsOrganizationHubTour = settingsPageTour(
  "settings.organization.hub",
  "/settings/organization/hub",
  "settings-page-content",
  "Organization hub",
  "Track setup progress and organization health at a glance."
);

export const settingsOrganizationTour = settingsPageTour(
  "settings.organization",
  "/settings/organization",
  "settings-page-content",
  "Company profile",
  "Configure legal name, registration, addresses, and branch details."
);

export const settingsOrganizationSetupTour = settingsPageTour(
  "settings.organization.setup",
  "/settings/organization/setup",
  "settings-page-content",
  "Organization setup",
  "Follow the setup wizard to configure structure, invites, and company details."
);

export const settingsOrganizationStructureTour = settingsPageTour(
  "settings.organization-structure",
  "/settings/organization-structure",
  "settings-page-content",
  "Organization structure",
  "Manage departments, offices, branches, and your team hierarchy."
);

export const settingsTeamTour = settingsPageTour(
  "settings.team",
  "/settings/team",
  "settings-page-content",
  "Team management",
  "Invite members, manage roles, and configure branch assignments for your organization."
);

export const settingsCustomersTour = settingsPageTour(
  "settings.customers",
  "/settings/customers",
  "settings-page-content",
  "Customer management",
  "Add customers, link contacts, and invite them to the customer portal."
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
    `${description} Full controls are coming in an upcoming release.`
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

export const allSettingsTours: TourDefinition[] = [
  settingsHubTour,
  settingsProfileTour,
  settingsPasswordTour,
  settingsEmployeeProfileTour,
  settingsOrganizationHubTour,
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
