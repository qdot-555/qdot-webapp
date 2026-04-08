import { z } from "zod";

export const TASK_ADD_MODE_VALUES = ["inline_and_dialog", "dialog_only", "none"] as const;
export type TaskAddMode = (typeof TASK_ADD_MODE_VALUES)[number];

export const DEFAULT_TASK_ADD_MODE: TaskAddMode = "inline_and_dialog";

export const taskAddModeSchema = z.enum(TASK_ADD_MODE_VALUES);

export function normalizeTaskAddMode(value: string | null | undefined): TaskAddMode {
  if (value && (TASK_ADD_MODE_VALUES as readonly string[]).includes(value)) {
    return value as TaskAddMode;
  }
  return DEFAULT_TASK_ADD_MODE;
}

/** Short labels for compact UI (e.g. summaries). */
export const TASK_ADD_MODE_LABELS: Record<TaskAddMode, string> = {
  inline_and_dialog: "Quick add and full form",
  dialog_only: "Full form only",
  none: "Off",
};

/** Title + description for board settings (radio options). */
export const TASK_ADD_MODE_UI: Record<TaskAddMode, { title: string; description: string }> = {
  inline_and_dialog: {
    title: "Quick add and full form",
    description:
      "Type a title at the bottom of enabled columns to create instantly, or use the full form for all fields.",
  },
  dialog_only: {
    title: "Full form only",
    description: "Use Add task in the header (and the ⋯ button in enabled columns) to create tasks with all fields.",
  },
  none: {
    title: "Off",
    description: "Task creation is disabled on this board. Existing tasks can still be moved.",
  },
};
