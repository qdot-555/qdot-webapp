import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getOrgContext, getServerUser } from "@/lib/auth";
import { BYO_STORAGE_ENABLED } from "@/lib/storage/feature";
import {
  disconnectConnection,
  getActiveStorageConnection,
} from "@/lib/storage/connections";
import { revokeGoogleToken } from "@/lib/storage/adapters/google-drive/oauth";

const Body = z.object({
  confirmOrgName: z.string().min(1),
});

/**
 * POST /api/integrations/storage/disconnect — owner only.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
    if (!BYO_STORAGE_ENABLED) {
      return NextResponse.json({ ok: false, error: "Feature disabled" }, { status: 403 });
    }

    const orgCtx = await getOrgContext();
    if (!orgCtx) {
      return NextResponse.json({ ok: false, error: "No organization" }, { status: 400 });
    }
    if (orgCtx.role !== "owner") {
      return NextResponse.json(
        { ok: false, error: "Only the organization owner can disconnect storage" },
        { status: 403 }
      );
    }

    const body = Body.parse(await req.json());
    if (body.confirmOrgName.trim() !== orgCtx.organizationName.trim()) {
      return NextResponse.json(
        { ok: false, error: "Organization name does not match" },
        { status: 400 }
      );
    }

    const conn = await getActiveStorageConnection(orgCtx.orgId);
    if (!conn) {
      return NextResponse.json({ ok: false, error: "Not connected" }, { status: 404 });
    }

    if (conn.refreshToken) {
      await revokeGoogleToken(conn.refreshToken);
    }

    await disconnectConnection({
      connectionId: conn.id,
      orgId: orgCtx.orgId,
      actorUserId: user.id,
      refreshTokenToRevoke: conn.refreshToken,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[integrations/storage/disconnect]", e);
    return handleApiError(e, "An unexpected error occurred", 400);
  }
}
import { handleApiError } from "@/lib/api-error";
