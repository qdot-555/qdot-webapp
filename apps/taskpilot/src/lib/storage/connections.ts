/**
 * Repository for storage_connections — the only module that decrypts OAuth secrets.
 */

import { db } from "@/data/store";
import { auditLog, storageConnections, storageFolderMap } from "@/db/schema";
import { and, eq, ne, sql } from "drizzle-orm";
import {
  decryptSecret,
  encryptSecret,
  getCurrentKeyVersion,
} from "@/lib/crypto/secret-box";
import type { StorageProviderId } from "./types";

export type StorageConnectionStatus =
  | "pending"
  | "connected"
  | "needs_reauth"
  | "error"
  | "disconnected";

export type StorageCredentialMode = "platform_oauth" | "byo_oauth_client";

export type StorageConnectionRow = typeof storageConnections.$inferSelect;

export type DecryptedStorageConnection = {
  id: string;
  orgId: string;
  provider: StorageProviderId;
  credentialMode: StorageCredentialMode;
  status: StorageConnectionStatus;
  enabled: boolean;
  fallbackToPlatform: boolean;
  accountEmail: string | null;
  accountSubject: string | null;
  scopes: string[];
  rootFolderId: string | null;
  rootFolderName: string | null;
  rootFolderUrl: string | null;
  driveId: string | null;
  lastHealthCheckAt: Date | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  lastErrorAt: Date | null;
  createdByUserId: string;
  connectedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  /** Decrypted secrets — never serialize to client */
  refreshToken: string | null;
  accessToken: string | null;
  accessTokenExpiresAt: Date | null;
  clientId: string | null;
  clientSecret: string | null;
  keyVersion: number;
};

function toPublicStatus(row: StorageConnectionRow): Omit<
  DecryptedStorageConnection,
  "refreshToken" | "accessToken" | "accessTokenExpiresAt" | "clientId" | "clientSecret" | "keyVersion"
