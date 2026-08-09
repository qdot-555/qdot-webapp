/**
 * Shared attachment row with compact thumbnail preview and Google Drive affordance.
 * Thumbnail click enlarges via onPreview; filename downloads when not previewable.
 */
"use client";

import { useState } from "react";
import { Cloud, FileText, ImageIcon, Paperclip } from "lucide-react";
import { previewModeForContentType, type PreviewMode } from "@/lib/files/preview";
import { isSafeDriveExternalUrl } from "@/lib/storage/policy";
import { cn } from "@/lib/utils";

export type AttachmentPreviewPayload = {
  fileName: string;
  downloadUrl: string;
  previewUrl: string;
  previewMode: Exclude<PreviewMode, "none">;
  storageProvider?: string;
  externalUrl?: string | null;
};

export type AttachmentLinkProps = {
  fileName: string;
  downloadUrl: string;
  contentType?: string | null;
  storageProvider?: string;
  externalUrl?: string | null;
  /** When provided and the file is previewable, thumbnail click enlarges in a dialog. */
  onPreview?: (payload: AttachmentPreviewPayload) => void;
};

function previewUrlFor(downloadUrl: string) {
  return `${downloadUrl}${downloadUrl.includes("?") ? "&" : "?"}inline=1`;
}

export function AttachmentLink({
  fileName,
  downloadUrl,
  contentType,
  storageProvider,
  externalUrl,
  onPreview,
}: AttachmentLinkProps) {
  const isDrive = storageProvider === "google_drive";
  const previewMode = previewModeForContentType(contentType);
  const canPreview = previewMode !== "none" && typeof onPreview === "function";
  const previewUrl = canPreview ? previewUrlFor(downloadUrl) : null;
  const safeDriveUrl =
    isDrive && externalUrl && isSafeDriveExternalUrl(externalUrl) ? externalUrl : null;

  const TypeIcon =
    previewMode === "image" ? ImageIcon : previewMode === "pdf" ? FileText : isDrive ? Cloud : Paperclip;

  const openPreview = () => {
    if (!onPreview || previewMode === "none" || !previewUrl) return;
    onPreview({
      fileName,
      downloadUrl,
      previewUrl,
      previewMode,
      storageProvider,
      externalUrl: safeDriveUrl,
    });
  };

  return (
    <span className="inline-flex max-w-full items-center gap-2">
      {canPreview && previewUrl ? (
        <AttachmentThumb
          fileName={fileName}
          previewMode={previewMode}
          previewUrl={previewUrl}
          onEnlarge={openPreview}
        />
      ) : (
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded border bg-background text-muted-foreground"
          aria-hidden
        >
          <TypeIcon className="h-3.5 w-3.5" />
        </span>
      )}

      <span className="flex min-w-0 flex-col gap-0.5">
        {canPreview ? (
          <button
            type="button"
            onClick={openPreview}
            className="truncate text-left text-sm text-primary underline-offset-2 hover:underline"
            aria-label={`Enlarge preview of ${fileName}`}
          >
            {fileName}
          </button>
        ) : (
          <a
            href={downloadUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="truncate text-sm text-primary underline-offset-2 hover:underline"
            aria-label={`Download ${fileName}`}
          >
            {fileName}
          </a>
        )}
        {safeDriveUrl ? (
          <a
            href={safeDriveUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-fit text-xs text-muted-foreground underline-offset-2 hover:underline"
          >
            Open in Drive
          </a>
        ) : null}
      </span>
    </span>
  );
}

function AttachmentThumb({
  fileName,
  previewMode,
  previewUrl,
  onEnlarge,
}: {
  fileName: string;
  previewMode: Exclude<PreviewMode, "none">;
  previewUrl: string;
  onEnlarge: () => void;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <button
      type="button"
      onClick={onEnlarge}
      className={cn(
        "group relative h-9 w-9 shrink-0 overflow-hidden rounded border bg-background",
        "ring-offset-background transition hover:ring-2 hover:ring-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      )}
      aria-label={`Enlarge preview of ${fileName}`}
      title="Click to enlarge"
    >
      {previewMode === "image" && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={previewUrl}
          alt=""
          className="h-full w-full object-cover"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="flex h-full w-full flex-col items-center justify-center gap-0.5 bg-muted/50 text-muted-foreground">
          {previewMode === "pdf" ? (
            <>
              <FileText className="h-3.5 w-3.5" />
              <span className="text-[8px] font-semibold uppercase leading-none">PDF</span>
            </>
          ) : (
            <ImageIcon className="h-3.5 w-3.5" />
          )}
        </span>
      )}
    </button>
  );
}
