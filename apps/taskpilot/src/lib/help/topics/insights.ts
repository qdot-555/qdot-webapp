/**
 * Reports, workload and files.
 *
 * Two of these are gated — the organization reports on an admin role, Files on
 * a feature switch and a role — and the answers say so. Being told where a page
 * is and then not finding it is worse than being told it is not yours.
 */

import { APP_ROUTES } from "@/lib/app-routes";
import type { HelpTopic } from "@/lib/help/types";

export const insightTopics: HelpTopic[] = [
  {
    id: "reports",
    question: "What reports can I see?",
    answer:
      "The reports hub lists every report available to you, each answering a different question about the work. Which ones appear depends on your workspace and your role.",
    href: APP_ROUTES.REPORTS,
    linkLabel: "Open Reports",
    keywords: ["report", "reports", "analytics", "insight", "chart", "metrics"],
  },
  {
    id: "workload",
    question: "How do I see who is busy?",
    answer:
      "Team workload shows open tasks, overdue items and unassigned work, and you can open any assignee to see what they are carrying. Filter it by board, assignee or date range.",
    href: APP_ROUTES.WORKLOAD,
    linkLabel: "Open Team workload",
    keywords: [
      "workload",
      "busy",
      "capacity",
      "who",
      "assignee",
      "balance",
      "overloaded",
      "unassigned",
    ],
  },
  {
    id: "reports-org",
    question: "What organization-wide reports are there?",
    answer:
      "Tasks, worklogs, productivity, audit trail, customers and members — reported across the whole organization rather than one workspace. They need an organization admin or owner role, so they are hidden if you do not have one.",
    href: APP_ROUTES.REPORTS,
    linkLabel: "Open Reports",
    keywords: [
      "organization",
      "org",
      "audit",
      "worklog",
      "productivity",
      "members",
      "customers",
      "compliance",
      "trail",
    ],
  },
  {
    id: "files",
    question: "Where do files uploaded to tasks go?",
    answer:
      "Owners and admins can browse them in File Explorer, foldered by customer and by Indian financial year, and you can jump straight in from a task or a customer's profile. File Explorer is behind a feature switch, so it only appears where the deployment has it turned on.",
    href: APP_ROUTES.FILES,
    linkLabel: "Open File Explorer",
    keywords: [
      "file",
      "files",
      "file explorer",
      "explorer",
      "upload",
      "attachment",
      "document",
      "folder",
      "financial year",
      "download",
      "storage",
    ],
  },
];
