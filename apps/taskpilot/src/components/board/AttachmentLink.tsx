/**
 * Shared attachment link row with optional Google Drive affordance.
 */
"use client";

import { Cloud, Paperclip } from "lucide-react";

export type AttachmentLinkProps = {
  fileName: string;
  downloadUrl: string;
  storageProvider?: string;
  externalUrl?: string | null;
};

export function AttachmentLink({
  fileName,
  downloadUrl,
  storageProvider,
  externalUrl,
}: AttachmentLinkProps) {
  const isDrive = storageProvider === "google_drive";
  return (
    <span className="inline-flex max-w-full items-center gap-2">
      <a
        href={downloadUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex max-w-full items-center gap-1.5 text-sm text-primary underline-offset-2 hover:underline"
      >
        {isDrive ? <Cloud className="h-3.5 w-3.5 shrink-0" /> : <Paperclip className="h-3.5 w-3.5 shrink-0" />}
        <span className="truncate">{fileName}</span>
      </a>
      {isDrive && externalUrl && (
        <a
          href={externalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 text-xs text-muted-foreground underline-offset-2 hover:underline"
        >
          Open in Drive
        </a>
      )}
    </span>
  );
}
