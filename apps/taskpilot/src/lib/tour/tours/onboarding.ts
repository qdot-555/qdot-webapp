import type { TourDefinition } from "@/lib/tour/types";

export const onboardingTour: TourDefinition = {
  id: "onboarding",
  match: (pathname) => pathname === "/onboarding",
  steps: [
    {
      id: "onboarding-welcome",
      element: '[data-tour="onboarding-welcome"]',
      title: "Welcome to TaskPilot",
      description:
        "Your account is ready. This quick setup helps your team recognize you and gets you into your workspace faster.",
      side: "bottom",
    },
    {
      id: "onboarding-checklist",
      element: '[data-tour="onboarding-checklist"]',
      title: "Setup checklist",
      description:
        "Complete your profile, then head to your dashboard to create boards and invite teammates.",
      side: "top",
    },
    {
      id: "onboarding-actions",
      element: '[data-tour="onboarding-actions"]',
      title: "Continue or skip",
      description:
        "Fill in your profile now, or skip and complete it later from Settings → Personal Profile.",
      side: "top",
    },
  ],
};
