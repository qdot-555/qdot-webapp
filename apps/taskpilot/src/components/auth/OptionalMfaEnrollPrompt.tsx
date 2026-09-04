"use client";

import { useEffect, useState } from "react";
import { MfaTotpEnrollCard } from "@/components/auth/MfaTotpEnrollCard";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createSupabaseBrowser } from "@/lib/supabase/client";
import { MFA_ENROLL_SKIP_STORAGE_KEY } from "@/lib/auth/mfa";

function wasSkipped(): boolean {
  try {
    return localStorage.getItem(MFA_ENROLL_SKIP_STORAGE_KEY) === "1";
  } catch {
    return true;
  }
}

function persistSkip() {
  try {
    localStorage.setItem(MFA_ENROLL_SKIP_STORAGE_KEY, "1");
  } catch {
    // ignore quota / private mode
  }
}

/**
 * Optional post-signup / first-session prompt. Skip is stored locally, not in user_metadata.
 */
export function OptionalMfaEnrollPrompt() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (wasSkipped()) return;
    let cancelled = false;
    void (async () => {
      const supabase = createSupabaseBrowser();
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (cancelled || error) return;
      const verified = data.totp.some((factor) => factor.status === "verified");
      if (!verified) setOpen(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function skip() {
    persistSkip();
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? skip() : setOpen(true))}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Set up authenticator (recommended)</DialogTitle>
          <DialogDescription>
            Add an authenticator app for extra account protection. You can skip this and enable
            it later from Profile → Security.
          </DialogDescription>
        </DialogHeader>
        <MfaTotpEnrollCard
          compact
          onEnrolled={() => {
            persistSkip();
            setOpen(false);
          }}
        />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={skip}>
            Skip for now
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
