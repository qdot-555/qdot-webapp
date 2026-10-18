"use client";

import { useState } from "react";
import { FileText } from "lucide-react";
import { formatRelativeTime } from "@/lib/format-relative-time";
import { richTextToPlain } from "@/lib/richtext/serialize";
import type { PreviewMode } from "@/lib/files/preview";
import { FilePreviewDialog } from "@/components/files/FilePreviewDialog";
import type { DescriptionHistoryEntry } from "./board-types";
import { AttachmentLink } from "./AttachmentLink";

const PREVIEW_LEN = 160;

type PreviewTarget = {
  fileName: string;
  downloadUrl: string;
  previewUrl: string;
  previewMode: Exclude<PreviewMode, "none">;
  storageProvider?: string;
  externalUrl?: string | null;
};

function TextSnippet({ label, text }: { label: string; text: string | null }) {
  const [open, setOpen] = useState(false);
  const raw = richTextToPlain(text);
  const needsTruncate = raw.length > PREVIEW_LEN;
  const shown = open || !needsTruncate ? raw : `${raw.slice(0, PREVIEW_LEN)}…`;

  return (
    <div className="mt-1 rounded border border-muted/80 bg-muted/20 px-2 py-1.5 text-xs">
      <span className="font-medium text-foreground/80">{label}</span>
      <p className="mt-0.5 whitespace-pre-wrap break-words text-muted-foreground">{shown || "—"}</p>
      {needsTruncate ? (
        <button
          type="button"
          className="mt-1 text-[11px] font-medium text-primary hover:underline"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "Show less" : "Show more"}
        </button>
      ) : null}
    </div>
  );
}

export function DescriptionHistoryRow({
  entry,
  isLast,
}: {
  readonly entry: DescriptionHistoryEntry;
  readonly isLast: boolean;
}) {
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  return (
    <div className="relative flex gap-3 pb-3">
      {!isLast && <div className="absolute bottom-0 left-[11px] top-6 w-px bg-border" />}
      <div className="relative z-10 mt-1 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-2 border-background bg-muted">
        <FileText className="h-3 w-3 text-muted-foreground" />
      </div>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Description</p>
        <p className="text-sm leading-snug">
          <span className="font-medium">
            {entry.editorIsExternal ? "Another organization" : entry.editorDisplayName ?? "Someone"}
          </span>
          {" updated the description"}
        </p>
        <TextSnippet label="Previous" text={entry.previousText} />
        <TextSnippet label="Updated" text={entry.nextText} />
        {entry.attachments?.length ? (
          <ul className="mt-1.5 space-y-1">
            {entry.attachments.map((att) => (
              <li key={att.id}>
                <AttachmentLink
                  fileName={att.fileName}
                  downloadUrl={att.downloadUrl}
                  contentType={att.contentType}
                  storageProvider={att.storageProvider}
                  externalUrl={att.externalUrl}
                  onPreview={setPreview}
                />
              </li>
            ))}
          </ul>
        ) : null}
        <p
          className="mt-0.5 text-xs text-muted-foreground"
          title={new Date(entry.createdAt).toLocaleString()}
        >
          {formatRelativeTime(entry.createdAt)}
        </p>
      </div>

      <FilePreviewDialog
        open={!!preview}
        onOpenChange={(o) => !o && setPreview(null)}
        fileName={preview?.fileName ?? ""}
        previewMode={preview?.previewMode ?? "none"}
        previewUrl={preview?.previewUrl ?? ""}
        downloadUrl={preview?.downloadUrl}
        storageProvider={preview?.storageProvider}
        externalUrl={preview?.externalUrl}
      />
    </div>
  );
}
