"use client";

import { useCallback, useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import "react-easy-crop/react-easy-crop.css";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { getCroppedImageBlob, type ProfileMediaKind } from "@/lib/profile-media-client";

type ImageCropDialogProps = {
  open: boolean;
  kind: ProfileMediaKind;
  imageSrc: string | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (blob: Blob) => void | Promise<void>;
  confirming?: boolean;
};

const ASPECT: Record<ProfileMediaKind, number> = {
  avatar: 1,
  banner: 3,
};

const TITLES: Record<ProfileMediaKind, string> = {
  avatar: "Adjust profile photo",
  banner: "Adjust cover photo",
};

const DESCRIPTIONS: Record<ProfileMediaKind, string> = {
  avatar: "Drag to reposition and zoom. We’ll save a square crop.",
  banner: "Drag to reposition and zoom. We’ll save a wide cover crop.",
};

export function ImageCropDialog({
  open,
  kind,
  imageSrc,
  onOpenChange,
  onConfirm,
  confirming = false,
}: ImageCropDialogProps) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);

  // Reset the crop when the dialog opens or the image changes.
  const [shownFor, setShownFor] = useState<{ open: boolean; imageSrc: string | null } | null>(null);
  if (!shownFor || shownFor.open !== open || shownFor.imageSrc !== imageSrc) {
    setShownFor({ open, imageSrc });
    if (open) {
      setCrop({ x: 0, y: 0 });
      setZoom(1);
      setCroppedAreaPixels(null);
    }
  }

  const onCropComplete = useCallback((_area: Area, areaPixels: Area) => {
    setCroppedAreaPixels(areaPixels);
  }, []);

  const handleConfirm = async () => {
    if (!imageSrc || !croppedAreaPixels) return;
    const blob = await getCroppedImageBlob(imageSrc, croppedAreaPixels);
    await onConfirm(blob);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (confirming) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-lg gap-0 p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-3">
          <DialogTitle>{TITLES[kind]}</DialogTitle>
          <DialogDescription>{DESCRIPTIONS[kind]}</DialogDescription>
        </DialogHeader>

        <div className="relative mx-6 h-64 sm:h-72 overflow-hidden rounded-lg bg-muted">
          {imageSrc ? (
            <Cropper
              image={imageSrc}
              crop={crop}
              zoom={zoom}
              aspect={ASPECT[kind]}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={onCropComplete}
              showGrid={kind === "banner"}
            />
          ) : null}
        </div>

        <div className="px-6 py-4 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="crop-zoom" className="text-sm text-muted-foreground shrink-0">
              Zoom
            </Label>
            <input
              id="crop-zoom"
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              disabled={confirming || !imageSrc}
              className="w-full accent-primary"
              aria-valuemin={1}
              aria-valuemax={3}
              aria-valuenow={zoom}
            />
          </div>
        </div>

        <DialogFooter className="px-6 pb-6 gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={confirming}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={confirming || !croppedAreaPixels}
            loading={confirming}
            loadingText="Uploading..."
          >
            Save photo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
