"use client";

import { ChevronLeft, ChevronRight, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { MediaItem } from "@/lib/validations/goods-service";

interface MediaPreviewDialogProps {
  title: string;
  media: MediaItem[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}

/** Full-size viewer for one item's attachments, with arrows and thumbnails. */
export default function MediaPreviewDialog({
  title,
  media,
  index,
  onIndexChange,
  onClose,
}: MediaPreviewDialogProps) {
  const current = media[index] ?? null;
  const step = (delta: number) =>
    onIndexChange((index + delta + media.length) % media.length);

  return (
    <Dialog open={!!current} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className="sm:max-w-2xl"
        onKeyDown={(e) => {
          if (media.length < 2) return;
          if (e.key === "ArrowRight") {
            e.preventDefault();
            step(1);
          } else if (e.key === "ArrowLeft") {
            e.preventDefault();
            step(-1);
          }
        }}
      >
        <DialogHeader>
          <DialogTitle className="font-display truncate pr-6 font-bold">
            {title}
            {media.length > 1 && (
              <span className="ml-2 text-sm font-medium text-muted-foreground tabular-nums">
                {index + 1} / {media.length}
              </span>
            )}
          </DialogTitle>
        </DialogHeader>

        {current && (
          <div className="space-y-3">
            <div className="relative grid max-h-[70vh] place-items-center overflow-auto rounded-lg border bg-muted/40 p-3">
              {current.kind === "video" ? (
                <video
                  key={current.id}
                  src={current.dataUrl}
                  controls
                  autoPlay
                  playsInline
                  className="max-h-[65vh] w-auto max-w-full rounded"
                />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={current.dataUrl}
                  alt={current.name}
                  className="max-h-[65vh] w-auto max-w-full rounded object-contain"
                />
              )}

              {media.length > 1 && (
                <>
                  <Button
                    variant="secondary"
                    size="icon"
                    onClick={() => step(-1)}
                    aria-label="Previous file"
                    className="absolute top-1/2 left-2 -translate-y-1/2 rounded-full shadow-elevation-2"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="secondary"
                    size="icon"
                    onClick={() => step(1)}
                    aria-label="Next file"
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full shadow-elevation-2"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </>
              )}
            </div>

            {media.length > 1 && (
              <div className="flex flex-wrap justify-center gap-2">
                {media.map((m, i) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onIndexChange(i)}
                    title={m.name}
                    aria-label={`Show ${m.name}`}
                    aria-current={i === index}
                    className={`relative h-12 w-12 overflow-hidden rounded-md border-2 bg-background transition-all hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                      i === index
                        ? "border-primary"
                        : "border-transparent opacity-60 hover:opacity-100"
                    }`}
                  >
                    {m.kind === "video" ? (
                      <>
                        <video
                          src={m.dataUrl}
                          muted
                          playsInline
                          preload="metadata"
                          className="h-full w-full object-cover"
                        />
                        <span className="pointer-events-none absolute inset-0 grid place-items-center bg-foreground/35 text-background">
                          <Play className="h-3 w-3 fill-current" />
                        </span>
                      </>
                    ) : (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={m.dataUrl}
                        alt={m.name}
                        className="h-full w-full object-contain"
                      />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
