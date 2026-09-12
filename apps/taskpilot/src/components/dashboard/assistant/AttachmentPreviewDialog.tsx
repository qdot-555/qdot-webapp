"use client";

/**
 * The file you just attached, shown back to you.
 *
 * Its whole job is to answer "did I pick the right one?" before the question is
 * sent. So it opens straight from the chip, needs no request, and works for every
 * type the picker accepts — an image is drawn, a PDF is framed, text and CSV are
 * printed.
 *
 * The line under the title is the important part: this is read off the file on
 * your own device, and nothing has been uploaded. Showing a file back is exactly
 * the moment somebody might assume it has been filed somewhere, and it has not —
 * it is read once to answer one question and dropped.
 *
 * Separate from `FilePreviewDialog` in the files module, which previews a stored
 * file by URL and offers to download it. Neither of those applies here, and its
 * preview modes are also what decides which types the server may serve inline —
 * not a list to widen for a dialog that only ever renders bytes already in this
 * tab.
 */

import { useMemo } from "react";
import {
  decodeText,
  previewKind,
  toDataUrl,
  type Attachment,
} from "@/lib/help/attachments";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const FRAME = "max-h-[min(65vh,calc(100dvh-14rem))] w-full rounded-lg border";

export default function AttachmentPreviewDialog({
  file,
  onClose,
}: {
  /** The file to show, or null when nothing is being previewed. */
  file: Attachment | null;
  onClose: () => void;
}) {
  const kind = file ? previewKind(file.mimeType) : "text";
  const url = useMemo(() => (file ? toDataUrl(file) : ""), [file]);
  // Decoded once per file rather than per render: a 20,000-character slice is
  // cheap, but not on every keystroke behind the dialog.
  const decoded = useMemo(
    () => (file && kind === "text" ? decodeText(file.data) : null),
    [file, kind]
  );

  return (
    <Dialog open={!!file} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-3xl flex-col gap-3 sm:w-full">
        <DialogHeader>
          <DialogTitle className="truncate pr-6">{file?.name}</DialogTitle>
          <DialogDescription>
            Read from your device to show you here. Nothing has been uploaded or
            saved.
          </DialogDescription>
        </DialogHeader>

        {file && kind === "image" && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt={file.name}
            className={`${FRAME} bg-muted/30 object-contain`}
          />
        )}

        {file && kind === "pdf" && (
          <iframe
            title={file.name}
            src={url}
            // Scripts, and nothing else. Firefox renders PDFs with pdf.js, which
            // is JavaScript — `sandbox=""` left this frame blank there. The frame
            // is a `data:` URL, so it has an opaque origin: script inside it can
            // draw the PDF and cannot read this page, its storage or its cookies.
            // Everything else stays denied — no forms, no popups, no navigation.
            sandbox="allow-scripts"
            className={`${FRAME} h-[min(65vh,calc(100dvh-14rem))]`}
          />
        )}

        {file && kind === "text" && (
          decoded ? (
            <div className="min-h-0 flex-1 overflow-auto">
              <pre className="whitespace-pre-wrap break-words rounded-lg bg-muted/40 p-3 text-xs leading-relaxed">
                {decoded.text}
              </pre>
              {decoded.truncated && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Showing the first part of the file. The whole of it is still
                  what gets read when you ask.
                </p>
              )}
            </div>
          ) : (
            <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              This one does not read as text, so there is nothing to show here.
            </p>
          )
        )}
      </DialogContent>
    </Dialog>
  );
}
