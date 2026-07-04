"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { createSupabaseBrowser } from "@/lib/supabase/client";

interface SwitchAccountButtonProps {
  /** Login URL to open after sign-out (include redirect + email query params). */
  loginHref: string;
  className?: string;
  /** Optional side effect before logout (e.g. store invite context). */
  onBeforeSwitch?: () => void;
}

/**
 * Signs out the current session and sends the user to the given login URL.
 */
export function SwitchAccountButton({
  loginHref,
  className,
  onBeforeSwitch,
}: SwitchAccountButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const handleSwitch = async () => {
    setLoading(true);
    try {
      onBeforeSwitch?.();
      await fetch("/api/auth/logout", { method: "POST" });
      const supabase = createSupabaseBrowser();
      await supabase.auth.signOut();
      router.push(loginHref);
    } catch {
      setLoading(false);
    }
  };

  return (
    <Button
      size="lg"
      className={className}
      onClick={handleSwitch}
      disabled={loading}
    >
      {loading ? (
        <LoadingSpinner size="sm" className="mr-2" />
      ) : (
        <LogOut className="mr-2 h-4 w-4" />
      )}
      Switch account
    </Button>
  );
}
