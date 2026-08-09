import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { randomBytes } from "crypto";
import { getOrgContext, getServerUser, validateOrgAdminAccess } from "@/lib/auth";
import { BYO_STORAGE_ENABLED, isByoStorageAllowedForOrg } from "@/lib/storage/feature";
import { createPendingConnection, getActiveStorageConnection } from "@/lib/storage/connections";
import {
  buildGoogleAuthorizeUrl,
  createPkcePair,
  getPlatformGoogleClient,
  setOAuthStateCookie,
} from "@/lib/storage/adapters/google-drive/oauth";
import { assertStorageEncryptionConfigured } from "@/lib/crypto/secret-box";

const Body = z.object({
  credentialMode: z.enum(["platform_oauth", "byo_oauth_client"]).default("platform_oauth"),
  clientId: z.string().min(8).max(256).optional(),
  clientSecret: z.string().min(8).max(256).optional(),
});

/**
 * POST /api/integrations/storage/google/authorize
 * Creates a pending connection and returns the Google OAuth URL.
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

    assertStorageEncryptionConfigured();

    const orgCtx = await getOrgContext();
    if (!orgCtx || !isByoStorageAllowedForOrg(orgCtx.orgId)) {
      return NextResponse.json({ ok: false, error: "Not eligible" }, { status: 403 });
    }
    const admin = await validateOrgAdminAccess(user.id, orgCtx.orgId);
    if (!admin) {
      return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    }

    const body = Body.parse(await req.json().catch(() => ({})));

    let clientId: string;
    let clientSecret: string | undefined;

    if (body.credentialMode === "byo_oauth_client") {
      if (!body.clientId || !body.clientSecret) {
        return NextResponse.json(
          { ok: false, error: "clientId and clientSecret required for BYO OAuth client" },
          { status: 400 }
        );
      }
      clientId = body.clientId;
      clientSecret = body.clientSecret;
    } else {
      const platform = getPlatformGoogleClient();
      if (!platform) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Google OAuth is not configured on this server. Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET, or use Advanced BYO client.",
          },
          { status: 503 }
        );
      }
      clientId = platform.clientId;
    }

    const existing = await getActiveStorageConnection(orgCtx.orgId);
    let connectionId: string;

    if (existing) {
      // Reconnect: reuse the same row
      connectionId = existing.id;
      const { db } = await import("@/data/store");
      const { storageConnections } = await import("@/db/schema");
      const { eq } = await import("drizzle-orm");
      const { encryptSecret, getCurrentKeyVersion } = await import("@/lib/crypto/secret-box");
      const keyVersion = getCurrentKeyVersion();
      await db
        .update(storageConnections)
        .set({
          status: "pending",
          credentialMode: body.credentialMode,
          ...(body.credentialMode === "byo_oauth_client" && body.clientId && body.clientSecret
            ? {
                clientIdEncrypted: encryptSecret(body.clientId, connectionId, keyVersion),
                clientSecretEncrypted: encryptSecret(body.clientSecret, connectionId, keyVersion),
              }
            : {}),
          keyVersion,
          updatedAt: new Date(),
        })
        .where(eq(storageConnections.id, connectionId));
    } else {
      connectionId = await createPendingConnection({
        orgId: orgCtx.orgId,
        createdByUserId: user.id,
        credentialMode: body.credentialMode,
        clientId,
        clientSecret,
      });
    }

    const { codeVerifier, codeChallenge } = createPkcePair();
    const nonce = randomBytes(16).toString("base64url");

    await setOAuthStateCookie({
      orgId: orgCtx.orgId,
      userId: user.id,
      connectionId,
      credentialMode: body.credentialMode,
      codeVerifier,
      nonce,
    });

    const url = buildGoogleAuthorizeUrl({
      clientId,
      codeChallenge,
      state: nonce,
    });

    return NextResponse.json({ ok: true, authorizeUrl: url, connectionId });
  } catch (e) {
    console.error("[storage/google/authorize]", e);
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("STORAGE_ENCRYPTION_KEY")) {
      return NextResponse.json(
        { ok: false, error: "Server misconfigured: STORAGE_ENCRYPTION_KEY required" },
        { status: 503 }
      );
    }
    return NextResponse.json({ ok: false, error: msg }, { status: 400 });
  }
}
