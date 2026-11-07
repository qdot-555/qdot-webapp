"use client";

import { useRef, useState } from "react";
import { Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SIGNATURE_TYPES, SIGNATURE_TYPE_MESSAGE } from "@/lib/billing/settings";

/** Under the 200,000 characters billing settings allow, with room to spare. */
const MAX_DATA_URL = 190_000;

type Attempt = { w: number; h: number; type: "image/png" | "image/jpeg" };

/** How each kind of image is shrunk: sizes and formats to try, best first, until one fits. */
const KINDS = {
  signature: {
    attempts: [
      { w: 480, h: 160, type: "image/png" },
      { w: 360, h: 120, type: "image/png" },
      { w: 480, h: 160, type: "image/jpeg" },
      { w: 360, h: 120, type: "image/jpeg" },
      { w: 240, h: 80, type: "image/jpeg" },
    ] as Attempt[],
    // Paper photographed in daylight is rarely pure white.
    whiten: true,
    maxLength: MAX_DATA_URL,
    box: "h-24 w-64",
    empty: "No signature",
    alt: "Signature",
    tooDetailed: "That image is too detailed to use. Try a plain photo of the signature on white paper.",
  },
  logo: {
    // PNG first, so a transparent logo stays transparent. The logo prints at
    // most ~28mm wide, so 320px is still ~290dpi; smaller keeps the copy each
    // issued document stores of it small.
    attempts: [
      { w: 320, h: 320, type: "image/png" },
      { w: 240, h: 240, type: "image/png" },
      { w: 320, h: 320, type: "image/jpeg" },
      { w: 240, h: 240, type: "image/jpeg" },
    ] as Attempt[],
    // Every issued document keeps its own copy, so the logo gets a tighter budget.
    maxLength: 80_000,
    whiten: false,
    box: "h-28 w-28",
    empty: "No logo",
    alt: "Logo",
    tooDetailed: "That image is too detailed to use. Try a simpler logo file, such as a PNG.",
  },
} as const;

type Kind = keyof typeof KINDS;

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

function draw(img: HTMLImageElement, a: Attempt, whiten: boolean) {
  const scale = Math.min(1, a.w / img.width, a.h / img.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const g = canvas.getContext("2d");
  if (!g) throw new Error("Could not read the image");
  // JPEG has no transparency, so a transparent PNG would turn black without this.
  if (a.type === "image/jpeg") {
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, canvas.width, canvas.height);
  }
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  if (whiten) {
    try {
      whitenPaper(g, canvas.width, canvas.height);
    } catch {
      // Some browsers refuse to read pixels back; the image is still usable.
    }
  }
  return canvas.toDataURL(a.type, 0.85);
}

/**
 * Read an image and shrink it, as a data URL. Kept small because it is stored
 * in the settings and sent with every document: if the PNG is too big it is
 * tried smaller, then as a JPEG.
 */
function toDataUrl(file: File, kind: Kind): Promise<string> {
  const spec = KINDS[kind];
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      try {
        for (const a of spec.attempts) {
          const dataUrl = draw(img, a, spec.whiten);
          if (dataUrl.length <= spec.maxLength) return resolve(dataUrl);
        }
        reject(new Error(spec.tooDetailed));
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

function ImageField({
  kind,
  value,
  onChange,
  disabled,
  fallback,
}: {
  kind: Kind;
  value: string;
  onChange: (dataUrl: string) => void;
  disabled?: boolean;
  /** Shown faintly when nothing is uploaded but something else will print instead. */
  fallback?: string | null;
}) {
  const spec = KINDS[kind];
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const pick = async (file: File | undefined) => {
    setError(null);
    if (!file) return;
    // WebP and AVIF are accepted too; every image is redrawn below as a PNG or JPEG.
    if (!SIGNATURE_TYPES.test(file.type) && file.type !== "image/avif") {
      return setError(`${SIGNATURE_TYPE_MESSAGE.replace(" or WebP", ", WebP or AVIF")}.`);
    }
    if (file.size > 5 * 1024 * 1024) return setError("Use an image under 5 MB.");
    try {
      onChange(await toDataUrl(file, kind));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the image");
    }
  };

  const shown = value || fallback || "";
  return (
    <div className="space-y-2">
      <div className={`flex ${spec.box} items-center justify-center rounded-lg border border-dashed bg-white p-2`}>
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={shown}
            alt={spec.alt}
            className={`max-h-full max-w-full object-contain ${value ? "" : "opacity-60"}`}
          />
        ) : (
          <span className="text-xs text-muted-foreground">{spec.empty}</span>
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
        accept="image/png,image/jpeg,image/webp,image/avif"
        className="hidden"
        aria-label={`Upload ${spec.alt.toLowerCase()}`}
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

export function SignatureField(props: { value: string; onChange: (dataUrl: string) => void; disabled?: boolean }) {
  return <ImageField kind="signature" {...props} />;
}

export function LogoField(props: {
  value: string;
  onChange: (dataUrl: string) => void;
  disabled?: boolean;
  fallback?: string | null;
}) {
  return <ImageField kind="logo" {...props} />;
}
