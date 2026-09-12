import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  index,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const licenses = pgTable(
  "licenses",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    name: text("name").notNull(),
    licenseNumber: text("license_number").notNull(),
    issuingAuthority: text("issuing_authority"),
    issueDate: timestamp("issue_date", { withTimezone: true }),
    expiryDate: timestamp("expiry_date", { withTimezone: true }).notNull(),
    renewalReminderDays: integer("renewal_reminder_days").notNull().default(30),
    status: text("status").notNull().default("active"),
    notes: text("notes"),
    documentUrl: text("document_url"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_licenses_org").on(t.orgId),
    index("idx_licenses_expiry").on(t.expiryDate),
    index("idx_licenses_status").on(t.status),
  ]
);
