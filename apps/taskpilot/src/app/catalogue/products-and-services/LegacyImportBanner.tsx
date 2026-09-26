"use client";

import { useState } from "react";

import { HardDriveDownload } from "lucide-react";
import { Button } from "@/components/ui/button";

interface LegacyImportBannerProps {
  /** "3 items are saved only in this browser. Import them into Acme?" */
  message: string;
  onImport: () => Promise<unknown>;
  onDismiss: () => void;
}

/**
 * The offer to copy what an earlier version kept in this browser into the
 * workspace on screen.
 *
 * Asked rather than done: the same browser can open a personal workspace and a
 * shared one, and a personal catalogue must not land in the shared one just
 * because that is where it was opened first. Dismissing only stops the offer
 * for this workspace; nothing is deleted from the browser either way.
 */
export default function LegacyImportBanner({ message, onImport, onDismiss }: LegacyImportBannerProps) {
  const [busy, setBusy] = useState(false);

  return (
    <div
      role="region"
      aria-label="Saved in this browser"
      className="flex flex-wrap items-center gap-3 rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm"
    >
      <HardDriveDownload className="h-4 w-4 shrink-0 text-primary" aria-hidden />
      <p className="min-w-0 flex-1">{message}</p>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onImport();
            } finally {
              setBusy(false);
            }
          }}
        >
          Import
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onDismiss}>
          Dismiss
        </Button>
      </div>
    </div>
  );
}
