import {
  pgTable,
  uuid,
  text,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
  integer,
  date,
} from "drizzle-orm/pg-core";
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
    phoneDigits: text("phone_digits"),
    panNormalized: text("pan_normalized"),
    consentGiven: text("consent_given").default("false"),
    bio: text("bio"),
    avatarUrl: text("avatar_url"),
    bannerUrl: text("banner_url"),
    bankAccountNumber: text("bank_account_number"),
    ifscCode: text("ifsc_code"),
    accountType: text("account_type"),
    accountHolderType: text("account_holder_type"),
    uanNumber: text("uan_number"),
    esiNumber: text("esi_number"),
    identityVerificationStatus: text("identity_verification_status").default("unverified"),
    identityVerificationProvider: text("identity_verification_provider"),
    identityVerificationReference: text("identity_verification_reference"),
    identityVerifiedAt: timestamp("identity_verified_at", { withTimezone: true }),
    identityVerifiedName: text("identity_verified_name"),
    identityVerifiedDob: text("identity_verified_dob"),
    identityVerifiedGender: text("identity_verified_gender"),
    identityVerifiedAddress: text("identity_verified_address"),
    identityVerifiedDocumentType: text("identity_verified_document_type"),
    identityVerifiedMetadata: jsonb("identity_verified_metadata"),
    signupSource: signupSourceEnum("signup_source").default("direct"),
    activeWorkspaceId: uuid("active_workspace_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("profiles_email_idx").on(t.email),
    uniqueIndex("idx_profiles_user_id").on(t.userId),
    index("idx_profiles_active_workspace").on(t.activeWorkspaceId),
    index("idx_profiles_phone_digits").on(t.phoneDigits),
    index("idx_profiles_pan_normalized").on(t.panNormalized),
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
    identityVerificationStatus: text("identity_verification_status").default("unverified"),
    identityVerificationProvider: text("identity_verification_provider"),
    identityVerificationReference: text("identity_verification_reference"),
    identityVerifiedAt: timestamp("identity_verified_at", { withTimezone: true }),
    identityVerifiedName: text("identity_verified_name"),
    identityVerifiedTradeName: text("identity_verified_trade_name"),
    identityVerifiedAddress: text("identity_verified_address"),
    identityVerifiedDocumentType: text("identity_verified_document_type"),
    identityVerifiedMetadata: jsonb("identity_verified_metadata"),
    panVerificationStatus: text("pan_verification_status").default("unverified"),
    panVerificationProvider: text("pan_verification_provider"),
    panVerificationReference: text("pan_verification_reference"),
    panVerifiedAt: timestamp("pan_verified_at", { withTimezone: true }),
    panVerifiedName: text("pan_verified_name"),
    panVerifiedMetadata: jsonb("pan_verified_metadata"),
    panConsentGiven: text("pan_consent_given").default("false"),
    /** Corporate Identification Number (India). */
    cinNumber: text("cin_number"),
    /** MSME / Udyam registration number. */
    msmeRegistrationNumber: text("msme_registration_number"),
    msmeRegistrationType: text("msme_registration_type"),
    /** Credit days allowed for micro & small parties (MSME compliance). */
    msmeCreditDays: integer("msme_credit_days").default(45),
    /** Feature toggles (GST/TDS/TCS/VAT/Excise/Service Tax, etc.). */
    companyFeatures: jsonb("company_features").default({}),
    gstRateDetails: jsonb("gst_rate_details").default({}),
    tdsDetails: jsonb("tds_details").default({}),
    tcsDetails: jsonb("tcs_details").default({}),
    vatDetails: jsonb("vat_details").default({}),
    exciseDetails: jsonb("excise_details").default({}),
    serviceTaxDetails: jsonb("service_tax_details").default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("company_profiles_org_idx").on(t.orgId),
    index("idx_company_profiles_workspace").on(t.workspaceId),
    index("company_profiles_name_idx").on(t.companyName),
    index("idx_company_profiles_identity_verification_status").on(
      t.identityVerificationStatus
    ),
    index("idx_company_profiles_pan_verification_status").on(t.panVerificationStatus),
  ]
);

/** GST registrations for a company (one org/company may have multiple GSTINs). */
export const companyGstRegistrations = pgTable(
  "company_gst_registrations",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id"),
    companyProfileId: uuid("company_profile_id").notNull(),
    state: text("state").notNull(),
    registrationType: text("registration_type").notNull().default("Regular"),
    assesseeOfOtherTerritory: text("assessee_of_other_territory").default("false"),
    gstin: text("gstin"),
    gstr1Periodicity: text("gstr1_periodicity").default("Monthly"),
    registrationStatus: text("registration_status").default("Active"),
    gstUsername: text("gst_username"),
    modeOfFiling: text("mode_of_filing").default("Not Applicable"),
    eInvoiceApplicable: text("e_invoice_applicable").default("false"),
    eWayBillApplicable: text("e_way_bill_applicable").default("false"),
    eWayBillApplicableFrom: date("e_way_bill_applicable_from"),
    eWayBillIntrastate: text("e_way_bill_intrastate").default("false"),
    isPrimary: text("is_primary").default("false"),
    deactivatedFrom: date("deactivated_from"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_company_gst_registrations_profile").on(t.companyProfileId),
    index("idx_company_gst_registrations_org").on(t.orgId),
    index("idx_company_gst_registrations_gstin").on(t.gstin),
  ]
);

/** MSME / Udyam registration change history (audit for CA compliance). */
export const companyMsmeHistory = pgTable(
  "company_msme_history",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id"),
    companyProfileId: uuid("company_profile_id").notNull(),
    registrationNumber: text("registration_number"),
    registrationType: text("registration_type"),
    effectiveFrom: date("effective_from").notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_company_msme_history_profile").on(t.companyProfileId),
    index("idx_company_msme_history_org").on(t.orgId),
  ]
);

/** Credit days for micro & small parties — history (MSME payment rules). */
export const companyCreditDaysHistory = pgTable(
  "company_credit_days_history",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id"),
    companyProfileId: uuid("company_profile_id").notNull(),
    creditDays: integer("credit_days").notNull(),
    effectiveFrom: date("effective_from").notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_company_credit_days_history_profile").on(t.companyProfileId),
    index("idx_company_credit_days_history_org").on(t.orgId),
  ]
);

/** Price levels (when multiple price levels are enabled). */
export const companyPriceLevels = pgTable(
  "company_price_levels",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id"),
    companyProfileId: uuid("company_profile_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    isDefault: text("is_default").default("false"),
    sortOrder: integer("sort_order").default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_company_price_levels_profile").on(t.companyProfileId),
    index("idx_company_price_levels_org").on(t.orgId),
  ]
);
