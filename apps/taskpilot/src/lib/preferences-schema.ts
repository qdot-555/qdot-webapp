import { z } from "zod";

/** The body of PATCH /api/preferences. Kept out of the route file, which may only export handlers. */
export const PatchPreferencesSchema = z
  .object({
    credential_manager: z
      .object({
        nav_layout: z.enum(["sidebar", "dropdown"]).optional(),
        view_mode: z.enum(["by_customer", "by_type"]).optional(),
      })
      .optional(),
    /** App IDs pinned as shortcuts in the navbar */
    app_shortcuts: z.array(z.string()).optional(),
    product_tour: z
      .object({
        completed: z.record(z.string(), z.boolean()).optional(),
        dismissed: z.boolean().optional(),
        /** @deprecated Legacy linear tour flag — still accepted for migration. */
        dashboard_completed: z.boolean().optional(),
      })
      .optional(),
    board_handoff: z
      .object({
        skipBoardIds: z.array(z.string().uuid()),
      })
      .optional(),
    theme: z.enum(["system", "light", "dark"]).optional(),
    /** Per task: whether this user shows the Collaboration section (off unless turned on). */
    task_collaboration: z
      .object({
        enabled: z
          .record(z.string().uuid(), z.boolean())
          .refine((r) => Object.keys(r).length <= 50, "Too many tasks in one update"),
      })
      .optional(),
    notifications: z
      .object({
        browserPush: z
          .object({
            messages: z.boolean().optional(),
            tasks: z.boolean().optional(),
            mentions: z.boolean().optional(),
            invitations: z.boolean().optional(),
          })
          .optional(),
      })
      .optional(),
  })
  .strict();
