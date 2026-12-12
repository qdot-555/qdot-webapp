import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { handleApiError } from "@/lib/api-error";
import { API_ERRORS } from "@/lib/constants";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import {
  InvalidRequestBodyError,
  MULTIPART_OVERHEAD_BYTES,
  readBoundedFormData,
  readBoundedJson,
  RequestBodyTooLargeError,
} from "@/lib/http/bounded-body";
import {
  PROFILE_MEDIA_BUCKET,
  buildProfileMediaPath,
  getProfileMediaPublicUrl,
  isAllowedProfileMediaMimeType,
  isOwnedProfileMediaPath,
  maxProfileMediaBytes,
  removeProfileMediaObject,
  storagePathFromPublicUrl,
  uploadProfileMediaObject,
  type ProfileMediaKind,
} from "@/lib/profile-media-storage";

const KIND_VALUES = new Set<ProfileMediaKind>(["avatar", "banner"]);

function parseKind(value: unknown): ProfileMediaKind | null {
  if (typeof value !== "string") return null;
  const kind = value.trim().toLowerCase();
  return KIND_VALUES.has(kind as ProfileMediaKind) ? (kind as ProfileMediaKind) : null;
}

async function loadProfileForUser(userId: string, email: string) {
  const normalizedEmail = email.toLowerCase().trim();
  const byUserId = await db
    .select({
      id: profiles.id,
      avatarUrl: profiles.avatarUrl,
      bannerUrl: profiles.bannerUrl,
      displayName: profiles.displayName,
    })
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);

  if (byUserId[0]) return byUserId[0];

  const byEmail = await db
    .select({
      id: profiles.id,
      avatarUrl: profiles.avatarUrl,
      bannerUrl: profiles.bannerUrl,
      displayName: profiles.displayName,
    })
    .from(profiles)
    .where(eq(profiles.email, normalizedEmail))
    .limit(1);

  return byEmail[0] ?? null;
}

async function ensureProfileRow(userId: string, email: string) {
  const existing = await loadProfileForUser(userId, email);
  if (existing) return existing;

  const normalizedEmail = email.toLowerCase().trim();
  const now = new Date();
  const inserted = await db
    .insert(profiles)
    .values({
      userId,
      email: normalizedEmail,
      displayName: normalizedEmail.split("@")[0] || "User",
      createdAt: now,
      updatedAt: now,
    })
    .returning({
      id: profiles.id,
      avatarUrl: profiles.avatarUrl,
      bannerUrl: profiles.bannerUrl,
      displayName: profiles.displayName,
    });

  return inserted[0]!;
}

