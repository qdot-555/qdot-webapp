import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { nanoid } from "nanoid";
import { db } from "@/data/store";
import { organizations, orgDelegationLinks, workspaces, memberships, profiles } from "@/db/schema";
import { acceptedTaskInvitationsAwaitingOrg, completeTaskInvitation } from "@/lib/invitations/task-invitation";
import { collaboratorInvitationsAwaitingOrg, connectCollaboratorInvitation } from "@/lib/invitations/collaborator-invitation";
import { eq, and } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { generateOrganizationCode } from "@/lib/organization-code";
import { DEFAULT_ORG_COUNTRY, countryCodeFromName, isIsoCountryCode } from "@/lib/location/iso-countries";

// Generate a URL-safe unique identifier for deep links
function generateOrgIdentifier(): string {
  return nanoid(10); // 10 characters, URL-safe
}

/** A unique-violation on the organization code (postgres-js error, possibly wrapped by Drizzle). */
function isOrganizationCodeConflict(err: unknown): boolean {
  for (let e: unknown = err, depth = 0; e && depth < 3; e = (e as { cause?: unknown }).cause, depth++) {
    const pg = e as { code?: string; constraint_name?: string; constraint?: string };
    if (pg.code === "23505" && (pg.constraint_name ?? pg.constraint) === "organizations_organization_code_key") return true;
  }
  return false;
}

// Schema for creating organization
const CreateOrgSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").max(100),
  // The organization code is generated from the country; it is never sent by the client.
  countryCode: z
    .string()
    .transform((v) => v.trim().toUpperCase())
    .refine(isIsoCountryCode, "Choose a valid country")
    .optional(),
  slug: z.string().min(2).max(50).regex(/^[a-z0-9-]+$/, "Slug must be lowercase alphanumeric with hyphens").optional(),
  description: z.string().max(500).optional(),
  logoUrl: z.string().url().optional(),
});

/**
 * GET /api/organizations
 * List organizations where user is a member
 */
export async function GET() {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    // Get organizations where user has active membership
    const orgs = await db
      .select({
        id: organizations.id,
        name: organizations.name,
        slug: organizations.slug,
        description: organizations.description,
        logoUrl: organizations.logoUrl,
        createdAt: organizations.createdAt,
        role: memberships.role,
        isOwner: eq(organizations.ownerUserId, user.id),
      })
      .from(organizations)
      .innerJoin(memberships, eq(memberships.orgId, organizations.id))
      .where(
        and(
          eq(memberships.userId, user.id),
          eq(memberships.status, "active")
        )
      );

    const orgList = orgs.map((o) => ({
      id: o.id,
      name: o.name,
      slug: o.slug,
      description: o.description,
      logoUrl: o.logoUrl,
      role: o.role,
      isOwner: o.isOwner,
      createdAt: o.createdAt?.toISOString(),
    }));

    return NextResponse.json({ ok: true, organizations: orgList });
  } catch (error) {
    console.error("Error fetching organizations:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch organizations" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/organizations
 * Create a new organization
 * Users can create multiple organizations (no limit)
 */
export async function POST(req: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = CreateOrgSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  const { name, slug, description, logoUrl } = parse.data;

  try {
    // No country chosen: the owner's profile country, else India.
    let countryCode: string = parse.data.countryCode ?? DEFAULT_ORG_COUNTRY;
    if (!parse.data.countryCode) {
      const [profile] = await db
        .select({ country: profiles.country })
        .from(profiles)
        .where(eq(profiles.userId, user.id))
        .limit(1);
      countryCode = countryCodeFromName(profile?.country) ?? DEFAULT_ORG_COUNTRY;
    }

    // Generate slug if not provided
    const orgSlug = slug || `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}`;

    // Generate unique org_identifier for deep links
    const orgIdentifier = generateOrgIdentifier();

    // Create organization, workspace, and membership in a transaction-like sequence
    const now = new Date();

    // 1. Create organization (a new code if, against all odds, the generated one is taken)
    let newOrg: typeof organizations.$inferSelect | undefined;
    for (let attempt = 0; !newOrg; attempt++) {
      try {
        [newOrg] = await db
          .insert(organizations)
          .values({
            name,
            organizationCode: generateOrganizationCode(countryCode),
            countryCode,
            orgIdentifier,
            slug: orgSlug,
            description,
            logoUrl,
            ownerUserId: user.id,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
      } catch (err) {
        if (attempt < 4 && isOrganizationCodeConflict(err)) continue;
        throw err;
      }
    }

    // 2. Create organization workspace
    const [newWorkspace] = await db
      .insert(workspaces)
      .values({
        type: "organization",
        orgId: newOrg.id,
        name: `${name} Workspace`,
        slug: `${orgSlug}-workspace`,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    // 3. Create owner membership
    const [newMembership] = await db
      .insert(memberships)
      .values({
        orgId: newOrg.id,
        workspaceId: newWorkspace.id,
        userId: user.id,
        role: "owner",
        status: "active",
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    // 4. Auto-switch user to the new organization workspace
    await db
      .update(profiles)
      .set({
        activeWorkspaceId: newWorkspace.id,
        updatedAt: now,
      })
      .where(eq(profiles.userId, user.id));

    // Collaborator invitations this user accepted before having an organization: connect the new
    // organization with each inviter now (and hand over the task one was sent from, if any).
    try {
      const handled = new Set<string>();
      for (const inv of await collaboratorInvitationsAwaitingOrg(db, user.id)) {
        if (inv.orgId === newOrg.id) continue;
        handled.add(inv.id);
        await connectCollaboratorInvitation(db, { invitation: inv, recipientOrgId: newOrg.id, userId: user.id });
      }
      // Accepted from a task before invitations were kept for this (they were archived at once).
      for (const inv of await acceptedTaskInvitationsAwaitingOrg(db, user.id)) {
        if (inv.orgId === newOrg.id || handled.has(inv.id)) continue;
        await db
          .insert(orgDelegationLinks)
          .values({
            sourceOrgId: inv.orgId,
            targetOrgId: newOrg.id,
            status: "approved",
            requestedByUserId: inv.invitedByUserId,
            approvedByUserId: user.id,
            approvedAt: new Date(),
          })
          .onConflictDoNothing();
        await completeTaskInvitation(db, {
          invitationId: inv.id,
          inviterOrgId: inv.orgId,
          inviterUserId: inv.invitedByUserId,
          recipientOrgId: newOrg.id,
          recipientUserId: user.id,
        });
      }
    } catch (err) {
      console.error("[organizations] collaborator invitation hand-over failed:", err);
    }

    return NextResponse.json({
      ok: true,
      organization: {
        id: newOrg.id,
        name: newOrg.name,
        organizationCode: newOrg.organizationCode,
        countryCode: newOrg.countryCode,
        orgIdentifier: newOrg.orgIdentifier,
        slug: newOrg.slug,
        description: newOrg.description,
        logoUrl: newOrg.logoUrl,
        createdAt: newOrg.createdAt?.toISOString(),
        // Deep link URL for sharing
        deepLink: `/org/${newOrg.orgIdentifier}`,
      },
      workspace: {
        id: newWorkspace.id,
        type: newWorkspace.type,
        name: newWorkspace.name,
        slug: newWorkspace.slug,
      },
      membership: {
        id: newMembership.id,
        role: newMembership.role,
        status: newMembership.status,
      },
      // Include switched workspace info for frontend to update state
      activeWorkspaceId: newWorkspace.id,
    });
  } catch (error) {
    console.error("Error creating organization:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to create organization" },
      { status: 500 }
    );
  }
}

