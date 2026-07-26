/**
 * Task assignee limits and related product configuration.
 * Import this constant wherever the cap is enforced (Zod, UI, API errors).
 */
export const TASK_ASSIGNEES = {
  /** Maximum number of people that can be assigned to one task. */
  maxPerTask: 5,
} as const;
