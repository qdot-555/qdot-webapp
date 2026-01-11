import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { organizations, workspaces, memberships, profiles } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";

// Schema for creating organization
const CreateOrgSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").max(100),
  organizationCode: z
    .string()
    .min(1, "Organization code is required")
    .max(10, "Organization code must be 10 characters or less")
    .regex(/^[A-Z0-9-]+$/, "Organization code must contain only uppercase letters, numbers, and hyphens")
    .transform((val) => val.toUpperCase()),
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
 * Create a new organization (limited to 1 per user)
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

  const { name, organizationCode, slug, description, logoUrl } = parse.data;

  try {
    // Check if user already owns an organization
    const existingOrg = await db
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.ownerUserId, user.id))
      .limit(1);

    if (existingOrg[0]) {
      return NextResponse.json(
        { ok: false, error: "You already own an organization. Only 1 organization per user is allowed." },
        { status: 409 }
      );
    }

    // Check if organization code is already taken
    const existingCode = await db
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.organizationCode, organizationCode))
      .limit(1);

    if (existingCode[0]) {
      return NextResponse.json(
        { ok: false, error: "Organization code is already taken. Please choose a different code." },
        { status: 409 }
      );
    }

    // Generate slug if not provided
    const orgSlug = slug || `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}`;

    // Create organization, workspace, and membership in a transaction-like sequence
    const now = new Date();

    // 1. Create organization
    const [newOrg] = await db
      .insert(organizations)
      .values({
        name,
        organizationCode,
        slug: orgSlug,
        description,
        logoUrl,
        ownerUserId: user.id,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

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

    return NextResponse.json({
      ok: true,
      organization: {
        id: newOrg.id,
        name: newOrg.name,
        organizationCode: newOrg.organizationCode,
        slug: newOrg.slug,
        description: newOrg.description,
        logoUrl: newOrg.logoUrl,
        createdAt: newOrg.createdAt?.toISOString(),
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

