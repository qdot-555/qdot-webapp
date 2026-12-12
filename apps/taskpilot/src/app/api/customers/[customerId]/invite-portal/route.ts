import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { customers, customerPortalInvites } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getServerUser, getUserContext } from "@/lib/auth";
import { generateInvitationToken } from "@/lib/invitation-tokens";
import { sendCustomerPortalInviteEmail } from "@/lib/email";

type RouteContext = { params: Promise<{ customerId: string }> };

/**
 * POST /api/customers/[customerId]/invite-portal
 * Create an invite token and send email to customer for portal access
 */
export async function POST(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) {
    return NextResponse.json(
      { ok: false, error: "No active workspace. Please select a workspace." },
      { status: 400 }
    );
  }

  const { customerId } = await context.params;

  try {
    const [customer] = await db
      .select({
        id: customers.id,
        email: customers.email,
        customerName: customers.customerName,
        workspaceId: customers.workspaceId,
        userId: customers.userId,
        removedAt: customers.removedAt,
      })
      .from(customers)
      .where(
        and(
          eq(customers.id, customerId),
          eq(customers.workspaceId, ctx.activeWorkspace.id)
        )
      )
      .limit(1);

    if (!customer) {
      return NextResponse.json({ ok: false, error: "Customer not found" }, { status: 404 });
    }

    if (customer.removedAt) {
      return NextResponse.json(
        { ok: false, error: "Restore this customer before inviting them to the portal." },
        { status: 409 }
      );
    }

    if (customer.userId) {
      return NextResponse.json(
        { ok: false, error: "Customer already has portal access" },
        { status: 400 }
      );
    }

    const token = generateInvitationToken();
    // 30 days from now - invite stays valid until customer completes signup and link
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    await db.insert(customerPortalInvites).values({
      customerId: customer.id,
      token,
      expiresAt,
    });

    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      (req.headers.get("x-forwarded-proto") && req.headers.get("x-forwarded-host")
        ? `${req.headers.get("x-forwarded-proto")}://${req.headers.get("x-forwarded-host")}`
        : "http://localhost:3000");
    const inviteUrl = `${baseUrl}/invite-customer-portal?token=${encodeURIComponent(token)}`;

    const result = await sendCustomerPortalInviteEmail({
      recipientEmail: customer.email,
      customerName: customer.customerName,
      inviteUrl,
      expiresInDays: 30,
    });

    if (!result.success) {
      console.error("[Invite Portal] Email failed:", result.error);
      return NextResponse.json(
        { ok: false, error: "Failed to send invitation email" },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, message: "Invitation sent" });
  } catch (e) {
    console.error("[Invite Portal] Error:", e);
    return handleApiError(e, "An unexpected error occurred");
  }
}
import { handleApiError } from "@/lib/api-error";
