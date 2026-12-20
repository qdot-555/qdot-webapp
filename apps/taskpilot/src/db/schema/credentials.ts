import { pgTable, uuid, text, timestamp, integer, boolean, index } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { credentialColumnTypeEnum } from "./enums";
import { customers } from "./customers";

export const credentialTypes = pgTable(
  "credential_types",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    position: integer("position").notNull().default(0),
    siteUrl: text("site_url"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_credential_types_position").on(t.position)]
);

export const credentialTypeColumns = pgTable(
  "credential_type_columns",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    typeId: uuid("type_id").notNull(),
    columnName: text("column_name").notNull(),
    columnKey: text("column_key").notNull(),
    columnType: text("column_type").notNull().default("text"),
    position: integer("position").notNull().default(0),
    isPasswordColumn: boolean("is_password_column").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_credential_type_columns_type").on(t.typeId),
    index("idx_credential_type_columns_position").on(t.typeId, t.position),
  ]
);

export const credentialTypeValues = pgTable(
  "credential_type_values",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    entryId: uuid("entry_id").notNull(),
    columnId: uuid("column_id").notNull(),
    value: text("value"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_credential_type_values_entry").on(t.entryId),
    index("idx_credential_type_values_column").on(t.columnId),
  ]
);

export const credentialCustomColumns = pgTable(
  "credential_custom_columns",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    columnName: text("column_name").notNull(),
    columnType: credentialColumnTypeEnum("column_type").notNull().default("text"),
    position: integer("position").notNull().default(0),
    isRequired: boolean("is_required").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_credential_custom_columns_org").on(t.orgId),
    index("idx_credential_custom_columns_position").on(t.orgId, t.position),
  ]
);

export const credentialEntries = pgTable(
  "credential_entries",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    credentialTypeId: uuid("credential_type_id"),
    serialNumber: integer("serial_number").notNull(),
    companyName: text("company_name").notNull(),
    userIdValue: text("user_id_value"),
    passwordEncrypted: text("password_encrypted"),
    applicationRefNo: text("application_ref_no"),
    fssLicenseNo: text("fss_license_no"),
    phoneNumber: text("phone_number"),
    mailId: text("mail_id"),
    notes: text("notes"),
    createdByUserId: uuid("created_by_user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_credential_entries_org").on(t.orgId),
    index("idx_credential_entries_customer").on(t.customerId),
    index("idx_credential_entries_org_customer").on(t.orgId, t.customerId),
    index("idx_credential_entries_type").on(t.credentialTypeId),
    index("idx_credential_entries_serial").on(t.orgId, t.serialNumber),
    index("idx_credential_entries_company").on(t.orgId, t.companyName),
  ]
);

export const credentialCustomValues = pgTable(
  "credential_custom_values",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    entryId: uuid("entry_id").notNull(),
    columnId: uuid("column_id").notNull(),
    value: text("value"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_credential_custom_values_entry").on(t.entryId),
    index("idx_credential_custom_values_column").on(t.columnId),
  ]
);
