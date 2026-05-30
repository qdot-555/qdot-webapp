import type { TourDefinition } from "@/lib/tour/types";

export const profileStandaloneTour: TourDefinition = {
  id: "profile.standalone",
  match: (pathname) => pathname === "/profile/standalone",
  steps: [
    {
      id: "profile-header",
      element: '[data-tour="profile-standalone-header"]',
      title: "Personal profile",
      description:
        "Update your avatar, contact details, and identity information in this standalone editor.",
      side: "bottom",
    },
    {
      id: "profile-form",
      element: '[data-tour="profile-standalone-form"]',
      title: "Profile form",
      description:
        "Changes save to your account and appear across TaskPilot — on boards, in team lists, and in reports.",
      side: "top",
    },
  ],
};
