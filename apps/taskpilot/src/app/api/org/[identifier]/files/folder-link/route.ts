import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireFileExplorerAdmin } from "@/lib/files/auth";
import { assertCustomerInOrg } from "@/lib/files/queries";
import { getActiveStorageConnection, getFolderMapEntry } from "@/lib/storage/connections";
import {
  resolveCustomerFolder,
  resolveCustomerFyFolder,
} from "@/lib/storage/adapters/google-drive/folders";
import { isValidFyKey } from "@/lib/fy/indian";
import { customerFyScopeKey } from "@/lib/files/names";
import { isSafeDriveExternalUrl } from "@/lib/storage/policy";
import { driveGetMeta } from "@/lib/storage/adapters/google-drive/client";
import { getFreshAccessToken } from "@/lib/storage/adapters/google-drive/tokens";

const Query = z.object({
  customerId: z.string().uuid(),
  fyKey: z.string().optional(),
});

type Ctx = { params: Promise<{ identifier: string }> };

export async function GET(req: NextRequest, context: Ctx) {
  try {
    const { identifier } = await context.params;
    const auth = await requireFileExplorerAdmin(identifier);
    if ("error" in auth) return auth.error;

    const q = Query.parse({
      customerId: req.nextUrl.searchParams.get("customerId"),
      fyKey: req.nextUrl.searchParams.get("fyKey") ?? undefined,
    });

    if (!(await assertCustomerInOrg(identifier, q.customerId))) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }
    if (q.fyKey && !isValidFyKey(q.fyKey)) {
      return NextResponse.json({ ok: false, error: "Invalid FY key" }, { status: 400 });
    }

    const conn = await getActiveStorageConnection(identifier);
    if (!conn || conn.provider !== "google_drive" || !conn.enabled) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }

    const resolved = q.fyKey
      ? await resolveCustomerFyFolder(conn, { customerId: q.customerId, fyKey: q.fyKey })
      : await resolveCustomerFolder(conn, q.customerId);

    let url = resolved.url;
    if (!url) {
      const token = await getFreshAccessToken(conn);
      const meta = await driveGetMeta(token, resolved.externalFolderId);
      url =
        meta.webViewLink && isSafeDriveExternalUrl(meta.webViewLink) ? meta.webViewLink : null;
    }

    // Touch folder map for fy if present
    if (q.fyKey) {
      await getFolderMapEntry(
        conn.id,
        "customer_fy",
        q.customerId,
        customerFyScopeKey(q.customerId, q.fyKey)
      );
    }

    if (!url) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, url, displayPath: resolved.displayPath });
  } catch (e) {
    console.error("[files/folder-link]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}