> {
  return {
    id: row.id,
    orgId: row.orgId,
    provider: row.provider as StorageProviderId,
    credentialMode: row.credentialMode as StorageCredentialMode,
    status: row.status as StorageConnectionStatus,
    enabled: row.enabled,
    fallbackToPlatform: row.fallbackToPlatform,
    accountEmail: row.accountEmail,
    accountSubject: row.accountSubject,
    scopes: row.scopes ?? [],
    rootFolderId: row.rootFolderId,
    rootFolderName: row.rootFolderName,
    rootFolderUrl: row.rootFolderUrl,
    driveId: row.driveId,
    lastHealthCheckAt: row.lastHealthCheckAt,
    lastErrorCode: row.lastErrorCode,
    lastErrorMessage: row.lastErrorMessage,
    lastErrorAt: row.lastErrorAt,
    createdByUserId: row.createdByUserId,
    connectedAt: row.connectedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function decryptRow(row: StorageConnectionRow): DecryptedStorageConnection {
  const aad = row.id;
  return {
    ...toPublicStatus(row),
    refreshToken: row.refreshTokenEncrypted
      ? decryptSecret(row.refreshTokenEncrypted, aad)
      : null,
    accessToken: row.accessTokenEncrypted
      ? decryptSecret(row.accessTokenEncrypted, aad)
      : null,
    accessTokenExpiresAt: row.accessTokenExpiresAt,
    clientId: row.clientIdEncrypted ? decryptSecret(row.clientIdEncrypted, aad) : null,
    clientSecret: row.clientSecretEncrypted
      ? decryptSecret(row.clientSecretEncrypted, aad)
      : null,
    keyVersion: row.keyVersion,
  };
}

export async function getActiveStorageConnection(
  orgId: string
): Promise<DecryptedStorageConnection | null> {
  const [row] = await db
    .select()
    .from(storageConnections)
    .where(and(eq(storageConnections.orgId, orgId), ne(storageConnections.status, "disconnected")))
    .limit(1);
  if (!row) return null;
  return decryptRow(row);
}

export async function getStorageConnectionById(
  id: string
): Promise<DecryptedStorageConnection | null> {
  const [row] = await db
    .select()
    .from(storageConnections)
    .where(eq(storageConnections.id, id))
    .limit(1);
  if (!row) return null;
  return decryptRow(row);
}

/** Safe for API responses — no secrets. */
export async function getStorageConnectionPublic(orgId: string) {
  const [row] = await db
    .select()
    .from(storageConnections)
    .where(and(eq(storageConnections.orgId, orgId), ne(storageConnections.status, "disconnected")))
    .limit(1);
  if (!row) return null;
  return toPublicStatus(row);
}

export async function createPendingConnection(input: {
  orgId: string;
  createdByUserId: string;
  credentialMode: StorageCredentialMode;
  clientId?: string;
  clientSecret?: string;
}): Promise<string> {
  const keyVersion = getCurrentKeyVersion();
  const [inserted] = await db
    .insert(storageConnections)
    .values({
      orgId: input.orgId,
      provider: "google_drive",
      credentialMode: input.credentialMode,
      status: "pending",
      enabled: false,
      createdByUserId: input.createdByUserId,
      keyVersion,
      scopes: [],
    })
    .returning({ id: storageConnections.id });

  const id = inserted.id;
  if (input.credentialMode === "byo_oauth_client" && input.clientId && input.clientSecret) {
    await db
      .update(storageConnections)
      .set({
        clientIdEncrypted: encryptSecret(input.clientId, id, keyVersion),
        clientSecretEncrypted: encryptSecret(input.clientSecret, id, keyVersion),
        updatedAt: new Date(),
      })
      .where(eq(storageConnections.id, id));
  }

  await writeStorageAudit({
    orgId: input.orgId,
    actorUserId: input.createdByUserId,
    entityId: id,
    action: "storage.connect_started",
    meta: { credentialMode: input.credentialMode },
  });

  return id;
}

export async function completeOAuthConnection(input: {
  connectionId: string;
  refreshToken: string;
  accessToken: string;
  expiresAt: Date;
  accountEmail: string | null;
  accountSubject: string | null;
  scopes: string[];
}): Promise<void> {
  const keyVersion = getCurrentKeyVersion();
  const aad = input.connectionId;
  await db
    .update(storageConnections)
    .set({
      status: "connected",
      refreshTokenEncrypted: encryptSecret(input.refreshToken, aad, keyVersion),
      accessTokenEncrypted: encryptSecret(input.accessToken, aad, keyVersion),
      accessTokenExpiresAt: input.expiresAt,
      accountEmail: input.accountEmail,
      accountSubject: input.accountSubject,
      scopes: input.scopes,
      keyVersion,
      connectedAt: new Date(),
      lastErrorCode: null,
      lastErrorMessage: null,
      lastErrorAt: null,
      updatedAt: new Date(),
    })
    .where(eq(storageConnections.id, input.connectionId));
}

export async function updateAccessToken(
  connectionId: string,
  accessToken: string,
  expiresAt: Date
): Promise<void> {
  const keyVersion = getCurrentKeyVersion();
  await db
    .update(storageConnections)
    .set({
      accessTokenEncrypted: encryptSecret(accessToken, connectionId, keyVersion),
      accessTokenExpiresAt: expiresAt,
      keyVersion,
      updatedAt: new Date(),
    })
    .where(eq(storageConnections.id, connectionId));
}

export async function updateConnectionFolder(input: {
  connectionId: string;
  rootFolderId: string;
  rootFolderName: string;
  rootFolderUrl: string | null;
  driveId: string | null;
  enabled?: boolean;
}): Promise<void> {
  await db
    .update(storageConnections)
    .set({
      rootFolderId: input.rootFolderId,
      rootFolderName: input.rootFolderName,
      rootFolderUrl: input.rootFolderUrl,
      driveId: input.driveId,
      enabled: input.enabled ?? true,
      status: "connected",
      updatedAt: new Date(),
    })
    .where(eq(storageConnections.id, input.connectionId));

  await upsertFolderMapEntry({
    connectionId: input.connectionId,
    scopeType: "root",
    scopeId: null,
    externalFolderId: input.rootFolderId,
    externalFolderName: input.rootFolderName,
  });
}

export async function patchConnectionSettings(
  connectionId: string,
  patch: { enabled?: boolean; fallbackToPlatform?: boolean }
): Promise<void> {
  await db
    .update(storageConnections)
    .set({
      ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
      ...(patch.fallbackToPlatform !== undefined
        ? { fallbackToPlatform: patch.fallbackToPlatform }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(storageConnections.id, connectionId));
}

export async function markConnectionNeedsReauth(
  connectionId: string,
  code: string,
  message: string
): Promise<void> {
  await db
    .update(storageConnections)
    .set({
      status: "needs_reauth",
      enabled: false,
      lastErrorCode: code,
      lastErrorMessage: message,
      lastErrorAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(storageConnections.id, connectionId));
}

export async function markConnectionError(
  connectionId: string,
  code: string,
  message: string
): Promise<void> {
  await db
    .update(storageConnections)
    .set({
      status: "error",
      lastErrorCode: code,
      lastErrorMessage: message,
      lastErrorAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(storageConnections.id, connectionId));
}

export async function markHealthCheckOk(connectionId: string): Promise<void> {
  await db
    .update(storageConnections)
    .set({
      lastHealthCheckAt: new Date(),
      lastErrorCode: null,
      lastErrorMessage: null,
      updatedAt: new Date(),
    })
    .where(eq(storageConnections.id, connectionId));
}

export async function disconnectConnection(input: {
  connectionId: string;
  orgId: string;
  actorUserId: string;
  refreshTokenToRevoke: string | null;
}): Promise<void> {
  await db
    .update(storageConnections)
    .set({
      status: "disconnected",
      enabled: false,
      refreshTokenEncrypted: null,
      accessTokenEncrypted: null,
      accessTokenExpiresAt: null,
      disconnectedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(storageConnections.id, input.connectionId));

  await writeStorageAudit({
    orgId: input.orgId,
    actorUserId: input.actorUserId,
    entityId: input.connectionId,
    action: "storage.disconnected",
    meta: {},
  });
}

export async function listConnectedForHealthCheck(): Promise<DecryptedStorageConnection[]> {
  const rows = await db
    .select()
    .from(storageConnections)
    .where(
      and(
        eq(storageConnections.provider, "google_drive"),
        sql`${storageConnections.status} IN ('connected', 'error', 'needs_reauth')`
      )
    );
  return rows.map(decryptRow);
}

export async function getFolderMapEntry(
  connectionId: string,
  scopeType: string,
  scopeId: string | null,
  scopeKey?: string | null
) {
  const conditions = [
    eq(storageFolderMap.connectionId, connectionId),
    eq(storageFolderMap.scopeType, scopeType),
  ];
  if (scopeKey) {
    conditions.push(eq(storageFolderMap.scopeKey, scopeKey));
  } else {
    conditions.push(sql`${storageFolderMap.scopeKey} IS NULL`);
    if (scopeId) {
      conditions.push(eq(storageFolderMap.scopeId, scopeId));
    } else {
      conditions.push(sql`${storageFolderMap.scopeId} IS NULL`);
    }
  }
  const [row] = await db
    .select()
    .from(storageFolderMap)
    .where(and(...conditions))
    .limit(1);
  return row ?? null;
}

export async function upsertFolderMapEntry(input: {
  connectionId: string;
  scopeType: string;
  scopeId: string | null;
  scopeKey?: string | null;
  externalFolderId: string;
  externalFolderName: string;
}): Promise<void> {
  const existing = await getFolderMapEntry(
    input.connectionId,
    input.scopeType,
    input.scopeId,
    input.scopeKey ?? null
  );
  if (existing) {
    await db
      .update(storageFolderMap)
      .set({
        externalFolderId: input.externalFolderId,
        externalFolderName: input.externalFolderName,
        scopeKey: input.scopeKey ?? existing.scopeKey,
        scopeId: input.scopeId,
      })
      .where(eq(storageFolderMap.id, existing.id));
    return;
  }
  await db.insert(storageFolderMap).values({
    connectionId: input.connectionId,
    scopeType: input.scopeType,
    scopeId: input.scopeId,
    scopeKey: input.scopeKey ?? null,
    externalFolderId: input.externalFolderId,
    externalFolderName: input.externalFolderName,
  });
}

export async function countDriveAttachments(orgConnectionId: string): Promise<number> {
  const { taskDescriptionAttachment, taskDelegationAttachment } = await import("@/db/schema");
  const [d] = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(taskDescriptionAttachment)
    .where(eq(taskDescriptionAttachment.storageConnectionId, orgConnectionId));
  const [g] = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(taskDelegationAttachment)
    .where(eq(taskDelegationAttachment.storageConnectionId, orgConnectionId));
  return Number(d?.c ?? 0) + Number(g?.c ?? 0);
}

async function writeStorageAudit(input: {
  orgId: string;
  actorUserId: string;
  entityId: string;
  action: string;
  meta: Record<string, unknown>;
}) {
  try {
    await db.insert(auditLog).values({
      orgId: input.orgId,
      workspaceId: null,
      actorUserId: input.actorUserId,
      entityType: "storage_connection",
      entityId: input.entityId,
      action: input.action,
      meta: input.meta,
    });
  } catch (e) {
    console.error("[storage] audit write failed", e);
  }
}
