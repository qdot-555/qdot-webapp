import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { addEmails, isEmail } from "@/lib/marketplace/access";
import {
  getGoodsServicesAccessContext,
  listOrgMembers,
  saveAllowedEmails,
} from "@/lib/marketplace/access-server";

/**
 * Who may open the Products & Services catalogue.
 *
 * Both handlers are for owners and admins only: the allowlist says who works on
 * the catalogue, which is not something an ordinary member needs to read or
 * write. The gate that keeps everyone else out of the page itself lives in
 * `src/app/catalogue/products-and-services/layout.tsx`.
 */

const PutSchema = z
  .object({
    /** The whole list, not a delta — the dialog always sends what it shows. */
    emails: z.array(z.string()).max(200),
  })
  .strict();

/** GET /api/marketplace/access — the current list plus the org's members. */
export async function GET() {
  const ctx = await getGoodsServicesAccessContext();
  if (!ctx) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  if (!ctx.orgId) {
    return NextResponse.json(
      { ok: false, error: "Switch to an organization workspace to manage access" },
      { status: 400 }
    );
  }
  if (!ctx.canManage) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    return NextResponse.json({
      ok: true,
      emails: ctx.allowedEmails,
      updatedAt: ctx.updatedAt ?? null,
      updatedBy: ctx.updatedBy ?? null,
      members: await listOrgMembers(ctx.orgId),
    });
  } catch (error) {
    console.error("Error loading Products & Services access:", error);
    return NextResponse.json({ ok: false, error: "Failed to load access" }, { status: 500 });
  }
}

/** PUT /api/marketplace/access — replace the list. */
export async function PUT(req: NextRequest) {
  const ctx = await getGoodsServicesAccessContext();
  if (!ctx) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  if (!ctx.orgId) {
    return NextResponse.json(
      { ok: false, error: "Switch to an organization workspace to manage access" },
      { status: 400 }
    );
  }
  if (!ctx.canManage) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = PutSchema.safeParse(json);
  if (!parsed.success) {
    // One sentence, the way the other routes here answer — the dialog puts this
    // straight into a toast, where a serialized issue list is unreadable.
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? "Validation failed" },
      { status: 400 }
    );
  }

  // A malformed address would sit in the list looking granted while never
  // matching anyone, so it is rejected rather than quietly dropped.
  const bad = parsed.data.emails.filter((e) => !isEmail(e));
  if (bad.length > 0) {
    return NextResponse.json(
      { ok: false, error: `Not an email address: ${bad.join(", ")}` },
      { status: 400 }
    );
  }

  const emails = addEmails([], parsed.data.emails);

  try {
    const saved = await saveAllowedEmails(ctx.orgId, emails, ctx.email);
    if (!saved) {
      return NextResponse.json({ ok: false, error: "Organization not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, emails });
  } catch (error) {
    console.error("Error saving Products & Services access:", error);
    return NextResponse.json({ ok: false, error: "Failed to save access" }, { status: 500 });
  }
}
