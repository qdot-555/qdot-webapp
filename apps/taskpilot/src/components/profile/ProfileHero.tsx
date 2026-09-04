"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  Clock3,
  ImagePlus,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Progress } from "@/components/ui/progress";
import { ImageCropDialog } from "@/components/profile/ImageCropDialog";
import { API } from "@/lib/api-paths";
import { getInitials } from "@/lib/validations";
import type { IdentityVerificationSummary } from "@/lib/identity/types";
import type { ProfileMediaKind } from "@/lib/profile-media-client";
import { cn } from "@/lib/utils";

const ACCEPT_IMAGE =
  "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";

type ProfileHeroProps = {
  email: string;
  verifiedName: string;
  identityStatus: IdentityVerificationSummary["status"];
  completeness: number;
  avatarUrl: string;
  bannerUrl: string;
  disabled?: boolean;
  /** Stretch cover to the full content width (no side inset / rounded card). */
  fullBleed?: boolean;
  onAvatarChange: (url: string) => void;
  onBannerChange: (url: string) => void;
};

function verificationBadgeVariant(
  status: IdentityVerificationSummary["status"]
) {
  switch (status) {
    case "verified":
      return "default" as const;
    case "failed":
      return "destructive" as const;
    case "pending":
      return "secondary" as const;
    default:
      return "outline" as const;
  }
}

function verificationLabel(status: IdentityVerificationSummary["status"]) {
  switch (status) {
    case "verified":
      return "Verified";
    case "pending":
      return "Verifying";
    case "failed":
      return "Verification failed";
    default:
      return "Not verified";
  }
}

async function uploadProfileMedia(kind: ProfileMediaKind, blob: Blob) {
  const fd = new FormData();
  fd.set("kind", kind);
  fd.set("file", blob, `${kind}.jpg`);
  const res = await fetch(API.PROFILE_MEDIA, {
    method: "POST",
    body: fd,
    credentials: "same-origin",
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    avatarUrl?: string;
    bannerUrl?: string;
  } | null;
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || "Upload failed");
  }
  return data;
}

async function deleteProfileMedia(kind: ProfileMediaKind) {
  const res = await fetch(API.PROFILE_MEDIA, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind }),
    credentials: "same-origin",
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
  } | null;
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || "Could not remove image");
  }
}

