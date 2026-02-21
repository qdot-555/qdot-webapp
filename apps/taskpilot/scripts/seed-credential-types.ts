/**
 * Seed credential types and their columns.
 * Run: yarn workspace taskpilot db:seed:credentials
 * Idempotent: skips if types already exist.
 */
import dotenv from "dotenv";
import { randomUUID } from "node:crypto";
import { db } from "@/data/store";
import { credentialTypes, credentialTypeColumns } from "@/db/schema";

dotenv.config({ path: ".env.local" });

const CREDENTIAL_TYPES: Array<{
  name: string;
  slug: string;
  position: number;
  columns: Array<{ columnName: string; columnKey: string; columnType: string; position: number; isPasswordColumn?: boolean }>;
}> = [
  {
    name: "Income Tax",
    slug: "income-tax",
    position: 0,
    columns: [
      { columnName: "Company / Assessee Name", columnKey: "companyName", columnType: "text", position: 0 },
      { columnName: "User ID / PAN", columnKey: "userIdValue", columnType: "text", position: 1 },
      { columnName: "Password", columnKey: "password", columnType: "text", position: 2, isPasswordColumn: true },
      { columnName: "Application Ref No", columnKey: "applicationRefNo", columnType: "text", position: 3 },
      { columnName: "Phone Number", columnKey: "phoneNumber", columnType: "text", position: 4 },
      { columnName: "Email ID", columnKey: "mailId", columnType: "email", position: 5 },
      { columnName: "Notes", columnKey: "notes", columnType: "text", position: 6 },
    ],
  },
  {
    name: "TDS",
    slug: "tds",
    position: 1,
    columns: [
      { columnName: "Company Name", columnKey: "companyName", columnType: "text", position: 0 },
      { columnName: "User ID", columnKey: "userIdValue", columnType: "text", position: 1 },
      { columnName: "Password", columnKey: "password", columnType: "text", position: 2, isPasswordColumn: true },
      { columnName: "TAN Number", columnKey: "applicationRefNo", columnType: "text", position: 3 },
      { columnName: "Phone Number", columnKey: "phoneNumber", columnType: "text", position: 4 },
      { columnName: "Email ID", columnKey: "mailId", columnType: "email", position: 5 },
      { columnName: "Notes", columnKey: "notes", columnType: "text", position: 6 },
    ],
  },
  {
    name: "GST",
    slug: "gst",
    position: 2,
    columns: [
      { columnName: "Legal Name / Trade Name", columnKey: "companyName", columnType: "text", position: 0 },
      { columnName: "User ID", columnKey: "userIdValue", columnType: "text", position: 1 },
      { columnName: "Password", columnKey: "password", columnType: "text", position: 2, isPasswordColumn: true },
      { columnName: "GSTIN", columnKey: "applicationRefNo", columnType: "text", position: 3 },
      { columnName: "Phone Number", columnKey: "phoneNumber", columnType: "text", position: 4 },
      { columnName: "Email ID", columnKey: "mailId", columnType: "email", position: 5 },
      { columnName: "Notes", columnKey: "notes", columnType: "text", position: 6 },
    ],
  },
  {
    name: "FSSAI",
    slug: "fssai",
    position: 3,
    columns: [
      { columnName: "Company / Firm Name", columnKey: "companyName", columnType: "text", position: 0 },
      { columnName: "User ID", columnKey: "userIdValue", columnType: "text", position: 1 },
      { columnName: "Password", columnKey: "password", columnType: "text", position: 2, isPasswordColumn: true },
      { columnName: "FSS License No", columnKey: "fssLicenseNo", columnType: "text", position: 3 },
      { columnName: "Application Ref No", columnKey: "applicationRefNo", columnType: "text", position: 4 },
      { columnName: "Phone Number", columnKey: "phoneNumber", columnType: "text", position: 5 },
      { columnName: "Email ID", columnKey: "mailId", columnType: "email", position: 6 },
      { columnName: "Notes", columnKey: "notes", columnType: "text", position: 7 },
    ],
  },
  {
    name: "LEI",
    slug: "lei",
    position: 4,
    columns: [
      { columnName: "Legal Entity Name", columnKey: "companyName", columnType: "text", position: 0 },
      { columnName: "User ID", columnKey: "userIdValue", columnType: "text", position: 1 },
      { columnName: "Password", columnKey: "password", columnType: "text", position: 2, isPasswordColumn: true },
      { columnName: "LEI Code", columnKey: "applicationRefNo", columnType: "text", position: 3 },
      { columnName: "Phone Number", columnKey: "phoneNumber", columnType: "text", position: 4 },
      { columnName: "Email ID", columnKey: "mailId", columnType: "email", position: 5 },
      { columnName: "Notes", columnKey: "notes", columnType: "text", position: 6 },
    ],
  },
  {
    name: "MCA",
    slug: "mca",
    position: 5,
    columns: [
      { columnName: "Company Name", columnKey: "companyName", columnType: "text", position: 0 },
      { columnName: "User ID", columnKey: "userIdValue", columnType: "text", position: 1 },
      { columnName: "Password", columnKey: "password", columnType: "text", position: 2, isPasswordColumn: true },
      { columnName: "CIN", columnKey: "applicationRefNo", columnType: "text", position: 3 },
      { columnName: "Phone Number", columnKey: "phoneNumber", columnType: "text", position: 4 },
      { columnName: "Email ID", columnKey: "mailId", columnType: "email", position: 5 },
      { columnName: "Notes", columnKey: "notes", columnType: "text", position: 6 },
    ],
  },
];

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set. Set it in .env.local");
    process.exit(1);
  }

  const existing = await db.select({ id: credentialTypes.id }).from(credentialTypes).limit(1);
  if (existing.length > 0) {
    console.log("Credential types already exist. Skipping seed.");
    return;
  }

  console.log("Seeding credential types and columns...");

  for (const typeDef of CREDENTIAL_TYPES) {
    const typeId = randomUUID();
    await db.insert(credentialTypes).values({
      id: typeId,
      name: typeDef.name,
      slug: typeDef.slug,
      position: typeDef.position,
    });

    for (const col of typeDef.columns) {
      await db.insert(credentialTypeColumns).values({
        id: randomUUID(),
        typeId,
        columnName: col.columnName,
        columnKey: col.columnKey,
        columnType: col.columnType,
        position: col.position,
        isPasswordColumn: col.isPasswordColumn ?? false,
      });
    }
  }

  console.log(`Seeded ${CREDENTIAL_TYPES.length} credential types.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
