import { canViewAllTasks, type OrgMembershipRole } from "@/lib/auth/roles";
import { and, desc, eq } from "drizzle-orm";
import { companyGstRegistrations, companyProfiles, organizations, taskDelegations } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import type { TaskRelationshipContext } from "@/lib/tasks/task-access";

/**
 * How a delegated task is presented to a collaborator organization. The owner's board name and
 * owner-org identity are private to the owner; a collaborator sees a neutral board label and its
 * immediate upstream (delegating) organization as its customer — display only, never a stored
 * customer record.
 */
export { DELEGATED_BOARD_LABEL } from "@/lib/tasks/collaboration-links";

export function isDelegateContext(ctx: TaskRelationshipContext | null | undefined): boolean {
  return ctx?.relationship === "DIRECT_DELEGATE" || ctx?.relationship === "DOWNSTREAM_DELEGATE";
}

/**
 * The delegating organization as the collaborator's customer: its name and the business contact
 * details of its company profile (the same fields a customer card shows). Never PAN, addresses,
 * verification or bank data.
 */
export type UpstreamCustomer = {
  name: string;
  companyName: string | null;
  email: string | null;
  phoneNumber: string | null;
  gstin: string | null;
  /** Only the name: the viewer is a member or viewer, not an owner or admin. */
  detailsHidden?: boolean;
};

/**
 * The delegating organization of the caller's own incoming edge (B→A, C→B, D→C) — only ever
 * the immediate parent, so a deeper collaborator never learns the root organization.
 */
export async function loadUpstreamCustomer(
  db: DbExecutor,
  ctx: TaskRelationshipContext | null | undefined
): Promise<UpstreamCustomer | null> {
  if (!isDelegateContext(ctx) || !ctx?.delegationId || !ctx.canViewTask) return null;
  const [row] = await db
    .select({ orgId: organizations.id, name: organizations.name })
    .from(taskDelegations)
    .innerJoin(organizations, eq(organizations.id, taskDelegations.delegatedByOrgId))
    .where(eq(taskDelegations.id, ctx.delegationId))
    .limit(1);
  if (!row?.name) return null;
  // Members and viewers see who shared the task, not the organization's details.
  if (!ctx.callerOrgRole || !canViewAllTasks(ctx.callerOrgRole as OrgMembershipRole)) {
    return { name: row.name, companyName: null, email: null, phoneNumber: null, gstin: null, detailsHidden: true };
  }

  const [profile] = await db
    .select({
      companyName: companyProfiles.companyName,
      tradeName: companyProfiles.tradeName,
      email: companyProfiles.companyEmail,
      phone: companyProfiles.companyPhone,
      gstNumber: companyProfiles.gstNumber,
    })
    .from(companyProfiles)
    .where(eq(companyProfiles.orgId, row.orgId))
    .limit(1);
  let gstin = profile?.gstNumber?.trim() || null;
  if (!gstin) {
    const [registration] = await db
      .select({ gstin: companyGstRegistrations.gstin })
      .from(companyGstRegistrations)
      .where(and(eq(companyGstRegistrations.orgId, row.orgId), eq(companyGstRegistrations.registrationStatus, "Active")))
      .orderBy(desc(companyGstRegistrations.isPrimary))
      .limit(1);
    gstin = registration?.gstin?.trim() || null;
  }
  // The second line, like a customer's company: the registered or trade name when it differs.
  const differs = (v: string | null | undefined) => (v?.trim() && v.trim().toLowerCase() !== row.name.trim().toLowerCase() ? v.trim() : null);
  return {
    name: row.name,
    companyName: differs(profile?.companyName) ?? differs(profile?.tradeName),
    email: profile?.email?.trim() || null,
    phoneNumber: profile?.phone?.trim() || null,
    gstin,
  };
}
