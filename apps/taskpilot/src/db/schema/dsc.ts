import {
  pgTable,
  uuid,
  text,
  timestamp,
  index,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const dscCertificates = pgTable(
  "dsc_certificates",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    holderName: text("holder_name").notNull(),
    designation: text("designation"),
    pan: text("pan"),
    issuingAuthority: text("issuing_authority"),
    certificateClass: text("certificate_class").default("class_3"),
    serialNumber: text("serial_number"),
    validFrom: timestamp("valid_from", { withTimezone: true }),
    validTo: timestamp("valid_to", { withTimezone: true }).notNull(),
    tokenType: text("token_type").default("usb_dongle"),
    storageLocation: text("storage_location"),
    status: text("status").notNull().default("active"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_dsc_org").on(t.orgId),
    index("idx_dsc_valid_to").on(t.validTo),
    index("idx_dsc_status").on(t.status),
  ]
);
