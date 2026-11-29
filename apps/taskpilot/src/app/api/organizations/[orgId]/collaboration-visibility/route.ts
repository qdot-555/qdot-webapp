import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/data/store";
import { memberships, organizations } from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { canManageOrgCollaborators, type OrgMembershipRole } from "@/lib/auth/roles";
import { isDiscoverable } from "@/lib/collaborators/directory";

type RouteContext = { params: Promise<{ orgId: string }> };

async function managerOf(orgId: string, userId: string): Promise<boolean> {
  const [member] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, userId), eq(memberships.status, "active")))
    .limit(1);
  return Boolean(member && canManageOrgCollaborators(member.role as OrgMembershipRole));
}

/** GET: whether other organizations can find this one by name or code to invite it. */
export async function GET(_req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const { orgId } = await context.params;
  if (!(await managerOf(orgId, user.id))) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const [org] = await db.select({ settings: organizations.settings }).from(organizations).where(eq(organizations.id, orgId)).limit(1);
  if (!org) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true, discoverable: isDiscoverable(org.settings) });
}

const Body = z.object({ discoverable: z.boolean() });

/** PUT { discoverable }: owners and admins turn being findable on or off. */
export async function PUT(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const { orgId } = await context.params;
  if (!(await managerOf(orgId, user.id))) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
  // Merged into the existing settings object; other keys stay as they are.
  await db
    .update(organizations)
    .set({
      settings: sql`coalesce(${organizations.settings}, '{}'::jsonb) || jsonb_build_object('collaborationDiscoverable', ${parsed.data.discoverable}::boolean)`,
      updatedAt: new Date(),
    })
    .where(eq(organizations.id, orgId));
  return NextResponse.json({ ok: true, discoverable: parsed.data.discoverable });
}
