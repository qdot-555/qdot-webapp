"use client";

import { useRef, useState } from "react";
import { Play, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import type { MediaItem } from "@/lib/validations/goods-service";
import { ACCEPTED_TYPES, MAX_FILES, toMediaItem } from "./media-utils";

interface MediaFieldProps {
  /** Drives the label and placeholder wording. */
  type: "product" | "service";
  media: MediaItem[];
  onChange: (media: MediaItem[]) => void;
  /** Reading files blocks submit, so the parent owns this flag. */
  processing: boolean;
  onProcessingChange: (processing: boolean) => void;
}

/** Square upload tile plus thumbnails for the item's images and videos. */
export default function MediaField({
  type,
  media,
  onChange,
  processing,
  onProcessingChange,
}: MediaFieldProps) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const full = media.length >= MAX_FILES;

  /** Read every picked file, keeping the ones that convert successfully. */
  const handleFiles = async (files: File[]) => {
    const room = MAX_FILES - media.length;
    if (room <= 0) {
      toast.error(`Up to ${MAX_FILES} files per item`);
      return;
    }
    if (files.length > room) {
      toast.error(`Only the first ${room} of ${files.length} files were added`);
    }

    onProcessingChange(true);
    const added: MediaItem[] = [];
    for (const file of files.slice(0, room)) {
      try {
        added.push(await toMediaItem(file));
      } catch (e) {
        toast.error(e instanceof Error ? e.message : `Could not read “${file.name}”`);
      }
    }
    onProcessingChange(false);

    if (added.length) onChange([...media, ...added]);
  };

  return (
    <div className="space-y-2 sm:col-span-2">
      {/* One text node: `Label` is a flex container, so a space between an
          expression and adjacent text is dropped ("ProductImages & Videos"). */}
      <Label htmlFor="media">
        {`${type === "service" ? "Service" : "Product"} Images & Videos`}
      </Label>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            if (!full && !processing) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (full || processing) return;
            const files = Array.from(e.dataTransfer.files);
            if (files.length) handleFiles(files);
          }}
          disabled={processing || full}
          className={`flex h-24 w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60 ${
            dragging
              ? "border-primary bg-primary/10"
              : "bg-muted/40 hover:border-primary/50 hover:bg-muted"
          }`}
        >
          {processing ? <LoadingSpinner size="sm" /> : <Plus className="h-5 w-5" />}
          {processing ? "Reading…" : "Upload"}
        </button>

        {media.map((m) => (
          <div
            key={m.id}
            title={m.name}
            className="group/media relative h-24 w-24 overflow-hidden rounded-lg border bg-muted/40"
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
                <span className="pointer-events-none absolute inset-0 grid place-items-center bg-foreground/30 text-background">
                  <Play className="h-4 w-4 fill-current" />
                </span>
              </>
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={m.dataUrl}
                alt={m.name}
                className="h-full w-full object-cover"
              />
            )}
            <button
              type="button"
              onClick={() => onChange(media.filter((x) => x.id !== m.id))}
              className="absolute top-1 right-1 grid h-5 w-5 place-items-center rounded-full bg-foreground/65 text-background opacity-0 transition-all group-hover/media:opacity-100 hover:bg-destructive focus-visible:opacity-100"
              aria-label={`Remove ${m.name}`}
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ))}
      </div>

      <input
        ref={inputRef}
        id="media"
        type="file"
        multiple
        accept={ACCEPTED_TYPES}
        disabled={processing || full}
        className="sr-only"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          // Clear the input so re-picking the same file still fires change.
          e.target.value = "";
          if (files.length) handleFiles(files);
        }}
      />
    </div>
  );
}
