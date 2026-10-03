"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, BellOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  disableBrowserPush,
  enableBrowserPush,
  getLocalPushStatus,
} from "@/lib/push/client";
import { cn } from "@/lib/utils";

type Status = {
  supported: boolean;
  permission: NotificationPermission | "unsupported";
  subscribed: boolean;
  iosNeedsInstall: boolean;
};

export function NotificationSettings({ className }: { className?: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const next = await getLocalPushStatus();
    setStatus(next);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const onEnable = async () => {
    setBusy(true);
    try {
      const result = await enableBrowserPush();
      if (result === "subscribed") {
        toast.success("Browser notifications enabled");
      } else if (result === "denied") {
        toast.error("Notification permission was denied");
      } else if (result === "ios-needs-install") {
        toast.message("Add TaskPilot to your Home Screen to enable notifications on iPhone");
      } else if (result === "unconfigured") {
        toast.error("Push notifications are not configured on this server");
      } else if (result === "unsupported") {
        toast.error("This browser does not support Web Push");
      } else {
        toast.error("Could not enable notifications");
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const onDisable = async () => {
    setBusy(true);
    try {
      await disableBrowserPush();
      toast.success("Browser notifications disabled for this device");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const enabled = Boolean(status?.subscribed && status.permission === "granted");

  return (
    <section
      id="browser-notifications"
      className={cn("rounded-xl border border-border/80 bg-card/40 p-4", className)}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          {enabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">Browser notifications</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Get OS alerts for Messages, tasks, mentions, and invitations — even when
            TaskPilot is closed.
          </p>

          <dl className="mt-3 space-y-1 text-xs text-muted-foreground">
            <div className="flex gap-2">
              <dt className="w-24 shrink-0 font-medium text-foreground/80">Status</dt>
              <dd>
                {!status
                  ? "Checking…"
                  : status.iosNeedsInstall
                    ? "iPhone: Add to Home Screen required"
                    : !status.supported
                      ? "Not supported in this browser"
                      : status.permission === "denied"
                        ? "Blocked by the browser"
                        : enabled
                          ? "Enabled on this device"
                          : "Not enabled on this device"}
              </dd>
            </div>
          </dl>

          <p className="mt-2 text-xs text-muted-foreground">
            Desktop Chrome, Edge, and Firefox work after you allow permission once. On
            iPhone, install TaskPilot to your Home Screen first — Safari tabs alone
            cannot receive push.
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            {!enabled ? (
              <Button
                type="button"
                size="sm"
                onClick={() => void onEnable()}
                disabled={
                  busy ||
                  !status ||
                  status.permission === "denied" ||
                  (!status.supported && !status.iosNeedsInstall)
                }
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Enable in this browser
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void onDisable()}
                disabled={busy}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Disable on this device
              </Button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
