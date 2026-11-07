"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { BrowserPushCategoryToggles } from "@/components/push/BrowserPushCategoryToggles";
import {
  useUpdateUserPreferences,
  useUserPreferences,
} from "@/lib/hooks/useUserPreferences";
import {
  defaultBrowserPushPrefs,
  mergeBrowserPushPrefs,
  type BrowserPushCategory,
} from "@/lib/notifications/categories";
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

type Prefs = Record<BrowserPushCategory, boolean>;

export function NotificationSettings({ className }: { className?: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [categories, setCategories] = useState<Prefs>(defaultBrowserPushPrefs);
  const { data: preferences, isLoading: prefsLoading } = useUserPreferences();
  const updatePrefs = useUpdateUserPreferences();

  const refresh = useCallback(async () => {
    const next = await getLocalPushStatus();
    setStatus(next);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- false positive: refresh only sets state after getLocalPushStatus resolves
    void refresh();
  }, [refresh]);

  // Re-seed the toggles whenever saved preferences (re)load.
  const [seededFrom, setSeededFrom] = useState<typeof preferences | null>(null);
  if (seededFrom !== preferences) {
    setSeededFrom(preferences);
    if (preferences) {
      setCategories(mergeBrowserPushPrefs(preferences.notifications?.browserPush));
    }
  }

  const saveCategories = async (next: Prefs) => {
    setCategories(next);
    try {
      await updatePrefs.mutateAsync({
        patch: { notifications: { browserPush: next } },
        silent: true,
      });
      toast.success("Notification preferences saved");
    } catch {
      /* toast from hook */
    }
  };

  const onEnable = async () => {
    setBusy(true);
    try {
      await updatePrefs.mutateAsync({
        patch: { notifications: { browserPush: categories } },
        silent: true,
      });
      const result = await enableBrowserPush();
      if (result === "subscribed") {
        toast.success("Browser notifications enabled");
      } else if (result === "denied") {
        toast.error("Notification permission was denied");
      } else if (result === "ios-needs-install") {
        toast.message(
          "Add TaskPilot to your Home Screen to enable notifications on iPhone"
        );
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
        <div className="min-w-0 flex-1 space-y-4">
          <div>
            <h3 className="text-sm font-semibold">Browser notifications</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Choose which alerts reach this device when TaskPilot is closed. The
              in-app notification bell is unchanged.
            </p>
          </div>

          <dl className="space-y-1 text-xs text-muted-foreground">
            <div className="flex gap-2">
              <dt className="w-24 shrink-0 font-medium text-foreground/80">
                Device
              </dt>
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

          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Notify me about
            </h4>
            <BrowserPushCategoryToggles
              value={categories}
              onChange={(next) => void saveCategories(next)}
              disabled={busy || prefsLoading || updatePrefs.isPending}
            />
          </div>

          <p className="text-xs text-muted-foreground">
            Desktop Chrome, Edge, and Firefox work after you allow permission once.
            On iPhone, install TaskPilot to your Home Screen first.
          </p>

          <div className="flex flex-wrap gap-2">
            {!enabled ? (
              <Button
                type="button"
                size="sm"
                onClick={() => void onEnable()}
                disabled={
                  busy ||
                  !status ||
                  status.permission === "denied" ||
                  (!status.supported && !status.iosNeedsInstall) ||
                  !Object.values(categories).some(Boolean)
                }
              >
                {busy ? <LoadingSpinner size="sm" /> : null}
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
                {busy ? <LoadingSpinner size="sm" /> : null}
                Disable on this device
              </Button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
