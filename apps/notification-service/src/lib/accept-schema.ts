import { z } from "zod";
import { isMetaWithinLimit, NOTIFY_BATCH_MAX } from "@/lib/accept-limits";

/**
 * Shared accept-route Zod schemas. Used by the live route and unit tests
 * so batch/meta limits cannot drift.
 */
export const IntentSchema = z.object({
  recipientUserId: z.string().uuid(),
  type: z.string().min(1).max(120),
  title: z.string().min(1).max(500),
  body: z.string().max(4000).nullable().optional(),
  meta: z
    .record(z.string(), z.unknown())
    .nullable()
    .optional()
    .refine(isMetaWithinLimit, { message: "meta exceeds size limit" }),
  entityType: z.string().max(120).nullable().optional(),
  entityId: z.string().uuid().nullable().optional(),
  recipientKind: z.enum(["member", "customer"]).optional(),
  dedupeKey: z.string().max(200).nullable().optional(),
  orgId: z.string().uuid().nullable().optional(),
  /** false = inbox only (no Web Push outbox job). Default true. */
  deliverPush: z.boolean().optional(),
});

export const NotifyBatchSchema = z.object({
  notifications: z.array(IntentSchema).min(1).max(NOTIFY_BATCH_MAX),
});

export type NotifyIntent = z.infer<typeof IntentSchema>;
export type NotifyBatch = z.infer<typeof NotifyBatchSchema>;
