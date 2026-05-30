import type { MentionType } from "@/lib/mentions/token";

/** A single selectable suggestion in the mention popover. */
export type MentionSuggestion = {
  type: MentionType;
  id: string;
  /** Token label (member display name / customer name). */
  label: string;
  /** Secondary line: email for members, company/email for customers. */
  secondary: string | null;
  avatarUrl: string | null;
  /** Only meaningful for customers: whether they can receive in-app notices. */
  hasPortalAccess?: boolean;
};
