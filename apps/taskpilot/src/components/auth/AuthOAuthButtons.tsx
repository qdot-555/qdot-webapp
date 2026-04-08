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
    <div className="mb-6 flex gap-3 justify-center">
      <Button
        type="button"
        variant="outline"
        size="icon"
        onClick={onGoogleClick}
        disabled={isDisabled}
        aria-label="Sign in with Google"
        title="Sign in with Google"
        className="h-11 w-11 rounded-full hover:bg-gray-100 disabled:opacity-50"
      >
        {oauthLoading === "google" ? (
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
        ) : (
          <FcGoogle className="h-5 w-5" />
        )}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon"
        onClick={onMicrosoftClick}
        disabled={isDisabled}
        aria-label="Sign in with Microsoft"
        title="Sign in with Microsoft"
        className="h-11 w-11 rounded-full hover:bg-gray-100 disabled:opacity-50"
      >
        {oauthLoading === "microsoft" ? (
          <Loader2 className="h-5 w-5 animate-spin text-[#00A4EF]" />
        ) : (
          <BsMicrosoft className="h-5 w-5 text-[#00A4EF]" />
        )}
      </Button>
    </div>
  );
}
