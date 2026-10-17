"use client";

import { useRef, useState } from "react";
import { Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SIGNATURE_TYPES, SIGNATURE_TYPE_MESSAGE } from "@/lib/billing/settings";

/** Under the 200,000 characters billing settings allow, with room to spare. */
const MAX_DATA_URL = 190_000;

/** Sizes and formats to try, best first, until one fits. */
const ATTEMPTS: { w: number; h: number; type: "image/png" | "image/jpeg" }[] = [
  { w: 480, h: 160, type: "image/png" },
  { w: 360, h: 120, type: "image/png" },
  { w: 480, h: 160, type: "image/jpeg" },
  { w: 360, h: 120, type: "image/jpeg" },
  { w: 240, h: 80, type: "image/jpeg" },
];

/** Paper photographed in daylight is rarely pure white; make it so, which compresses far better. */
function whitenPaper(g: CanvasRenderingContext2D, w: number, h: number) {
  const image = g.getImageData(0, 0, w, h);
  const px = image.data;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i] > 215 && px[i + 1] > 215 && px[i + 2] > 215) {
      px[i] = px[i + 1] = px[i + 2] = 255;
    }
  }
  g.putImageData(image, 0, 0);
}

function draw(img: HTMLImageElement, maxW: number, maxH: number, type: string) {
  const scale = Math.min(1, maxW / img.width, maxH / img.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const g = canvas.getContext("2d");
  if (!g) throw new Error("Could not read the image");
  // JPEG has no transparency, so a transparent PNG would turn black without this.
  if (type === "image/jpeg") {
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, canvas.width, canvas.height);
  }
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  try {
    whitenPaper(g, canvas.width, canvas.height);
  } catch {
    // Some browsers refuse to read pixels back; the image is still usable.
  }
  return canvas.toDataURL(type, 0.85);
}

/**
 * Read an image and shrink it to signature size, as a data URL. Kept small
 * because it is stored in the settings and sent with every document: if the
 * PNG is too big it is tried smaller, then as a JPEG.
 */
function toSignatureDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      try {
        for (const a of ATTEMPTS) {
          const dataUrl = draw(img, a.w, a.h, a.type);
          if (dataUrl.length <= MAX_DATA_URL) return resolve(dataUrl);
        }
        reject(new Error("That image is too detailed to use. Try a plain photo of the signature on white paper."));
      } catch (e) {
        reject(e instanceof Error ? e : new Error("Could not read the image"));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file is not an image we can read"));
    };
    img.src = url;
  });
}

export function SignatureField({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (dataUrl: string) => void;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const pick = async (file: File | undefined) => {
    setError(null);
    if (!file) return;
    // A WebP is accepted too; it is redrawn below as a PNG or JPEG, like any other.
    if (!SIGNATURE_TYPES.test(file.type)) return setError(`${SIGNATURE_TYPE_MESSAGE}.`);
    if (file.size > 5 * 1024 * 1024) return setError("Use an image under 5 MB.");
    try {
      onChange(await toSignatureDataUrl(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the image");
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex h-24 w-64 items-center justify-center rounded-lg border border-dashed bg-white p-2">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="Signature" className="max-h-full max-w-full object-contain" />
        ) : (
          <span className="text-xs text-muted-foreground">No signature</span>
        )}
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => input.current?.click()}>
          <Upload className="mr-1.5 h-4 w-4" /> {value ? "Replace" : "Upload"}
        </Button>
        {value && (
          <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => onChange("")}>
            <Trash2 className="mr-1.5 h-4 w-4" /> Remove
          </Button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
