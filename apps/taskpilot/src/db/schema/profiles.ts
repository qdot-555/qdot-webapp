import { pgTable, uuid, text, timestamp, jsonb, index, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { signupSourceEnum } from "./enums";

export const profiles = pgTable(
  "profiles",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: uuid("user_id").notNull().unique(),
    email: text("email").notNull().unique(),
    displayName: text("display_name"),
    jobTitle: text("job_title"),
    department: text("department"),
    phoneNumber: text("phone_number"),
    pinCode: text("pin_code"),
    city: text("city"),
    state: text("state"),
    country: text("country"),
    address: text("address"),
    pan: text("pan"),
    consentGiven: text("consent_given").default("false"),
    bio: text("bio"),
    avatarUrl: text("avatar_url"),
    bankAccountNumber: text("bank_account_number"),
    ifscCode: text("ifsc_code"),
    accountType: text("account_type"),
    accountHolderType: text("account_holder_type"),
    signupSource: signupSourceEnum("signup_source").default("direct"),
    activeWorkspaceId: uuid("active_workspace_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("profiles_email_idx").on(t.email),
    uniqueIndex("idx_profiles_user_id").on(t.userId),
    index("idx_profiles_active_workspace").on(t.activeWorkspaceId),
  ]
);

export const companyProfiles = pgTable(
  "company_profiles",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").unique(),
    workspaceId: uuid("workspace_id"),
    companyName: text("company_name").notNull(),
    logoUrl: text("logo_url"),
    tagline: text("tagline"),
    tradeName: text("trade_name"),
    gstNumber: text("gst_number"),
    panNumber: text("pan_number"),
    address: text("address"),
    companyEmail: text("company_email"),
    companyPhone: text("company_phone"),
    businessType: text("business_type"),
    website: text("website"),
    billingAddress: text("billing_address"),
    shippingAddress: text("shipping_address"),
    subsidiaryInfo: jsonb("subsidiary_info"),
    branchInfo: jsonb("branch_info"),
    isDefault: text("is_default").default("false"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("company_profiles_org_idx").on(t.orgId),
    index("idx_company_profiles_workspace").on(t.workspaceId),
    index("company_profiles_name_idx").on(t.companyName),
  ]
);
