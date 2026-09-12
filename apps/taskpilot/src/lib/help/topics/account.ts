/**
 * The account, the organization, and the people in it.
 *
 * Titles and routes follow `src/config/settings-navigation.ts` — the same list
 * the settings sidebar is built from — so an answer names the page the way the
 * sidebar names it.
 */

import type { HelpTopic } from "@/lib/help/types";

export const accountTopics: HelpTopic[] = [
  {
    id: "profile",
    question: "How do I update my profile?",
    answer:
      "Personal Profile holds your photo, contact details, identity verification and bank information. What you save there follows you around the app — on boards, in team lists and in reports.",
    href: "/settings/profile",
    linkLabel: "Open Personal Profile",
    keywords: [
      "profile",
      "photo",
      "avatar",
      "name",
      "phone",
      "contact",
      "bank",
      "pan",
      "identity",
      "edit",
      "update",
    ],
  },
  {
    id: "profile-incomplete",
    question: "Why is the dashboard asking me to finish my profile?",
    answer:
      "Because your phone number or PIN code is still blank. Filling both in clears the banner and lets teammates reach you.",
    href: "/settings/profile",
    linkLabel: "Complete profile",
    keywords: [
      "banner",
      "finish",
      "complete",
      "incomplete",
      "pin",
      "pincode",
      "warning",
      "amber",
    ],
  },
  {
    id: "credentials",
    question: "What is the Credentials page for?",
    answer:
      "Storing the usernames and passwords you need for other systems — client portals, vendors, government sites — in one place instead of a spreadsheet. Organization owners and admins can add, edit and export them.",
    href: "/settings/password",
    linkLabel: "Open Credentials",
    keywords: [
      "credential",
      "credentials",
      "password",
      "passwords",
      "login",
      "secret",
      "vault",
      "portal",
      "export",
    ],
  },
  {
    id: "team",
    question: "How do I invite someone to my team?",
    answer:
      "Team Management sends the invitation and sets the person's role and branch. An invitation waiting for you shows up as a banner on this dashboard.",
    href: "/settings/team",
    linkLabel: "Open Team Management",
    keywords: [
      "invite",
      "invitation",
      "member",
      "members",
      "teammate",
      "colleague",
      "role",
      "permission",
      "add",
      "remove",
      "join",
    ],
  },
  {
    id: "customers",
    question: "How do I add a customer?",
    answer:
      "Customer Management keeps customer profiles, links their contacts, and invites them to the customer portal.",
    href: "/settings/customers",
    linkLabel: "Open Customer Management",
    keywords: ["customer", "customers", "client portal", "contact", "add"],
  },
  {
    id: "portal",
    question: "What does a customer see?",
    answer:
      "Customers you invite get a read-only portal: the boards and tasks shared with them, grouped by workspace. They can open a task and read its updates, but they cannot edit or move anything.",
    href: "/portal",
    linkLabel: "Open the portal",
    keywords: [
      "portal",
      "customer",
      "read-only",
      "share",
      "shared",
      "external",
      "see",
      "view",
      "guest",
    ],
  },
  {
    id: "employee-profile",
    question: "Where do employment details go?",
    answer:
      "Employee Profile carries employment details, role metadata and HR information for the people in your organization.",
    href: "/settings/employee-profile",
    linkLabel: "Open Employee Profile",
    keywords: ["employee", "employment", "hr", "staff", "designation", "joining"],
  },
  {
    id: "org-profile",
    question: "Where do I set up my company details?",
    answer:
      "Company Profile holds the legal name, registration, addresses and branch details of your organization.",
    href: "/settings/organization",
    linkLabel: "Open Company Profile",
    keywords: [
      "company",
      "organization",
      "org",
      "legal",
      "registration",
      "gst number",
      "address",
      "business",
      "branch",
    ],
  },
  {
    id: "org-structure",
    question: "How do I set up departments and branches?",
    answer:
      "Organization Structure is where departments, offices, branches and the reporting hierarchy are defined.",
    href: "/settings/organization-structure",
    linkLabel: "Open Organization Structure",
    keywords: [
      "structure",
      "department",
      "departments",
      "branch",
      "branches",
      "office",
      "hierarchy",
      "reporting",
    ],
  },
  {
    id: "org-hub",
    question: "How do I know my organization is set up properly?",
    answer:
      "The Organization Hub tracks setup progress and the organization's health in one place, and the setup wizard walks through anything still missing.",
    href: "/settings/organization/hub",
    linkLabel: "Open Organization Hub",
    keywords: [
      "hub",
      "setup",
      "wizard",
      "checklist",
      "progress",
      "health",
      "onboarding",
      "getting started",
    ],
  },
  {
    id: "integrations",
    question: "Can I connect my own cloud storage?",
    answer:
      "Integrations is where you connect your own cloud storage and other outside services to the workspace.",
    href: "/settings/integrations",
    linkLabel: "Open Integrations",
    keywords: [
      "integration",
      "integrations",
      "connect",
      "storage",
      "drive",
      "google",
      "cloud",
      "oauth",
      "external",
    ],
  },
];
