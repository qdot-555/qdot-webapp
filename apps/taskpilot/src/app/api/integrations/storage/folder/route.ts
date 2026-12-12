import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getOrgContext, getServerUser, validateOrgAdminAccess } from "@/lib/auth";
import { BYO_STORAGE_ENABLED } from "@/lib/storage/feature";
import {
  getActiveStorageConnection,
  updateConnectionFolder,
} from "@/lib/storage/connections";
import {
  adoptPickedFolder,
  createRootFolder,
} from "@/lib/storage/adapters/google-drive/folders";
import { isValidDriveId } from "@/lib/storage/policy";
import { db } from "@/data/store";
import { auditLog } from "@/db/schema";

const Body = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("create"),
    folderName: z.string().min(1).max(200).default("TaskPilot"),
  }),
  z.object({
    mode: z.literal("pick"),
    folderId: z.string().min(10).max(200),
  }),
]);

/**
 * POST /api/integrations/storage/folder — set destination folder after OAuth.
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
    const admin = await validateOrgAdminAccess(user.id, orgCtx.orgId);
    if (!admin) {
      return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    }

    const conn = await getActiveStorageConnection(orgCtx.orgId);
    if (!conn || conn.status === "disconnected") {
      return NextResponse.json({ ok: false, error: "Not connected" }, { status: 404 });
    }
    if (conn.status === "needs_reauth") {
      return NextResponse.json({ ok: false, error: "Needs reauthorization" }, { status: 400 });
    }

    const body = Body.parse(await req.json());
    let folder: { id: string; name: string; url: string | null; driveId: string | null };

    if (body.mode === "create") {
      folder = await createRootFolder(conn, body.folderName);
    } else {
      if (!isValidDriveId(body.folderId)) {
        return NextResponse.json({ ok: false, error: "Invalid folder id" }, { status: 400 });
      }
      folder = await adoptPickedFolder(conn, body.folderId);
    }

    await updateConnectionFolder({
      connectionId: conn.id,
      rootFolderId: folder.id,
      rootFolderName: folder.name,
      rootFolderUrl: folder.url,
      driveId: folder.driveId,
      enabled: true,
    });

    try {
      await db.insert(auditLog).values({
        orgId: orgCtx.orgId,
        workspaceId: null,
        actorUserId: user.id,
        entityType: "storage_connection",
        entityId: conn.id,
        action: "storage.folder_set",
        meta: { mode: body.mode, folderId: folder.id, folderName: folder.name },
      });
    } catch {
      /* ignore */
    }

    return NextResponse.json({
      ok: true,
      folder: {
        id: folder.id,
        name: folder.name,
        url: folder.url,
      },
    });
  } catch (e) {
    console.error("[integrations/storage/folder]", e);
    return handleApiError(e, "An unexpected error occurred", 400);
  }
}
import { handleApiError } from "@/lib/api-error";
