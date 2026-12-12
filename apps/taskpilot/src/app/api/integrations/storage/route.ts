import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getOrgContext, getServerUser, validateOrgAdminAccess } from "@/lib/auth";
import { BYO_STORAGE_ENABLED, isByoStorageAllowedForOrg } from "@/lib/storage/feature";
import {
  countDriveAttachments,
  getStorageConnectionPublic,
  patchConnectionSettings,
} from "@/lib/storage/connections";
import { getPlatformGoogleClient } from "@/lib/storage/adapters/google-drive/oauth";

/**
 * GET /api/integrations/storage — connection status for active org (any member).
 * PATCH — toggle enabled / fallback (admin only).
 */
export async function GET() {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
    if (!BYO_STORAGE_ENABLED) {
      return NextResponse.json({
        ok: true,
        featureEnabled: false,
        connection: null,
        platformOAuthConfigured: false,
      });
    }

    const org = await getOrgContext();
    if (!org) {
      return NextResponse.json({
        ok: true,
        featureEnabled: true,
        eligible: false,
        reason: "Personal workspaces use TaskPilot Storage. Switch to an organization workspace.",
        connection: null,
        platformOAuthConfigured: !!getPlatformGoogleClient(),
      });
    }

    if (!isByoStorageAllowedForOrg(org.orgId)) {
      return NextResponse.json({
        ok: true,
        featureEnabled: true,
        eligible: false,
        reason: "Bring Your Own Storage is not enabled for this organization yet.",
        connection: null,
        platformOAuthConfigured: !!getPlatformGoogleClient(),
      });
    }

    const connection = await getStorageConnectionPublic(org.orgId);
    const driveFileCount = connection ? await countDriveAttachments(connection.id) : 0;

    return NextResponse.json({
      ok: true,
      featureEnabled: true,
      eligible: true,
      orgId: org.orgId,
      orgName: org.organizationName,
      role: org.role,
      canManage: org.role === "owner" || org.role === "admin",
      canDisconnect: org.role === "owner",
      connection,
      driveFileCount,
      platformOAuthConfigured: !!getPlatformGoogleClient(),
    });
  } catch (e) {
    console.error("[integrations/storage GET]", e);
    return handleApiError(e, "An unexpected error occurred");
  }
}

const PatchBody = z.object({
  enabled: z.boolean().optional(),
  fallbackToPlatform: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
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
    const admin = await validateOrgAdminAccess(user.id, orgCtx.orgId);
    if (!admin) {
      return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    }

    const body = PatchBody.parse(await req.json());
    const connection = await getStorageConnectionPublic(orgCtx.orgId);
    if (!connection) {
      return NextResponse.json({ ok: false, error: "Not connected" }, { status: 404 });
    }
    if (connection.status !== "connected" && body.enabled === true) {
      return NextResponse.json(
        { ok: false, error: "Reconnect Google Drive before enabling" },
        { status: 400 }
      );
    }

    await patchConnectionSettings(connection.id, body);
    const updated = await getStorageConnectionPublic(orgCtx.orgId);
    return NextResponse.json({ ok: true, connection: updated });
  } catch (e) {
    console.error("[integrations/storage PATCH]", e);
    return handleApiError(e, "An unexpected error occurred", 400);
  }
}
import { handleApiError } from "@/lib/api-error";
