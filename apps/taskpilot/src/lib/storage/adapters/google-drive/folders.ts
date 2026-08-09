/**
 * Resolve / create Drive folder hierarchy: root → workspace → board, plus staging.
 */

import { db } from "@/data/store";
import { boards, workspaces } from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  getFolderMapEntry,
  upsertFolderMapEntry,
  type DecryptedStorageConnection,
} from "../../connections";
import type { StorageScope } from "../../types";
import { driveCreateFolder, driveGetMeta } from "./client";
import { getFreshAccessToken } from "./tokens";
import { isSafeDriveExternalUrl } from "../../policy";

const STAGING_FOLDER_NAME = "_TaskPilot Staging";

async function ensureMappedFolder(
  conn: DecryptedStorageConnection,
  accessToken: string,
  opts: {
    scopeType: string;
    scopeId: string | null;
    name: string;
    parentId: string | null;
  }
): Promise<{ id: string; name: string; url: string | null }> {
  const existing = await getFolderMapEntry(conn.id, opts.scopeType, opts.scopeId);
  if (existing) {
    try {
      const meta = await driveGetMeta(accessToken, existing.externalFolderId);
      if (!meta.trashed) {
        return {
          id: meta.id,
          name: meta.name,
          url: meta.webViewLink && isSafeDriveExternalUrl(meta.webViewLink) ? meta.webViewLink : null,
        };
      }
    } catch {
      // recreate below
    }
  }

  const created = await driveCreateFolder(accessToken, opts.name, opts.parentId, {
    taskpilotOrgId: conn.orgId,
    taskpilotScopeType: opts.scopeType,
    ...(opts.scopeId ? { taskpilotScopeId: opts.scopeId } : {}),
  });
  await upsertFolderMapEntry({
    connectionId: conn.id,
    scopeType: opts.scopeType,
    scopeId: opts.scopeId,
    externalFolderId: created.id,
    externalFolderName: created.name,
  });
  return {
    id: created.id,
    name: created.name,
    url: created.webViewLink && isSafeDriveExternalUrl(created.webViewLink) ? created.webViewLink : null,
  };
}

export async function resolveStagingFolder(
  conn: DecryptedStorageConnection
): Promise<{ externalFolderId: string; displayPath: string }> {
  const token = await getFreshAccessToken(conn);
  if (!conn.rootFolderId) {
    throw new Error("Root folder not configured");
  }
  const staging = await ensureMappedFolder(conn, token, {
    scopeType: "staging",
    scopeId: null,
    name: STAGING_FOLDER_NAME,
    parentId: conn.rootFolderId,
  });
  return {
    externalFolderId: staging.id,
    displayPath: `${conn.rootFolderName ?? "TaskPilot"}/${STAGING_FOLDER_NAME}`,
  };
}

export async function resolveBoardFolder(
  conn: DecryptedStorageConnection,
  scope: StorageScope
): Promise<{ externalFolderId: string; displayPath: string }> {
  const token = await getFreshAccessToken(conn);
  if (!conn.rootFolderId) {
    throw new Error("Root folder not configured");
  }

  let workspaceName = "Workspace";
  const [ws] = await db
    .select({ name: workspaces.name })
    .from(workspaces)
    .where(eq(workspaces.id, scope.workspaceId))
    .limit(1);
  if (ws?.name) workspaceName = ws.name;

  const wsFolder = await ensureMappedFolder(conn, token, {
    scopeType: "workspace",
    scopeId: scope.workspaceId,
    name: workspaceName,
    parentId: conn.rootFolderId,
  });

  let boardName = "Board";
  const [b] = await db
    .select({ name: boards.name })
    .from(boards)
    .where(eq(boards.id, scope.boardId))
    .limit(1);
  if (b?.name) boardName = b.name;

  const boardFolder = await ensureMappedFolder(conn, token, {
    scopeType: "board",
    scopeId: scope.boardId,
    name: boardName,
    parentId: wsFolder.id,
  });

  return {
    externalFolderId: boardFolder.id,
    displayPath: `${conn.rootFolderName ?? "TaskPilot"}/${workspaceName}/${boardName}`,
  };
}

export async function createRootFolder(
  conn: DecryptedStorageConnection,
  name: string
): Promise<{ id: string; name: string; url: string | null; driveId: string | null }> {
  const token = await getFreshAccessToken(conn);
  const created = await driveCreateFolder(token, name || "TaskPilot", null, {
    taskpilotOrgId: conn.orgId,
    taskpilotScopeType: "root",
  });
  return {
    id: created.id,
    name: created.name,
    url: created.webViewLink && isSafeDriveExternalUrl(created.webViewLink) ? created.webViewLink : null,
    driveId: created.driveId ?? null,
  };
}

export async function adoptPickedFolder(
  conn: DecryptedStorageConnection,
  folderId: string
): Promise<{ id: string; name: string; url: string | null; driveId: string | null }> {
  const token = await getFreshAccessToken(conn);
  const meta = await driveGetMeta(token, folderId);
  return {
    id: meta.id,
    name: meta.name,
    url: meta.webViewLink && isSafeDriveExternalUrl(meta.webViewLink) ? meta.webViewLink : null,
    driveId: meta.driveId ?? null,
  };
}
