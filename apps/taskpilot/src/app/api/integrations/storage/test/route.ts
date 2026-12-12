import { NextResponse } from "next/server";
import { getOrgContext, getServerUser, validateOrgAdminAccess } from "@/lib/auth";
import { BYO_STORAGE_ENABLED } from "@/lib/storage/feature";
import {
  getActiveStorageConnection,
  markConnectionError,
  markHealthCheckOk,
} from "@/lib/storage/connections";
import { createGoogleDriveAdapter } from "@/lib/storage/adapters/google-drive/adapter";
import {
  driveTrashFile,
  driveUploadMultipart,
} from "@/lib/storage/adapters/google-drive/client";
import { resolveStagingFolder } from "@/lib/storage/adapters/google-drive/folders";
import { getFreshAccessToken } from "@/lib/storage/adapters/google-drive/tokens";

/**
 * POST /api/integrations/storage/test — write/read/delete probe file.
 */
export async function POST() {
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

    const conn = await getActiveStorageConnection(orgCtx.orgId);
    if (!conn?.rootFolderId) {
      return NextResponse.json(
        { ok: false, error: "Choose a destination folder first" },
        { status: 400 }
      );
    }

    const adapter = createGoogleDriveAdapter(conn);
    const health = await adapter.healthCheck();
    if (!health.ok) {
      await markConnectionError(conn.id, health.code ?? "HEALTH_FAILED", health.message ?? "Health check failed");
      return NextResponse.json({ ok: false, error: health.message, code: health.code }, { status: 400 });
    }

    const token = await getFreshAccessToken(conn);
    const staging = await resolveStagingFolder(conn);
    const probeBytes = new TextEncoder().encode(`taskpilot-probe-${Date.now()}`).buffer;
    const uploaded = await driveUploadMultipart(token, {
      name: `_taskpilot_probe_${Date.now()}.txt`,
      contentType: "text/plain",
      bytes: probeBytes,
      parentId: staging.externalFolderId,
      appProperties: { taskpilotProbe: "1", taskpilotOrgId: conn.orgId },
    });
    await driveTrashFile(token, uploaded.id);
    await markHealthCheckOk(conn.id);

    return NextResponse.json({
      ok: true,
      message: "Connection test passed. TaskPilot can write to your Google Drive.",
    });
  } catch (e) {
    console.error("[integrations/storage/test]", e);
    return handleApiError(e, "An unexpected error occurred", 400);
  }
}
import { handleApiError } from "@/lib/api-error";
