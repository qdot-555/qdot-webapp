/**
 * Everything the home-page assistant knows about TaskPilot, in one list.
 *
 * Each entry describes something the app does today, written from the app's own
 * copy — the guided tours in `src/lib/tour/tours`, the navigation configs, and
 * the pages themselves. There is no model behind the assistant: a question is
 * matched against these entries by keyword, so it can only ever say what is
 * written here. That is the point. A helper that guessed would sooner or later
 * promise a feature nobody built, and the person asking has no way to tell the
 * difference until they go looking for it.
 *
 * Topics are grouped by area the same way the tours are, one file each.
 */

import { accountTopics } from "@/lib/help/topics/account";
import { appTopics } from "@/lib/help/topics/app";
import { billingTopics } from "@/lib/help/topics/billing";
import { boardTopics } from "@/lib/help/topics/board";
import { catalogueTopics } from "@/lib/help/topics/catalogue";
import { comingSoonTopics } from "@/lib/help/topics/coming-soon";
import { insightTopics } from "@/lib/help/topics/insights";
import type { HelpTopic } from "@/lib/help/types";

export const HELP_TOPICS: HelpTopic[] = [
  ...boardTopics,
  ...insightTopics,
  ...catalogueTopics,
  ...billingTopics,
  ...accountTopics,
  ...appTopics,
  ...comingSoonTopics,
];

/** One of the chips under the box: a short label, and what it actually asks. */
export interface StarterQuestion {
  /** Two or three words, so four chips fit on a phone. */
  label: string;
  /** The question the chip asks on the person's behalf. */
  question: string;
  /** Which icon to draw. Resolved to a component by the chip itself. */
  icon: "board" | "team" | "shop" | "workload";
}

/**
 * The questions offered as one-tap chips under the box.
 *
 * One from each corner of the app rather than four that flatter it, so the chips
 * double as an honest table of contents. The label is short and the question is
 * whole: a chip should read as a place to start, not as a paragraph.
 */
export const STARTER_QUESTIONS: StarterQuestion[] = [
  { label: "Create a board", question: "How do I create a board?", icon: "board" },
  {
    label: "Invite someone",
    question: "How do I invite someone to my team?",
    icon: "team",
  },
  {
    label: "Missing from shop",
    question: "Why is my item missing from the shop?",
    icon: "shop",
  },
  { label: "Who is busy", question: "How do I see who is busy?", icon: "workload" },
];
