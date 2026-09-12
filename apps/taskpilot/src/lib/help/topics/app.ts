/** Getting around, and the handful of controls people hunt for. */

import type { HelpTopic } from "@/lib/help/types";

export const appTopics: HelpTopic[] = [
  {
    id: "navigation",
    question: "How do I get around the app?",
    answer:
      "The apps menu in the header opens a grid of every app, and you can pin the ones you use to the shortcut bar beside it. This dashboard lists the same set as tiles.",
    href: "/dashboard",
    linkLabel: "Back to the dashboard",
    keywords: [
      "navigate",
      "navigation",
      "menu",
      "apps",
      "shortcut",
      "pin",
      "where",
      "open",
      "drawer",
    ],
  },
  {
    id: "tour",
    question: "Is there a walkthrough of a page?",
    answer:
      "Yes — open the account menu on your avatar and choose “Tour this page”. It steps through whatever page you are on, and greys out on the few pages that have no tour written yet.",
    keywords: [
      "tour",
      "walkthrough",
      "guide",
      "guided",
      "help",
      "tutorial",
      "onboarding",
      "demo",
      "show me",
    ],
  },
  {
    id: "notifications",
    question: "Where do I see what changed?",
    answer:
      "The bell in the header carries your notifications — assignments, mentions and the updates worth interrupting you for.",
    keywords: [
      "notification",
      "notifications",
      "bell",
      "alert",
      "mention",
      "update",
      "changed",
    ],
  },
  {
    id: "dark-mode",
    question: "Is there a dark mode?",
    answer:
      "Yes. The Toggle dark mode button in the header switches between light and dark, and your choice is remembered.",
    keywords: ["dark", "light", "mode", "theme", "night", "colour", "color", "toggle"],
  },
  {
    id: "logout",
    question: "How do I log out?",
    answer:
      "Open the account menu on your avatar and choose Log out. Your profile and settings are one click above it in the same menu.",
    keywords: ["log out", "logout", "sign out", "signout", "leave", "exit"],
  },
];
