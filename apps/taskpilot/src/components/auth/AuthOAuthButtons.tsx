"use client";

import { FcGoogle } from "react-icons/fc";
import { BsMicrosoft } from "react-icons/bs";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

type OAuthProvider = "google" | "microsoft";

export function AuthOAuthButtons({
  onGoogleClick,
  onMicrosoftClick,
  disabled,
  oauthLoading,
}: {
  onGoogleClick: () => void;
  onMicrosoftClick: () => void;
  disabled?: boolean;
  oauthLoading?: OAuthProvider | null;
}) {
  const isDisabled = disabled || oauthLoading !== null;

  return (
    <div className="mb-6 flex flex-col gap-2">
      <Button
        type="button"
        variant="outline"
        onClick={onGoogleClick}
        disabled={isDisabled}
        className="h-11 w-full justify-start gap-3 font-normal"
      >
        {oauthLoading === "google" ? (
          <Loader2 className="h-5 w-5 shrink-0 animate-spin text-muted-foreground" />
        ) : (
          <FcGoogle className="h-5 w-5 shrink-0" aria-hidden />
        )}
        Continue with Google
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={onMicrosoftClick}
        disabled={isDisabled}
        className="h-11 w-full justify-start gap-3 font-normal"
      >
        {oauthLoading === "microsoft" ? (
          <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#00A4EF]" />
        ) : (
          <BsMicrosoft className="h-5 w-5 shrink-0 text-[#00A4EF]" aria-hidden />
        )}
        Continue with Microsoft
      </Button>
    </div>
  );
}
