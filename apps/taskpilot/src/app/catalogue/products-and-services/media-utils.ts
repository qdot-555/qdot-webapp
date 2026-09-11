/**
 * Client-side media helpers for Products & Services item attachments.
 *
 * Attachments are persisted as data URLs in localStorage, which allows roughly
 * 5MB per origin for the whole table. Images are therefore downscaled and
 * re-encoded before storing; videos cannot be re-encoded in the browser, so
 * they are accepted verbatim under a much tighter size cap.
 */

import type { GoodsServiceRecord, MediaItem } from "@/lib/validations/goods-service";

/** Reject images this large outright, before decoding. */
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

/** Videos are stored as-is, so the cap has to stay close to the storage budget. */
export const MAX_VIDEO_BYTES = 2 * 1024 * 1024;

/** Attachments allowed per item. */
export const MAX_FILES = 10;

export const ACCEPTED_TYPES = "image/*,video/*";

/** Longest edge of a stored image, in pixels. */
const MAX_EDGE = 800;

/** JPEG quality used when re-encoding. */
const QUALITY = 0.82;

function mb(bytes: number) {
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10}MB`;
}

function generateId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read the file"));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That file is not a readable image"));
    img.src = src;
  });
}

/**
 * Read `file`, downscale so its longest edge is at most MAX_EDGE, and return a
 * data URL. Transparent sources keep PNG; everything else becomes JPEG.
 */
async function toStorableImageDataUrl(file: File): Promise<string> {
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error(`Images must be under ${mb(MAX_IMAGE_BYTES)}`);
  }

  const original = await readAsDataUrl(file);
  const img = await loadImage(original);

  const { naturalWidth: w, naturalHeight: h } = img;
  if (!w || !h) throw new Error("That file is not a readable image");

  const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
  const width = Math.max(1, Math.round(w * scale));
  const height = Math.max(1, Math.round(h * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) return original;

  const keepAlpha = file.type === "image/png" || file.type === "image/webp";
  if (!keepAlpha) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(img, 0, 0, width, height);

  const encoded = keepAlpha
    ? canvas.toDataURL("image/png")
    : canvas.toDataURL("image/jpeg", QUALITY);

  // Re-encoding can inflate small images; keep whichever is smaller.
  return encoded.length < original.length ? encoded : original;
}

/**
 * Turn a picked file into a storable media item. Throws with a
 * user-presentable message when the file is the wrong type or too large.
 */
export async function toMediaItem(file: File): Promise<MediaItem> {
  const isVideo = file.type.startsWith("video/");
  const isImage = file.type.startsWith("image/");

  if (!isVideo && !isImage) {
    throw new Error(`“${file.name}” is not an image or video`);
  }

  if (isVideo && file.size > MAX_VIDEO_BYTES) {
    throw new Error(
      `“${file.name}” is ${mb(file.size)} — videos must be under ${mb(MAX_VIDEO_BYTES)}`
    );
  }

  return {
    id: generateId(),
    kind: isVideo ? "video" : "image",
    name: file.name,
    dataUrl: isVideo ? await readAsDataUrl(file) : await toStorableImageDataUrl(file),
  };
}

/**
 * Attachments for a record, folding in the single `imageDataUrl` used by
 * records saved before multi-media support.
 */
export function mediaOf(record: GoodsServiceRecord): MediaItem[] {
  if (record.media?.length) return record.media;
  if (record.imageDataUrl) {
    return [
      {
        id: `${record.id}-legacy`,
        kind: "image",
        name: record.item,
        dataUrl: record.imageDataUrl,
      },
    ];
  }
  return [];
}
