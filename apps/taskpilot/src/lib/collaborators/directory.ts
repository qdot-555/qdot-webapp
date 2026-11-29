import { and, asc, eq, ilike, ne, notInArray, or, sql } from "drizzle-orm";
import { orgDelegationLinks, organizations } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";

/**
 * The collaboration directory: other organizations an owner/admin can find by name or code to
 * invite for collaboration. Only the name and code are shown — never members, contacts or
 * company details. An organization can opt out (Collaborators → "Let other organizations find
 * us"), stored as organizations.settings.collaborationDiscoverable (default: findable).
 */

export const DIRECTORY_MIN_QUERY = 3;
export const DIRECTORY_MAX_RESULTS = 10;

export type DirectoryOrganization = { id: string; name: string; organizationCode: string };

type OrgSettings = { collaborationDiscoverable?: boolean } | null | undefined;

/** Findable unless the organization turned it off. */
export function isDiscoverable(settings: unknown): boolean {
  return (settings as OrgSettings)?.collaborationDiscoverable !== false;
}

const notOptedOut = sql`coalesce((${organizations.settings} ->> 'collaborationDiscoverable')::boolean, true)`;

/** Escapes LIKE wildcards so a search for "50%" matches the text, not a pattern. */
function likeEscape(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Organizations matching `query` (name containing it, or code starting with it), excluding the
 * caller's own organization, organizations it already has a pending or approved request with
 * (either direction) and organizations that opted out.
 */
export async function searchCollaborationDirectory(
  db: DbExecutor,
  params: { callerOrgId: string; query: string }
): Promise<DirectoryOrganization[]> {
  const q = params.query.trim();
  if (q.length < DIRECTORY_MIN_QUERY) return [];

  const linked = await db
    .select({ source: orgDelegationLinks.sourceOrgId, target: orgDelegationLinks.targetOrgId })
    .from(orgDelegationLinks)
    .where(
      and(
        or(eq(orgDelegationLinks.sourceOrgId, params.callerOrgId), eq(orgDelegationLinks.targetOrgId, params.callerOrgId)),
        ne(orgDelegationLinks.status, "revoked")
      )
    );
  const excluded = [
    params.callerOrgId,
    ...linked.map((l) => (l.source === params.callerOrgId ? l.target : l.source)),
  ];

  const pattern = likeEscape(q);
  return db
    .select({ id: organizations.id, name: organizations.name, organizationCode: organizations.organizationCode })
    .from(organizations)
    .where(
      and(
        notInArray(organizations.id, excluded),
        sql`${notOptedOut}`,
        or(ilike(organizations.name, `%${pattern}%`), ilike(organizations.organizationCode, `${pattern}%`))
      )
    )
    .orderBy(asc(organizations.name))
    .limit(DIRECTORY_MAX_RESULTS);
}

/** Whether an organization can be invited by id (it is findable in the directory). */
export async function isOrganizationDiscoverable(db: DbExecutor, orgId: string): Promise<boolean> {
  const [row] = await db.select({ settings: organizations.settings }).from(organizations).where(eq(organizations.id, orgId)).limit(1);
  return Boolean(row) && isDiscoverable(row!.settings);
}
