/**
 * What the Ask panel suggests, by the page it was opened on.
 *
 * A person on Billing is thinking about invoices and money owed, not about
 * boards, so the panel offers what that page is for. Every suggestion is one the
 * box really answers — `tests/page-starters.test.ts` sends each through the same
 * readers the box uses — so none of them comes back "I don't have an answer".
 *
 * A suggestion marked `draft` is an example to edit rather than a question:
 * "create invoice for Ravi Traders …" names a customer the person may not have,
 * so it goes into the box for them to change, not off to be planned.
 */

export interface PageStarter {
  label: string;
  text: string;
  draft?: boolean;
  /** Drawn by the panel; named here so the list stays data. */
  icon: StarterIcon;
}

export type StarterIcon = "help" | "money" | "chart" | "invoice" | "product" | "board" | "column" | "team" | "mail" | "shop" | "workload";

const GENERAL: PageStarter[] = [
  { label: "What can you do?", text: "What can you do?", icon: "help" },
  { label: "Create a board", text: "How do I create a board?", icon: "board" },
  { label: "Invite someone", text: "How do I invite someone to my team?", icon: "team" },
];

const BY_SECTION: { prefix: string; starters: PageStarter[] }[] = [
  {
    prefix: "/billing",
    starters: [
      { label: "Who owes me money?", text: "Who owes me money?", icon: "money" },
      { label: "This month's sales", text: "How much did we sell this month?", icon: "chart" },
      {
        label: "Create an invoice",
        text: "create invoice for Ravi Traders phone 9876543210, 10 cement at 450, 18% GST",
        draft: true,
        icon: "invoice",
      },
    ],
  },
  {
    prefix: "/catalogue",
    starters: [
      {
        label: "Add a product",
        text: "add a product called Cement Bag at ₹450, hsn 2523, 18% gst",
        draft: true,
        icon: "product",
      },
      { label: "How the catalogue works", text: "How do I add a product to the catalogue?", icon: "help" },
    ],
  },
  {
    prefix: "/board",
    starters: [
      { label: "Make a board", text: "make a board called Site Work", draft: true, icon: "board" },
      { label: "Add a column", text: "How do I add a column to a board?", icon: "column" },
      { label: "Who is busy", text: "How do I see who is busy?", icon: "workload" },
    ],
  },
  {
    prefix: "/reports",
    starters: [
      { label: "Who is busy", text: "How do I see who is busy?", icon: "workload" },
      { label: "This month's sales", text: "How much did we sell this month?", icon: "chart" },
    ],
  },
  {
    prefix: "/settings",
    starters: [
      { label: "Invite someone", text: "How do I invite someone to my team?", icon: "team" },
      { label: "Invite by email", text: "invite ravi@example.com as member", draft: true, icon: "mail" },
    ],
  },
  {
    prefix: "/marketplace",
    starters: [
      { label: "Missing from shop", text: "Why is my item missing from the shop?", icon: "shop" },
      { label: "Add a product", text: "add a product called Cement Bag at ₹450, hsn 2523, 18% gst", draft: true, icon: "product" },
    ],
  },
];

/**
 * Every suggestion that can be sent as written — one of each, across all pages —
 * for the dashboard mascot to offer. Drafts are left out: they name a customer
 * or an email that is only an example, and belong in the box to be edited.
 */
export function askableStarters(): PageStarter[] {
  const seen = new Set<string>();
  return [...GENERAL, ...BY_SECTION.flatMap((s) => s.starters)].filter((s) => {
    if (s.draft || seen.has(s.text)) return false;
    seen.add(s.text);
    return true;
  });
}

/** The suggestions for a page, by its path. */
export function startersFor(pathname: string): PageStarter[] {
  const section = BY_SECTION.find(
    ({ prefix }) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  return section?.starters ?? GENERAL;
}

const PAGE_NAMES: { prefix: string; name: string }[] = [
  { prefix: "/billing", name: "Billing" },
  { prefix: "/catalogue", name: "Catalogue" },
  { prefix: "/board", name: "Boards" },
  { prefix: "/reports", name: "Reports" },
  { prefix: "/settings", name: "Settings" },
  { prefix: "/marketplace", name: "Marketplace" },
  { prefix: "/files", name: "Files" },
  { prefix: "/collaborations", name: "Collaborations" },
  { prefix: "/profile", name: "Profile" },
  { prefix: "/tasks", name: "Tasks" },
];

/** The section a page belongs to, for the panel's "Helping on Billing". Null when unnamed. */
export function pageName(pathname: string): string | null {
  return PAGE_NAMES.find(({ prefix }) => pathname === prefix || pathname.startsWith(`${prefix}/`))?.name ?? null;
}
