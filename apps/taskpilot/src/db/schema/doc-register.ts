import {
  pgTable,
  uuid,
  text,
  timestamp,
  index,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const documentRegister = pgTable(
  "document_register",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    direction: text("direction").notNull().default("inward"), // 'inward' | 'outward'
    refNo: text("ref_no").notNull(),
    subject: text("subject").notNull(),
    sender: text("sender"),
    recipient: text("recipient"),
    entryDate: timestamp("entry_date", { withTimezone: true }).notNull().defaultNow(),
    dispatchDate: timestamp("dispatch_date", { withTimezone: true }),
    deliveryMode: text("delivery_mode").default("courier"), // 'courier' | 'speed_post' | 'hand' | 'email'
    trackingNumber: text("tracking_number"),
    remarks: text("remarks"),
    attachmentUrl: text("attachment_url"),
    createdByUserId: uuid("created_by_user_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_doc_register_org").on(t.orgId),
    index("idx_doc_register_direction").on(t.direction),
    index("idx_doc_register_entry_date").on(t.entryDate),
  ]
);
