import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/data/store";
import { customers, memberships } from "@/db/schema";
import {
  canManageCredentials,
  canViewCredentials,
  type OrgMembershipRole,
} from "@/lib/auth/roles";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export interface OrgCredentialAccess {
  role: OrgMembershipRole | null;
  canView: boolean;
  canManage: boolean;
}

export interface CredentialCustomerRecord {
  id: string;
  customerName: string;
  companyName: string | null;
  gstin: string | null;
  email: string | null;
  phoneNumber: string | null;
  removedAt: Date | null;
}

export async function getOrgCredentialAccess(
  userId: string,
  orgId: string
): Promise<OrgCredentialAccess> {
  const [membership] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.userId, userId),
        eq(memberships.status, "active")
      )
    )
    .limit(1);

  const role = (membership?.role as OrgMembershipRole | undefined) ?? null;
  return {
    role,
    canView: canViewCredentials(role),
    canManage: canManageCredentials(role),
  };
}

export async function findOrgCustomer(
  orgId: string,
  customerId: string
): Promise<CredentialCustomerRecord | null> {
  if (!isValidUuid(customerId)) return null;
  const [row] = await db
    .select({
      id: customers.id,
      customerName: customers.customerName,
      companyName: customers.companyName,
      gstin: customers.gstin,
      email: customers.email,
      phoneNumber: customers.phoneNumber,
      removedAt: customers.removedAt,
    })
    .from(customers)
    .where(
      and(eq(customers.id, customerId), eq(customers.orgId, orgId), isNull(customers.removedAt))
    )
    .limit(1);

  return row ?? null;
}
