import { z } from "zod";

const ActionRowSchema = z.object({
  label: z.string(),
  value: z.string(),
});

const PlanBase = {
  title: z.string(),
  rows: z.array(ActionRowSchema),
  note: z.string(),
  confirmLabel: z.string(),
};

export const ActionPlanSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("create-board"),
    name: z.string(),
    ...PlanBase,
  }),
  z.object({
    kind: z.literal("create-task"),
    taskTitle: z.string(),
    boardId: z.string().uuid(),
    boardName: z.string(),
    columnId: z.string().uuid(),
    columnName: z.string(),
    ...PlanBase,
  }),
  z.object({
    kind: z.literal("create-column"),
    columnName: z.string(),
    boardId: z.string().uuid(),
    boardName: z.string(),
    ...PlanBase,
  }),
  z.object({
    kind: z.literal("invite-member"),
    email: z.string(),
    role: z.enum(["admin", "member", "viewer"]),
    orgId: z.string().uuid(),
    orgName: z.string(),
    ...PlanBase,
  }),
  z.object({
    kind: z.literal("create-item"),
    itemName: z.string(),
    itemType: z.enum(["product", "service"]),
    missingCode: z.boolean(),
    record: z.record(z.string(), z.unknown()).or(z.object({}).passthrough()),
    ...PlanBase,
  }),
  z.object({
    kind: z.literal("create-invoice"),
    docType: z.enum(["invoice", "quotation"]),
    customerId: z.string().uuid().nullable(),
    customerName: z.string(),
    newCustomer: z
      .object({ customerName: z.string(), phoneNumber: z.string(), email: z.string(), gstin: z.string() })
      .nullable(),
    body: z.object({}).passthrough(),
    ...PlanBase,
  }),
]);

export const ActionResultSchema = z.object({
  ok: z.boolean(),
  message: z.string(),
  href: z.string().optional(),
  linkLabel: z.string().optional(),
});

export const CapabilitiesSchema = z.object({
  lead: z.string(),
  can: z.array(z.string()),
  limits: z.array(z.string()),
});

export const DataAnswerSchema = z.object({
  title: z.string(),
  rows: z.array(ActionRowSchema),
  note: z.string(),
  href: z.string().optional(),
  linkLabel: z.string().optional(),
});

export const HelpTopicSchema = z.object({
  id: z.string(),
  question: z.string(),
  answer: z.string(),
  href: z.string().optional(),
  linkLabel: z.string().optional(),
  keywords: z.array(z.string()).optional(),
  status: z.literal("coming-soon").optional(),
});

/** Structured bits stored on an assistant message for re-render. */
export const AssistantPayloadSchema = z
  .object({
    topics: z.array(HelpTopicSchema).optional(),
    plan: ActionPlanSchema.optional(),
    result: ActionResultSchema.optional(),
    can: CapabilitiesSchema.optional(),
    data: DataAnswerSchema.optional(),
    fileNames: z.array(z.string()).optional(),
    unread: z.boolean().optional(),
  })
  .strict();

export type AssistantPayload = z.infer<typeof AssistantPayloadSchema>;

export function parseAssistantPayload(raw: unknown): AssistantPayload | null {
  const parsed = AssistantPayloadSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Max JSON stringified payload size (64KB). */
export const MAX_PAYLOAD_BYTES = 64 * 1024;

export const MAX_USER_BODY = 500;
export const MAX_ASSISTANT_BODY = 8000;
export const MAX_MESSAGES_PAGE = 50;
/**
 * Chats a person may keep in one workspace. Counted per workspace, because
 * History lists one workspace's chats: a person in several keeps this many in
 * each.
 */
export const MAX_CONVERSATIONS_PER_WORKSPACE = 200;
/**
 * As many as may be kept, so History is one request and every chat in it can
 * be found and deleted. A row is a title and two dates, so 200 is small.
 */
export const MAX_CONVERSATIONS_LIST = MAX_CONVERSATIONS_PER_WORKSPACE;
/** What a cancelled plan says, on screen and in the saved chat. */
export const CANCELLED_MESSAGE = "Left alone — nothing was created.";

/** A chat's title: its first question, on one line and cut to 80 characters. */
export function titleFromQuestion(question: string): string {
  const t = question.trim().replace(/\s+/g, " ");
  return t.length <= 80 ? t : `${t.slice(0, 77)}…`;
}
/** The `code` the create route answers with when that limit is reached. */
export const HISTORY_FULL = "history_full";
/** The `code` a chat route answers with when no workspace is open. */
export const NO_WORKSPACE = "no_workspace";
export const PLAN_TTL_MS = 60 * 60 * 1000;
export const RUNNING_RECLAIM_MS = 2 * 60 * 1000;

export function payloadWithinSize(payload: unknown): boolean {
  try {
    return JSON.stringify(payload ?? null).length <= MAX_PAYLOAD_BYTES;
  } catch {
    return false;
  }
}
