/**
 * Resolve / create Drive folder hierarchy:
 * - legacy: root → workspace → board (+ staging)
 * - customer-linked: root → Customers → {Customer} → FY {key}
 */

import { db } from "@/data/store";
import { boards, customers, workspaces } from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  getFolderMapEntry,
  upsertFolderMapEntry,
  type DecryptedStorageConnection,
} from "../../connections";
import type { StorageScope } from "../../types";
import { driveCreateFolder, driveGetMeta, driveRenameFile } from "./client";
import { getFreshAccessToken } from "./tokens";
import { isSafeDriveExternalUrl } from "../../policy";
import { customerDriveFolderName, customerFyScopeKey } from "@/lib/files/names";
import { indianFyLabel } from "@/lib/fy/indian";

const STAGING_FOLDER_NAME = "_TaskPilot Staging";
const CUSTOMERS_ROOT_NAME = "Customers";

async function ensureMappedFolder(
  conn: DecryptedStorageConnection,
  accessToken: string,
  opts: {
    scopeType: string;
    scopeId: string | null;
    scopeKey?: string | null;
    name: string;
    parentId: string | null;
  }
): Promise<{ id: string; name: string; url: string | null }> {
  const existing = await getFolderMapEntry(
    conn.id,
    opts.scopeType,
    opts.scopeId,
    opts.scopeKey ?? null
  );
  if (existing) {
    try {
      const meta = await driveGetMeta(accessToken, existing.externalFolderId);
      if (!meta.trashed) {
        if (meta.name !== opts.name) {
          try {
            await driveRenameFile(accessToken, meta.id, opts.name);
            await upsertFolderMapEntry({
              connectionId: conn.id,
              scopeType: opts.scopeType,
              scopeId: opts.scopeId,
              scopeKey: opts.scopeKey ?? null,
              externalFolderId: meta.id,
              externalFolderName: opts.name,
            });
          } catch {
            // keep serving existing folder if rename fails
          }
        }
        return {
          id: meta.id,
          name: opts.name,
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
    ...(opts.scopeKey ? { taskpilotScopeKey: opts.scopeKey } : {}),
  });
  await upsertFolderMapEntry({
    connectionId: conn.id,
    scopeType: opts.scopeType,
    scopeId: opts.scopeId,
    scopeKey: opts.scopeKey ?? null,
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

/**
 * Resolve Customers / {Customer Name (id8)} / FY YYYY-YY under the org root.
 */
export async function resolveCustomerFyFolder(
  conn: DecryptedStorageConnection,
  opts: { customerId: string; fyKey: string }
): Promise<{ externalFolderId: string; displayPath: string; url: string | null }> {
  const token = await getFreshAccessToken(conn);
  if (!conn.rootFolderId) {
    throw new Error("Root folder not configured");
  }

  const customersRoot = await ensureMappedFolder(conn, token, {
    scopeType: "customers_root",
    scopeId: null,
    scopeKey: "customers_root",
    name: CUSTOMERS_ROOT_NAME,
    parentId: conn.rootFolderId,
  });

  let customerName = "Customer";
  const [c] = await db
    .select({ customerName: customers.customerName })
    .from(customers)
    .where(eq(customers.id, opts.customerId))
    .limit(1);
  if (c?.customerName) customerName = c.customerName;

  const customerFolderName = customerDriveFolderName(customerName, opts.customerId);
  const customerFolder = await ensureMappedFolder(conn, token, {
    scopeType: "customer",
    scopeId: opts.customerId,
    name: customerFolderName,
    parentId: customersRoot.id,
  });

  const fyLabel = indianFyLabel(opts.fyKey);
  const scopeKey = customerFyScopeKey(opts.customerId, opts.fyKey);
  const fyFolder = await ensureMappedFolder(conn, token, {
    scopeType: "customer_fy",
    scopeId: opts.customerId,
    scopeKey,
    name: fyLabel,
    parentId: customerFolder.id,
  });

  return {
    externalFolderId: fyFolder.id,
    displayPath: `${conn.rootFolderName ?? "TaskPilot"}/${CUSTOMERS_ROOT_NAME}/${customerFolderName}/${fyLabel}`,
    url: fyFolder.url,
  };
}

export async function resolveCustomerFolder(
  conn: DecryptedStorageConnection,
  customerId: string
): Promise<{ externalFolderId: string; displayPath: string; url: string | null }> {
  const token = await getFreshAccessToken(conn);
  if (!conn.rootFolderId) {
    throw new Error("Root folder not configured");
  }
  const customersRoot = await ensureMappedFolder(conn, token, {
    scopeType: "customers_root",
    scopeId: null,
    scopeKey: "customers_root",
    name: CUSTOMERS_ROOT_NAME,
    parentId: conn.rootFolderId,
  });
  let customerName = "Customer";
  const [c] = await db
    .select({ customerName: customers.customerName })
    .from(customers)
    .where(eq(customers.id, customerId))
    .limit(1);
  if (c?.customerName) customerName = c.customerName;
  const customerFolderName = customerDriveFolderName(customerName, customerId);
  const customerFolder = await ensureMappedFolder(conn, token, {
    scopeType: "customer",
    scopeId: customerId,
    name: customerFolderName,
    parentId: customersRoot.id,
  });
  return {
    externalFolderId: customerFolder.id,
    displayPath: `${conn.rootFolderName ?? "TaskPilot"}/${CUSTOMERS_ROOT_NAME}/${customerFolderName}`,
    url: customerFolder.url,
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
