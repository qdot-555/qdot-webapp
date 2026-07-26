"use client";

import { useEffect, useState } from "react";
import { API } from "@/lib/api-paths";
import { BYO_STORAGE_ENABLED } from "@/lib/storage/feature";

/** Muted hint when the active org stores new attachments in Google Drive. */
export function StorageUploadHint() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!BYO_STORAGE_ENABLED) return;
    let cancelled = false;
    fetch(API.INTEGRATIONS_STORAGE, { credentials: "include" })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        const c = j?.connection;
        if (c?.status === "connected" && c?.enabled) setShow(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!show) return null;
  return <p className="text-xs text-muted-foreground">Saved to your Google Drive</p>;
}
