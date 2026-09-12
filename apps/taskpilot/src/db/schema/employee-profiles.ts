import {
  pgTable,
  uuid,
  text,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const employeeProfiles = pgTable(
  "employee_profiles",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: uuid("user_id").notNull(),
    orgId: uuid("org_id").notNull(),
    employeeCode: text("employee_code"),
    designation: text("designation"),
    department: text("department"),
    dateOfJoining: timestamp("date_of_joining", { withTimezone: true }),
    managerUserId: uuid("manager_user_id"),
    employmentType: text("employment_type").default("full_time"),
    emergencyContactName: text("emergency_contact_name"),
    emergencyContactPhone: text("emergency_contact_phone"),
    bloodGroup: text("blood_group"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("idx_employee_user_org").on(t.userId, t.orgId),
    index("idx_employee_org").on(t.orgId),
    index("idx_employee_code").on(t.employeeCode),
  ]
);