export async function POST(req: NextRequest) {
  const user = await getServerUser();
  if (!user?.email) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const admin = createSupabaseAdmin();
  if (!admin) {
    return NextResponse.json(
      {
        ok: false,
        error: "File storage is not configured (missing Supabase service role)",
      },
      { status: 503 }
    );
  }

  try {
    const formData = await readBoundedFormData(
      req,
      maxProfileMediaBytes("banner") + MULTIPART_OVERHEAD_BYTES
    );
    const kind = parseKind(formData.get("kind"));
    if (!kind) {
      return NextResponse.json(
        { ok: false, error: 'Invalid kind — expected "avatar" or "banner"' },
        { status: 400 }
      );
    }

    const file = formData.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ ok: false, error: "Missing file" }, { status: 400 });
    }

    if (file.size > maxProfileMediaBytes(kind)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            kind === "avatar"
              ? "Avatar must be 2 MB or smaller"
              : "Banner must be 5 MB or smaller",
        },
        { status: 400 }
      );
    }

    const contentType = file.type || "application/octet-stream";
    if (!isAllowedProfileMediaMimeType(contentType)) {
      return NextResponse.json(
        { ok: false, error: "Only JPEG, PNG, or WebP images are allowed" },
        { status: 400 }
      );
    }

    const { storagePath } = buildProfileMediaPath(user.id, kind, file.name);
    const buf = await file.arrayBuffer();
    const { error: upErr } = await uploadProfileMediaObject(
      admin,
      storagePath,
      buf,
      contentType
    );

    if (upErr) {
      console.error("[profile-media] upload", upErr);
      const isMissingBucket =
        typeof upErr === "string" && upErr.toLowerCase().includes("bucket not found");
      return NextResponse.json(
        {
          ok: false,
          error: isMissingBucket
            ? `Storage bucket "${PROFILE_MEDIA_BUCKET}" is missing. Create a public bucket named "${PROFILE_MEDIA_BUCKET}" in Supabase Dashboard → Storage.`
            : upErr,
        },
        { status: isMissingBucket ? 503 : 500 }
      );
    }

    const publicUrl = getProfileMediaPublicUrl(admin, storagePath);
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
    const profile = await ensureProfileRow(user.id, user.email);
    const previousUrl = kind === "avatar" ? profile.avatarUrl : profile.bannerUrl;
    const previousPath = storagePathFromPublicUrl(previousUrl, supabaseUrl);

    const now = new Date();
    const patch =
      kind === "avatar"
        ? { avatarUrl: publicUrl, updatedAt: now }
        : { bannerUrl: publicUrl, updatedAt: now };

    await db.update(profiles).set(patch).where(eq(profiles.id, profile.id));

    if (
      previousPath &&
      previousPath !== storagePath &&
      isOwnedProfileMediaPath(user.id, previousPath)
    ) {
      const { error: delErr } = await removeProfileMediaObject(admin, previousPath);
      if (delErr) {
        console.warn("[profile-media] failed to remove previous object:", delErr);
      }
    }

    return NextResponse.json({
      ok: true,
      kind,
      ...(kind === "avatar" ? { avatarUrl: publicUrl } : { bannerUrl: publicUrl }),
    });
  } catch (e) {
    if (e instanceof RequestBodyTooLargeError) {
      return NextResponse.json(
        { ok: false, error: "Request body is too large" },
        { status: 413 }
      );
    }
    if (e instanceof InvalidRequestBodyError) {
      return NextResponse.json(
        { ok: false, error: "Invalid multipart request" },
        { status: 400 }
      );
    }
    return handleApiError(e, API_ERRORS.PROFILE_UPDATE);
  }
}

export async function DELETE(req: NextRequest) {
  const user = await getServerUser();
  if (!user?.email) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const admin = createSupabaseAdmin();
  if (!admin) {
    return NextResponse.json(
      {
        ok: false,
        error: "File storage is not configured (missing Supabase service role)",
      },
      { status: 503 }
    );
  }

  try {
    let kind: ProfileMediaKind | null = null;
    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      let body: unknown = null;
      try {
        body = await readBoundedJson(req, 8 * 1024);
      } catch (error) {
        if (error instanceof RequestBodyTooLargeError) throw error;
      }
      kind = parseKind(
        body && typeof body === "object"
          ? (body as { kind?: unknown }).kind
          : undefined
      );
    } else {
      const url = new URL(req.url);
      kind = parseKind(url.searchParams.get("kind"));
    }

    if (!kind) {
      return NextResponse.json(
        { ok: false, error: 'Invalid kind — expected "avatar" or "banner"' },
        { status: 400 }
      );
    }

    const profile = await loadProfileForUser(user.id, user.email);
    if (!profile) {
      return NextResponse.json({
        ok: true,
        kind,
        ...(kind === "avatar" ? { avatarUrl: null } : { bannerUrl: null }),
      });
    }

    const currentUrl = kind === "avatar" ? profile.avatarUrl : profile.bannerUrl;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
    const storagePath = storagePathFromPublicUrl(currentUrl, supabaseUrl);

    const now = new Date();
    const patch =
      kind === "avatar"
        ? { avatarUrl: null, updatedAt: now }
        : { bannerUrl: null, updatedAt: now };

    await db.update(profiles).set(patch).where(eq(profiles.id, profile.id));

    if (storagePath && isOwnedProfileMediaPath(user.id, storagePath)) {
      const { error: delErr } = await removeProfileMediaObject(admin, storagePath);
      if (delErr) {
        console.warn("[profile-media] failed to remove object:", delErr);
      }
    }

    return NextResponse.json({
      ok: true,
      kind,
      ...(kind === "avatar" ? { avatarUrl: null } : { bannerUrl: null }),
    });
  } catch (e) {
    if (e instanceof RequestBodyTooLargeError) {
      return NextResponse.json(
        { ok: false, error: "Request body is too large" },
        { status: 413 }
      );
    }
    return handleApiError(e, API_ERRORS.PROFILE_UPDATE);
  }
}
