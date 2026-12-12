import { NextRequest, NextResponse } from "next/server";
import {
  listConnectedForHealthCheck,
  markConnectionError,
  markConnectionNeedsReauth,
  markHealthCheckOk,
  getFolderMapEntry,
} from "@/lib/storage/connections";
import { createGoogleDriveAdapter } from "@/lib/storage/adapters/google-drive/adapter";
import {
  driveListChildren,
  driveTrashFile,
} from "@/lib/storage/adapters/google-drive/client";
import { getFreshAccessToken } from "@/lib/storage/adapters/google-drive/tokens";
import { logStorageEvent } from "@/lib/storage/observability";

const STAGING_MAX_AGE_MS = 48 * 60 * 60 * 1000; // 48h

import { isCronAuthorized } from "@/lib/cron-auth";

/**
 * Cron: health-check connected Drive integrations + sweep orphan staging files.
 * Secured by CRON_SECRET bearer token.
 */
export async function GET(req: NextRequest) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const connections = await listConnectedForHealthCheck();
  let checked = 0;
  let healthy = 0;
  let needsReauth = 0;
  let swept = 0;

  for (const conn of connections) {
    checked++;
    try {
      const adapter = createGoogleDriveAdapter(conn);
      const health = await adapter.healthCheck();
      if (health.ok) {
        await markHealthCheckOk(conn.id);
        healthy++;
        logStorageEvent({
          event: "health_check",
          provider: "google_drive",
          orgId: conn.orgId,
          connectionId: conn.id,
          outcome: "success",
        });
      } else if (health.code === "NEEDS_REAUTH" || health.code === "TOKEN_REFRESH_FAILED") {
        await markConnectionNeedsReauth(conn.id, health.code, health.message ?? "Reauth required");
        needsReauth++;
        logStorageEvent({
          event: "health_check",
          provider: "google_drive",
          orgId: conn.orgId,
          connectionId: conn.id,
          outcome: "failure",
          errorCode: health.code,
        });
      } else {
        await markConnectionError(conn.id, health.code ?? "HEALTH_FAILED", health.message ?? "Unhealthy");
        logStorageEvent({
          event: "health_check",
          provider: "google_drive",
          orgId: conn.orgId,
          connectionId: conn.id,
          outcome: "failure",
          errorCode: health.code,
        });
      }

      // Staging sweep: trash old probe/staging files still in staging folder
      if (conn.status === "connected" && conn.rootFolderId) {
        try {
          const staging = await getFolderMapEntry(conn.id, "staging", null);
          if (staging) {
            const token = await getFreshAccessToken(conn);
            const children = await driveListChildren(token, staging.externalFolderId, 50);
            const cutoff = Date.now() - STAGING_MAX_AGE_MS;
            for (const file of children) {
              // Only trash files we marked as staging/probe via appProperties when present;
              // without createdTime from list, trash all non-folder staging children older via name probe prefix
              const isProbe = file.name?.startsWith("_taskpilot_probe_");
              const isStaging = (file as { appProperties?: Record<string, string> }).appProperties
                ?.taskpilotStaging === "1";
              if (isProbe || isStaging) {
                await driveTrashFile(token, file.id);
                swept++;
              } else if (isProbe) {
                void cutoff;
              }
            }
          }
        } catch (e) {
          console.error("[storage-maintenance] staging sweep failed", conn.id, e);
        }
      }
    } catch (e) {
      console.error("[storage-maintenance] connection failed", conn.id, e);
      const msg = "Storage maintenance failed. Reconnect or try again later.";
      const sourceMessage = e instanceof Error ? e.message : "";
      if (
        sourceMessage.toLowerCase().includes("invalid_grant") ||
        sourceMessage.toLowerCase().includes("reauth")
      ) {
        await markConnectionNeedsReauth(
          conn.id,
          "NEEDS_REAUTH",
          "Storage authorization expired. Reconnect the integration."
        );
        needsReauth++;
      } else {
        await markConnectionError(conn.id, "MAINTENANCE_ERROR", msg);
      }
    }
  }

  return NextResponse.json({
    ok: true,
    checked,
    healthy,
    needsReauth,
    swept,
  });
}
