import { pgTable, uuid, text, timestamp, index, uniqueIndex, boolean } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { balanceTypeEnum } from "./enums";

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    workspaceId: uuid("workspace_id"),
    customerName: text("customer_name").notNull(),
    phoneNumber: text("phone_number").notNull(),
    email: text("email").notNull(),
    companyName: text("company_name"),
    companyAddress: text("company_address"),
    companyPhone: text("company_phone"),
    gstin: text("gstin"),
    phoneDigits: text("phone_digits"),
    companyPhoneDigits: text("company_phone_digits"),
    gstinNormalized: text("gstin_normalized"),
    openingBalance: text("opening_balance"),
    balanceType: balanceTypeEnum("balance_type"),
    isActive: boolean("is_active").notNull().default(true),
    userId: uuid("user_id"),
    createdByUserId: uuid("created_by_user_id").notNull(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedByUserId: uuid("removed_by_user_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_customers_org").on(t.orgId),
    index("idx_customers_workspace").on(t.workspaceId),
    index("idx_customers_workspace_removed").on(t.workspaceId, t.removedAt),
    index("idx_customers_name").on(t.customerName),
    index("idx_customers_email").on(t.email),
    index("idx_customers_company").on(t.companyName),
    index("idx_customers_gstin").on(t.gstin),
    index("idx_customers_active").on(t.orgId, t.isActive),
    index("idx_customers_workspace_active").on(t.workspaceId, t.isActive),
    index("idx_customers_phone_digits").on(t.phoneDigits),
    index("idx_customers_gstin_normalized").on(t.gstinNormalized),
    index("idx_customers_user").on(t.userId),
  ]
);

export const customerPortalInvites = pgTable(
  "customer_portal_invites",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    customerId: uuid("customer_id").notNull(),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_customer_portal_invites_customer").on(t.customerId),
    uniqueIndex("idx_customer_portal_invites_token").on(t.token),
    index("idx_customer_portal_invites_expires").on(t.expiresAt),
  ]
);