export function ProfileHero({
  email,
  verifiedName,
  identityStatus,
  completeness,
  avatarUrl,
  bannerUrl,
  disabled = false,
  fullBleed = false,
  onAvatarChange,
  onBannerChange,
}: ProfileHeroProps) {
  const router = useRouter();
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  const [cropKind, setCropKind] = useState<ProfileMediaKind | null>(null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busyKind, setBusyKind] = useState<ProfileMediaKind | null>(null);

  const isVerified = identityStatus === "verified";
  const headerName =
    isVerified && verifiedName
      ? verifiedName
      : "Complete identity verification";

  const inputsDisabled = disabled || uploading || busyKind !== null;

  const revokeCropSrc = useCallback(() => {
    setCropSrc((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, []);

  const openFilePicker = (kind: ProfileMediaKind) => {
    if (inputsDisabled) return;
    if (kind === "avatar") {
      avatarInputRef.current?.click();
    } else {
      bannerInputRef.current?.click();
    }
  };

  const onFileSelected = (kind: ProfileMediaKind, file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose a JPEG, PNG, or WebP image");
      return;
    }
    const max = kind === "avatar" ? 8 * 1024 * 1024 : 12 * 1024 * 1024;
    if (file.size > max) {
      toast.error("Image is too large to edit — try a smaller file");
      return;
    }
    const nextSrc = URL.createObjectURL(file);
    setCropSrc((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextSrc;
    });
    setCropKind(kind);
  };

  const handleCropConfirm = async (blob: Blob) => {
    if (!cropKind) return;
    setUploading(true);
    setBusyKind(cropKind);
    try {
      const data = await uploadProfileMedia(cropKind, blob);
      if (cropKind === "avatar") {
        onAvatarChange(data.avatarUrl || "");
        toast.success("Profile photo updated");
      } else {
        onBannerChange(data.bannerUrl || "");
        toast.success("Cover photo updated");
      }
      revokeCropSrc();
      setCropKind(null);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
      setBusyKind(null);
    }
  };

  const handleRemove = async (kind: ProfileMediaKind) => {
    setBusyKind(kind);
    try {
      await deleteProfileMedia(kind);
      if (kind === "avatar") {
        onAvatarChange("");
        toast.success("Profile photo removed");
      } else {
        onBannerChange("");
        toast.success("Cover photo removed");
      }
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not remove image");
    } finally {
      setBusyKind(null);
    }
  };

  return (
    <>
      <input
        ref={bannerInputRef}
        type="file"
        accept={ACCEPT_IMAGE}
        className="sr-only"
        tabIndex={-1}
        disabled={inputsDisabled}
        aria-hidden
        onChange={(e) => {
          onFileSelected("banner", e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={avatarInputRef}
        type="file"
        accept={ACCEPT_IMAGE}
        className="sr-only"
        tabIndex={-1}
        disabled={inputsDisabled}
        aria-hidden
        onChange={(e) => {
          onFileSelected("avatar", e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      <section
        className={cn(
          "overflow-hidden bg-card/40",
          fullBleed
            ? "w-full border-y border-border/80"
            : "rounded-xl border border-border/80"
        )}
        aria-label="Profile overview"
      >
        <div
          className={cn(
            "group/banner relative w-full overflow-hidden",
            fullBleed ? "h-[128px] sm:h-[168px]" : "h-[72px] sm:h-[88px]",
            !bannerUrl &&
              "bg-gradient-to-br from-primary/25 via-primary/10 to-muted"
          )}
        >
          {bannerUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={bannerUrl}
              alt=""
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center gap-2 text-muted-foreground">
              <ImagePlus className="h-4 w-4" aria-hidden />
              <span className="text-xs font-medium">Cover photo</span>
            </div>
          )}

          <button
            type="button"
            disabled={inputsDisabled}
            onClick={() => openFilePicker("banner")}
            className={cn(
              "absolute inset-0 z-[1] flex flex-col items-center justify-center gap-1",
              "bg-black/45 text-white opacity-0 transition-opacity",
              "hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none",
              "group-hover/banner:opacity-100",
              "disabled:pointer-events-none disabled:opacity-0"
            )}
            aria-label={bannerUrl ? "Change cover photo" : "Add cover photo"}
          >
            <Camera className="h-5 w-5" aria-hidden />
            <span className="text-xs font-medium">
              {bannerUrl ? "Change cover" : "Add cover photo"}
            </span>
          </button>

          <div className="absolute right-2.5 top-2.5 z-[2]">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  disabled={inputsDisabled}
                  className="h-7 w-7 rounded-full border border-border/60 bg-background/90 shadow-sm backdrop-blur-sm hover:bg-background"
                  aria-label="Cover photo options"
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem
                  disabled={inputsDisabled}
                  onSelect={() => openFilePicker("banner")}
                >
                  <Upload className="h-4 w-4" aria-hidden />
                  {bannerUrl ? "Change cover" : "Add cover photo"}
                </DropdownMenuItem>
                {bannerUrl ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      disabled={inputsDisabled}
                      onSelect={() => void handleRemove("banner")}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                      Remove cover
                    </DropdownMenuItem>
                  </>
                ) : null}
                <DropdownMenuSeparator />
                <p className="px-2 py-1.5 text-xs text-muted-foreground">
                  Wide image · JPG/PNG/WebP · 5 MB
                </p>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {busyKind === "banner" ? (
            <div
              className="absolute inset-0 z-10 flex items-center justify-center bg-background/50"
              aria-busy
              aria-label="Updating cover photo"
            >
              <LoadingSpinner size="md" className="text-foreground" />
            </div>
          ) : null}
        </div>

        <div
          className={cn(
            "relative pb-3 pt-0 sm:pb-3.5",
            fullBleed
              ? "px-4 sm:px-6 lg:px-8 xl:px-10"
              : "px-4 sm:px-5"
          )}
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:gap-4">
            <div className="group/avatar relative z-10 -mt-7 shrink-0 self-start sm:-mt-8">
              <div className="relative">
                <Avatar className="h-14 w-14 border-[3px] border-background shadow-sm ring-1 ring-border/60 sm:h-16 sm:w-16">
                  {avatarUrl ? (
                    <AvatarImage src={avatarUrl} alt="Profile photo" />
                  ) : null}
                  <AvatarFallback className="bg-primary/10 text-sm text-primary">
                    {verifiedName ? (
                      getInitials(verifiedName)
                    ) : (
                      <User className="h-5 w-5" aria-hidden />
                    )}
                  </AvatarFallback>
                </Avatar>

                <button
                  type="button"
                  disabled={inputsDisabled}
                  onClick={() => openFilePicker("avatar")}
                  className={cn(
                    "absolute inset-0.5 z-[1] flex items-center justify-center rounded-full",
                    "bg-black/45 text-white opacity-0 transition-opacity",
                    "hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none",
                    "group-hover/avatar:opacity-100",
                    "disabled:pointer-events-none disabled:opacity-0"
                  )}
                  aria-label={
                    avatarUrl ? "Change profile photo" : "Add profile photo"
                  }
                >
                  <Camera className="h-4 w-4" aria-hidden />
                </button>

                <div className="absolute -bottom-0.5 -right-0.5 z-[2]">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        size="icon"
                        variant="secondary"
                        disabled={inputsDisabled}
                        className="h-7 w-7 rounded-full border-2 border-background bg-background shadow-sm hover:bg-muted"
                        aria-label="Profile photo options"
                      >
                        <Camera className="h-3.5 w-3.5" aria-hidden />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-52">
                      <DropdownMenuItem
                        disabled={inputsDisabled}
                        onSelect={() => openFilePicker("avatar")}
                      >
                        <Upload className="h-4 w-4" aria-hidden />
                        {avatarUrl ? "Change photo" : "Add photo"}
                      </DropdownMenuItem>
                      {avatarUrl ? (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            disabled={inputsDisabled}
                            onSelect={() => void handleRemove("avatar")}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden />
                            Remove photo
                          </DropdownMenuItem>
                        </>
                      ) : null}
                      <DropdownMenuSeparator />
                      <p className="px-2 py-1.5 text-xs text-muted-foreground">
                        Square crop · JPG/PNG/WebP · 2 MB
                      </p>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                {busyKind === "avatar" ? (
                  <div
                    className="absolute inset-0 z-20 flex items-center justify-center rounded-full bg-background/50"
                    aria-busy
                    aria-label="Updating profile photo"
                  >
                    <LoadingSpinner size="sm" className="text-foreground" />
                  </div>
                ) : null}
              </div>
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-end sm:justify-between sm:gap-6 sm:pb-0.5">
              <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  className={cn(
                    "truncate text-base font-semibold leading-tight",
                    !isVerified && "font-medium text-muted-foreground"
                  )}
                >
                  {headerName}
                </h3>
                <Badge
                  variant={verificationBadgeVariant(identityStatus)}
                  className="gap-1"
                >
                  {identityStatus === "verified" ? (
                    <ShieldCheck className="h-3 w-3" aria-hidden />
                  ) : identityStatus === "pending" ? (
                    <Clock3 className="h-3 w-3" aria-hidden />
                  ) : identityStatus === "failed" ? (
                    <ShieldAlert className="h-3 w-3" aria-hidden />
                  ) : (
                    <Lock className="h-3 w-3" aria-hidden />
                  )}
                  {verificationLabel(identityStatus)}
                </Badge>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <p className="min-w-0 truncate">{email || "—"}</p>
                {!isVerified ? (
                  <p className="text-xs">
                    Verify PAN in About to confirm your legal name.
                  </p>
                ) : null}
              </div>
              </div>

              <div className="flex w-full max-w-md items-center gap-2.5 sm:w-64 lg:w-80">
                <Progress
                  value={completeness}
                  className="h-1.5 flex-1"
                  aria-label="Profile completeness"
                />
                <span className="shrink-0 tabular-nums text-xs text-muted-foreground">
                  {completeness}% complete
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <ImageCropDialog
        open={Boolean(cropKind && cropSrc)}
        kind={cropKind ?? "avatar"}
        imageSrc={cropSrc}
        confirming={uploading}
        onOpenChange={(open) => {
          if (!open && !uploading) {
            revokeCropSrc();
            setCropKind(null);
          }
        }}
        onConfirm={handleCropConfirm}
      />
    </>
  );
}
