import { z } from "zod";
import { richTextToPlain } from "@/lib/richtext/serialize";
import { RICHTEXT_MAX_PLAIN } from "@/lib/richtext/feature";
import { TASK_ASSIGNEES } from "@/config/task-assignees";

export const recurrenceConfigSchema = z
  .object({
    interval: z.number().min(1).optional(),
    daysOfWeek: z.array(z.number().min(0).max(6)).optional(),
    dayOfMonth: z.union([z.number().min(1).max(31), z.literal("last")]).optional(),
    endDate: z.string().optional(),
  })
  .optional()
  .nullable();

export const TaskFormSchema = z.object({
  title: z.string().min(1, "Title is required"),
  description: z
    .string()
    .optional()
    .nullable()
    .refine(
      (v) => richTextToPlain(v).length <= RICHTEXT_MAX_PLAIN.description,
      `Description exceeds ${RICHTEXT_MAX_PLAIN.description} characters`
    ),
  columnId: z.string().uuid(),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  assigneeUserIds: z.array(z.string().uuid()).max(TASK_ASSIGNEES.maxPerTask).optional(),
  collaboratorUserIds: z.array(z.string().uuid()).max(1, "A task can have at most 1 collaborator").optional(),
  customerIds: z.array(z.string().uuid()).max(50).optional(),
  dueDate: z.string().optional().nullable(),
  originalEstimate: z.string().optional(),
  remainingEstimate: z.string().optional(),
  repeatEnabled: z.boolean().optional(),
  recurrenceType: z.enum(["daily", "weekly", "monthly", "custom", "minute"]).optional(),
  recurrenceConfig: recurrenceConfigSchema,
});

export type TaskFormValues = z.infer<typeof TaskFormSchema>;
