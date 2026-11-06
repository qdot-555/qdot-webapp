/**
 * The modules that are in the sidebar with nothing behind them yet.
 *
 * The guided tours for these pages all end "Full controls are coming in an
 * upcoming release" (see `wipModuleTour` in `src/lib/tour/tours/settings.ts`),
 * and the assistant says the same thing. Someone asking how to record a DSC
 * expiry deserves to hear that they cannot yet, rather than be sent to a page
 * that will disappoint them.
 *
 * When one of these ships, take it out of this list and write it a real entry
 * alongside the others — a test compares this list against the tours, so the two
 * cannot drift apart quietly.
 */

import type { HelpTopic } from "@/lib/help/types";

interface UnbuiltModule {
  /** The settings route segment. */
  slug: string;
  /** Named the way the sidebar names it. */
  title: string;
  /** What it will do, phrased to follow "you will …". */
  doing: string;
  keywords: string[];
}

const UNBUILT: UnbuiltModule[] = [
  {
    slug: "client",
    title: "Client",
    doing: "manage client records and the projects linked to them",
    keywords: ["client", "clients"],
  },
  {
    slug: "vendor",
    title: "Vendor",
    doing: "track vendor contacts, contracts and procurement",
    keywords: ["vendor", "vendors", "supplier", "suppliers", "procurement"],
  },
  {
    slug: "task",
    title: "Task settings",
    doing: "configure task templates, defaults and workflow rules",
    keywords: [
      "template",
      "templates",
      "default",
      "defaults",
      "workflow rule",
      "automation",
    ],
  },
  {
    slug: "doc-in-out",
    title: "Doc In-Out",
    doing: "log documents in and out",
    keywords: [
      "doc in",
      "document register",
      "inward",
      "outward",
      "correspondence",
      "dispatch",
    ],
  },
  {
    slug: "dsc",
    title: "DSC",
    doing: "keep digital signature certificates and their expiry reminders",
    keywords: ["dsc", "digital signature", "certificate", "token", "expiry"],
  },
  {
    slug: "licenses",
    title: "Licenses",
    doing: "track business licenses and their renewal dates",
    keywords: ["license", "licence", "licenses", "permit", "renewal"],
  },
  {
    // The subscription-plans page in Settings, not the Billing module (/billing),
    // which is built and has its own topics. Invoice words stay off this one so
    // they reach those.
    slug: "billing",
    title: "Plans (Settings → Billing)",
    doing: "see and change your TaskPilot subscription plan",
    keywords: ["plan", "plans", "subscription", "upgrade", "pricing", "payment settings"],
  },
];

export const comingSoonTopics: HelpTopic[] = UNBUILT.map(
  ({ slug, title, doing, keywords }) => ({
    id: `wip-${slug}`,
    question: `Can I use ${title} yet?`,
    answer: `Not yet. ${title} is where you will ${doing}, and the page is in the settings sidebar, but the controls are coming in an upcoming release.`,
    href: `/settings/${slug}`,
    linkLabel: `See the ${title} page`,
    keywords,
    status: "coming-soon",
  })
);
