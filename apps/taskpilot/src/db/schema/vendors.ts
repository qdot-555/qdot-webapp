import {
  pgTable,
  uuid,
  text,
  timestamp,
  boolean,
  index,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const vendors = pgTable(
  "vendors",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    workspaceId: uuid("workspace_id"),
    name: text("name").notNull(),
    contactPerson: text("contact_person"),
    email: text("email"),
    phoneNumber: text("phone_number"),
    address: text("address"),
    gstin: text("gstin"),
    pan: text("pan"),
    paymentTerms: text("payment_terms"),
    servicesProvided: text("services_provided"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_vendors_org").on(t.orgId),
    index("idx_vendors_name").on(t.name),
    index("idx_vendors_gstin").on(t.gstin),
  ]
);
