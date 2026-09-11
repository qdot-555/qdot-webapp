/**
 * Server side of Products & Services access: reading the allowlist off the
 * organization and writing it back.
 *
 * The list is stored under one key of `organizations.settings`, the org-wide
 * JSON column, so handing out access needs no new table and no migration
 * against a shared database.
 */

import { cache } from "react";
import { and, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { memberships, organizations, profiles } from "@/db/schema";
import { getUserContext } from "@/lib/auth";
import {
  canManageAccess,
  canOpenGoodsServices,
  normalizeEmail,
  readAccess,
  writeAccess,
  type GoodsServicesAccess,
  type OrgRole,
} from "./access";

export interface GoodsServicesAccessContext {
  /** Email of the signed-in account, which is what the allowlist matches. */
  email: string;
  /** Null on a personal workspace, where there is no allowlist to consult. */
  orgId: string | null;
  orgName: string | null;
  role: OrgRole | null;
  allowedEmails: string[];
  /** When and by whom the list was last written. */
  updatedAt?: string;
  updatedBy?: string;
  canOpen: boolean;
  canManage: boolean;
}

/** One org member as the access dialog lists them. */
export interface OrgMemberOption {
  email: string;
  displayName: string | null;
  role: OrgRole;
}

/**
 * Everything a page needs to decide what to show. Cached per request, so a
 * layout and the page beneath it share one round trip.
 *
 * Returns null when nobody is signed in; the caller redirects to login.
 */
export const getGoodsServicesAccessContext = cache(
  async function getGoodsServicesAccessContextImpl(): Promise<GoodsServicesAccessContext | null> {
    const ctx = await getUserContext();
    if (!ctx?.email) return null;

    const orgId = ctx.activeWorkspace?.orgId ?? null;
    const role = orgId ? (ctx.activeWorkspace?.role as OrgRole) : null;

    let access: GoodsServicesAccess = { emails: [] };
    let orgName: string | null = null;

    if (orgId) {
      const [row] = await db
        .select({ name: organizations.name, settings: organizations.settings })
        .from(organizations)
        .where(eq(organizations.id, orgId))
        .limit(1);
      access = readAccess(row?.settings);
      orgName = row?.name ?? null;
    }

    return {
      email: ctx.email,
      orgId,
      orgName,
      role,
      allowedEmails: access.emails,
      updatedAt: access.updatedAt,
      updatedBy: access.updatedBy,
      canOpen: canOpenGoodsServices({
        role,
        email: ctx.email,
        allowedEmails: access.emails,
      }),
      canManage: canManageAccess(role),
    };
  }
);

/**
 * Active members of the org, so the dialog can offer the people already in the
 * workspace instead of making an admin retype their addresses.
 */
export async function listOrgMembers(orgId: string): Promise<OrgMemberOption[]> {
  const rows = await db
    .select({
      email: profiles.email,
      displayName: profiles.displayName,
      role: memberships.role,
    })
    .from(memberships)
    .innerJoin(profiles, eq(profiles.userId, memberships.userId))
    .where(and(eq(memberships.orgId, orgId), eq(memberships.status, "active")));

  // One person can hold more than one membership row in an org; the dialog only
  // needs each address once.
  const byEmail = new Map<string, OrgMemberOption>();
  for (const row of rows) {
    const email = normalizeEmail(row.email);
    if (!byEmail.has(email)) {
      byEmail.set(email, {
        email,
        displayName: row.displayName,
        role: row.role as OrgRole,
      });
    }
  }
  return [...byEmail.values()].sort((a, b) => a.email.localeCompare(b.email));
}

/**
 * Replace the allowlist. Reads the settings blob first and merges, so keys
 * belonging to other features survive the write.
 */
export async function saveAllowedEmails(
  orgId: string,
  emails: string[],
  actorEmail: string
): Promise<boolean> {
  const [row] = await db
    .select({ settings: organizations.settings })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1);
  if (!row) return false;

  const settings = writeAccess(row.settings, {
    emails,
    updatedAt: new Date().toISOString(),
    updatedBy: normalizeEmail(actorEmail),
  });

  await db
    .update(organizations)
    .set({ settings, updatedAt: new Date() })
    .where(eq(organizations.id, orgId));
  return true;
}
