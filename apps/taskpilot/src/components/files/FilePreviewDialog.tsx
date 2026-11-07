"use client";

import { useEffect, useState } from "react";
import { Download, ExternalLink } from "lucide-react";
import type { PreviewMode } from "@/lib/files/preview";
import { isSafeDriveExternalUrl } from "@/lib/storage/policy";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export type FilePreviewDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fileName: string;
  previewMode: PreviewMode;
  previewUrl: string;
  downloadUrl?: string;
  storageProvider?: string;
  externalUrl?: string | null;
};

export function FilePreviewDialog({
  open,
  onOpenChange,
  fileName,
  previewMode,
  previewUrl,
  downloadUrl,
  storageProvider,
  externalUrl,
}: FilePreviewDialogProps) {
  const [mediaState, setMediaState] = useState<"loading" | "ready" | "error">("loading");

  // Reset media state during render when the dialog opens or the previewed file changes.
  const [shownFor, setShownFor] = useState({ open: false, previewUrl, previewMode });
  if (
    shownFor.open !== open ||
    shownFor.previewUrl !== previewUrl ||
    shownFor.previewMode !== previewMode
  ) {
    setShownFor({ open, previewUrl, previewMode });
    if (open) setMediaState(previewMode === "none" ? "error" : "loading");
  }

  useEffect(() => {
    // PDFs / iframes do not always emit reliable load/error events.
    if (!open || previewMode !== "pdf") return;
    const t = window.setTimeout(() => {
      setMediaState((s) => (s === "loading" ? "ready" : s));
    }, 1200);
    return () => window.clearTimeout(t);
  }, [open, previewUrl, previewMode]);

  const showDrive =
    storageProvider === "google_drive" &&
    !!externalUrl &&
    isSafeDriveExternalUrl(externalUrl);

  const mediaClass =
    "max-h-[min(70vh,calc(100dvh-12rem))] w-full sm:max-h-[70vh]";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "flex max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-4xl flex-col gap-3",
          "sm:w-full"
        )}
      >
        <DialogHeader>
          <DialogTitle className="truncate pr-6">{fileName}</DialogTitle>
        </DialogHeader>

        <div className="relative min-h-[12rem] flex-1 overflow-hidden">
          {open && previewMode === "image" ? (
            <>
              {mediaState === "loading" ? (
                <Skeleton className={cn(mediaClass, "absolute inset-0 h-[40vh]")} />
              ) : null}
              {mediaState === "error" ? (
                <PreviewError downloadUrl={downloadUrl} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={previewUrl}
                  src={previewUrl}
                  alt={fileName}
                  className={cn(
                    mediaClass,
                    "object-contain",
                    mediaState !== "ready" && "invisible absolute"
                  )}
                  onLoad={() => setMediaState("ready")}
                  onError={() => setMediaState("error")}
                />
              )}
            </>
          ) : null}

          {open && previewMode === "pdf" ? (
            mediaState === "error" ? (
              <PreviewError downloadUrl={downloadUrl} />
            ) : (
              <>
                {mediaState === "loading" ? (
                  <Skeleton className={cn(mediaClass, "pointer-events-none absolute inset-0 z-10 h-[50vh]")} />
                ) : null}
                <iframe
                  key={previewUrl}
                  title={fileName}
                  src={previewUrl}
                  className={cn(
                    mediaClass,
                    "h-[min(70vh,calc(100dvh-12rem))] rounded border sm:h-[70vh]"
                  )}
                  sandbox=""
                  onLoad={() => setMediaState("ready")}
                  onError={() => setMediaState("error")}
                />
              </>
            )
          ) : null}

          {open && previewMode === "none" ? <PreviewError downloadUrl={downloadUrl} /> : null}
        </div>

        {(downloadUrl || showDrive) && (
          <DialogFooter className="flex-row flex-wrap justify-end gap-2 sm:gap-2">
            {downloadUrl ? (
              <Button variant="outline" size="sm" asChild>
                <a href={downloadUrl} target="_blank" rel="noopener noreferrer">
                  <Download className="mr-1.5 h-3.5 w-3.5" />
                  Download
                </a>
              </Button>
            ) : null}
            {showDrive ? (
              <Button variant="outline" size="sm" asChild>
                <a href={externalUrl!} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                  Open in Drive
                </a>
              </Button>
            ) : null}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

function PreviewError({ downloadUrl }: { downloadUrl?: string }) {
  return (
    <div className="flex h-[40vh] flex-col items-center justify-center gap-3 rounded border bg-muted/30 px-4 text-center">
      <p className="text-sm text-muted-foreground">Could not load preview.</p>
      {downloadUrl ? (
        <Button variant="secondary" size="sm" asChild>
          <a href={downloadUrl} target="_blank" rel="noopener noreferrer">
            <Download className="mr-1.5 h-3.5 w-3.5" />
            Download instead
          </a>
        </Button>
      ) : null}
    </div>
  );
}
