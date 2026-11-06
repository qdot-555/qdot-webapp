"use client";

import { useEffect, useState } from "react";
import { API } from "@/lib/api-paths";
import { BYO_STORAGE_ENABLED } from "@/lib/storage/feature";

// The storage setting rarely changes: one request serves every panel opened within a minute
// (it used to be fetched again each time a task panel opened, twice per panel).
const CACHE_MS = 60_000;
let cached: { at: number; drive: Promise<boolean> } | null = null;
function loadDriveStorage(): Promise<boolean> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.drive;
  const drive = fetch(API.INTEGRATIONS_STORAGE, { credentials: "include" })
    .then((r) => r.json())
    .then((j) => {
      const c = j?.connection;
      return Boolean(c?.status === "connected" && c?.enabled);
    })
    .catch(() => {
      cached = null; // retry next time
      return false;
    });
  cached = { at: Date.now(), drive };
  return drive;
}

/** Muted hint when the active org stores new attachments in Google Drive. */
export function StorageUploadHint() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!BYO_STORAGE_ENABLED) return;
    let cancelled = false;
    void loadDriveStorage().then((drive) => {
      if (!cancelled && drive) setShow(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!show) return null;
  return <p className="text-xs text-muted-foreground">Saved to your Google Drive</p>;
}
