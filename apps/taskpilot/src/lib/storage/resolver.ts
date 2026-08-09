/**
 * Resolve storage adapters for write (org config) vs read (row metadata).
 */

import { db } from "@/data/store";
import { workspaces } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSupabaseStorageAdapter } from "./adapters/supabase";
import { isByoStorageAllowedForOrg } from "./feature";
import type { StorageAdapter, StorageProviderId, StoredObjectRef } from "./types";

export type WriteAdapterResolution = {
  adapter: StorageAdapter;
  connectionId: string | null;
  orgId: string | null;
  fallbackToPlatform: boolean;
};

/**
 * Resolve adapter for new uploads. Defaults to Supabase when BYO is off,
 * no org, or no enabled connected Drive.
 */
export async function resolveWriteAdapter(workspaceId: string): Promise<WriteAdapterResolution> {
  const supabase = getSupabaseStorageAdapter();

  if (!workspaceId || workspaceId === "no-workspace") {
    return { adapter: supabase, connectionId: null, orgId: null, fallbackToPlatform: true };
  }

  const [ws] = await db
    .select({ orgId: workspaces.orgId })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  const orgId = ws?.orgId ?? null;
  if (!orgId || !isByoStorageAllowedForOrg(orgId)) {
    return { adapter: supabase, connectionId: null, orgId, fallbackToPlatform: true };
  }

  // Lazy import to avoid circular deps before Drive adapter exists
  const { getActiveStorageConnection } = await import("./connections");
  const conn = await getActiveStorageConnection(orgId);
  if (!conn || !conn.enabled || conn.status !== "connected" || conn.provider !== "google_drive") {
    return {
      adapter: supabase,
      connectionId: null,
      orgId,
      fallbackToPlatform: conn?.fallbackToPlatform ?? true,
    };
  }

  const { createGoogleDriveAdapter } = await import("./adapters/google-drive/adapter");
  const adapter = createGoogleDriveAdapter(conn);
  return {
    adapter,
    connectionId: conn.id,
    orgId,
    fallbackToPlatform: conn.fallbackToPlatform,
  };
}

export function resolveReadAdapter(ref: Pick<StoredObjectRef, "provider" | "connectionId">): Promise<StorageAdapter> {
  return resolveReadAdapterSync(ref);
}

async function resolveReadAdapterSync(
  ref: Pick<StoredObjectRef, "provider" | "connectionId">
): Promise<StorageAdapter> {
  if (ref.provider === "google_drive" && ref.connectionId) {
    const { getStorageConnectionById } = await import("./connections");
    const { createGoogleDriveAdapter } = await import("./adapters/google-drive/adapter");
    const conn = await getStorageConnectionById(ref.connectionId);
    if (!conn) {
      throw new Error("Storage connection not found for attachment");
    }
    return createGoogleDriveAdapter(conn);
  }
  return getSupabaseStorageAdapter();
}

export function adapterIdForProvider(provider: StorageProviderId): StorageProviderId {
  return provider;
}
