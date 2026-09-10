"use client";

import { useState } from "react";
import { Expand, Package, Play } from "lucide-react";
import type { MediaItem } from "@/lib/validations/goods-service";
import MediaPreviewDialog from "@/app/catalogue/products-and-services/MediaPreviewDialog";

interface ProductGalleryProps {
  title: string;
  media: MediaItem[];
}

/**
 * The pictures for one item: one big, the rest as thumbnails beside it, and the
 * full-size viewer a click away.
 *
 * Hovering a thumbnail is enough to bring it forward, which is how a listing
 * usually behaves; clicking the big one opens the viewer.
 */
export default function ProductGallery({ title, media }: ProductGalleryProps) {
  const [active, setActive] = useState(0);
  const [previewAt, setPreviewAt] = useState<number | null>(null);

  const current = media[active] ?? media[0];

  if (!current) {
    return (
      <div className="grid aspect-square place-items-center rounded-xl border bg-gradient-to-br from-muted/50 to-muted/10">
        <span className="flex flex-col items-center gap-2 text-muted-foreground">
          <span className="grid h-16 w-16 place-items-center rounded-2xl border border-dashed bg-background/60">
            <Package className="h-7 w-7 opacity-60" aria-hidden />
          </span>
          <span className="text-xs font-semibold tracking-wide uppercase">
            No image
          </span>
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-col-reverse gap-3 sm:flex-row">
      {media.length > 1 && (
        <ul
          aria-label={`Pictures of ${title}`}
          className="flex gap-2 overflow-x-auto sm:flex-col sm:overflow-visible"
        >
          {media.map((item, index) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => setActive(index)}
                onMouseEnter={() => setActive(index)}
                aria-label={`Show ${item.name}`}
                aria-current={index === active}
                className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 bg-background transition-all hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                  index === active
                    ? "border-primary"
                    : "border-transparent opacity-65 hover:opacity-100"
                }`}
              >
                {item.kind === "video" ? (
                  <>
                    <video
                      src={item.dataUrl}
                      muted
                      playsInline
                      preload="metadata"
                      className="h-full w-full object-cover"
                    />
                    <span className="pointer-events-none absolute inset-0 grid place-items-center bg-foreground/35 text-background">
                      <Play className="h-3 w-3 fill-current" aria-hidden />
                    </span>
                  </>
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={item.dataUrl}
                    alt={item.name}
                    className="h-full w-full object-contain"
                  />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="relative min-w-0 flex-1">
        <button
          type="button"
          onClick={() => setPreviewAt(active)}
          aria-label={`Open ${title} full size`}
          className="group/media block aspect-square w-full cursor-zoom-in overflow-hidden rounded-xl border bg-muted/25 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {current.kind === "video" ? (
            <>
              <video
                src={current.dataUrl}
                muted
                playsInline
                preload="metadata"
                className="h-full w-full object-cover"
              />
              <span className="pointer-events-none absolute inset-0 grid place-items-center">
                <span className="grid h-14 w-14 place-items-center rounded-full bg-foreground/55 text-background backdrop-blur-sm">
                  <Play className="h-6 w-6 fill-current" aria-hidden />
                </span>
              </span>
            </>
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={current.dataUrl}
              alt={title}
              className="h-full w-full object-contain transition-transform duration-300 group-hover/media:scale-[1.04]"
            />
          )}

          <span className="pointer-events-none absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-lg bg-foreground/70 px-2 py-1 text-xs font-semibold text-background opacity-0 backdrop-blur-sm transition-opacity group-hover/media:opacity-100">
            <Expand className="h-3.5 w-3.5" aria-hidden />
            Full size
          </span>
        </button>
      </div>

      {previewAt !== null && (
        <MediaPreviewDialog
          title={title}
          media={media}
          index={previewAt}
          onIndexChange={setPreviewAt}
          onClose={() => setPreviewAt(null)}
        />
      )}
    </div>
  );
}
