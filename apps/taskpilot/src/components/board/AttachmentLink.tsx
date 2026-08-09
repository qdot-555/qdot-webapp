/**
 * Shared attachment link row with optional in-app preview and Google Drive affordance.
 */
"use client";

import type { MouseEvent } from "react";
import { Cloud, FileText, ImageIcon, Paperclip } from "lucide-react";
import { previewModeForContentType, type PreviewMode } from "@/lib/files/preview";
import { isSafeDriveExternalUrl } from "@/lib/storage/policy";

export type AttachmentLinkProps = {
  fileName: string;
  downloadUrl: string;
  contentType?: string | null;
  storageProvider?: string;
  externalUrl?: string | null;
  /** When provided and the file is previewable, primary click opens preview instead of download. */
  onPreview?: (payload: {
    fileName: string;
    downloadUrl: string;
    previewUrl: string;
    previewMode: Exclude<PreviewMode, "none">;
    storageProvider?: string;
    externalUrl?: string | null;
  }) => void;
};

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
  const safeDriveUrl =
    isDrive && externalUrl && isSafeDriveExternalUrl(externalUrl) ? externalUrl : null;

  const TypeIcon =
    previewMode === "image" ? ImageIcon : previewMode === "pdf" ? FileText : isDrive ? Cloud : Paperclip;

  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!onPreview || previewMode === "none") return;
    e.preventDefault();
    onPreview({
      fileName,
      downloadUrl,
      previewUrl: `${downloadUrl}${downloadUrl.includes("?") ? "&" : "?"}inline=1`,
      previewMode,
      storageProvider,
      externalUrl: safeDriveUrl,
    });
  };

  return (
    <span className="inline-flex max-w-full items-center gap-2">
      <a
        href={downloadUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={handleClick}
        className="inline-flex max-w-full items-center gap-1.5 text-sm text-primary underline-offset-2 hover:underline"
        aria-label={canPreview ? `Preview ${fileName}` : `Download ${fileName}`}
      >
        <TypeIcon className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{fileName}</span>
      </a>
      {safeDriveUrl ? (
        <a
          href={safeDriveUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 text-xs text-muted-foreground underline-offset-2 hover:underline"
        >
          Open in Drive
        </a>
      ) : null}
    </span>
  );
}
