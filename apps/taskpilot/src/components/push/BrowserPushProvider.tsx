"use client";

import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  enableBrowserPush,
  isIosNeedsHomeScreen,
  isWebPushSupported,
  registerPushServiceWorker,
  syncPushSubscription,
} from "@/lib/push/client";

const DISMISS_KEY = "tp_browser_push_prompt_dismissed";

type Prefs = Record<BrowserPushCategory, boolean>;

/**
 * On authenticated shell load:
 * - if already granted → sync subscription
 * - if default → prompt with per-category choices, then browser permission
 * - if denied / iOS needs install → do not nag
 */
export default function BrowserPushProvider() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [categories, setCategories] = useState<Prefs>(defaultBrowserPushPrefs);
  const { data: preferences } = useUserPreferences({ enabled: open });
  const updatePrefs = useUpdateUserPreferences();

  // Seed the toggles from saved preferences while the prompt is open.
  const [seededFor, setSeededFor] = useState<{ open: boolean; preferences: typeof preferences } | null>(null);
  if (!seededFor || seededFor.open !== open || seededFor.preferences !== preferences) {
    setSeededFor({ open, preferences });
    if (open && preferences) {
      setCategories(mergeBrowserPushPrefs(preferences.notifications?.browserPush));
    }
  }

  useEffect(() => {
    if (!isWebPushSupported()) return;
    if (isIosNeedsHomeScreen()) return;

    let cancelled = false;

    (async () => {
      try {
        await registerPushServiceWorker();
        if (cancelled) return;

        const permission = Notification.permission;
        if (permission === "granted") {
          await syncPushSubscription();
          return;
        }
        if (permission === "denied") return;

        try {
          if (sessionStorage.getItem(DISMISS_KEY) === "1") return;
        } catch {
          /* private mode */
        }
        setOpen(true);
      } catch (err) {
        console.error("[Push] provider init failed:", err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const dismiss = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* ignore */
    }
    setOpen(false);
  };

  const onAllow = async () => {
    setBusy(true);
    try {
      await updatePrefs.mutateAsync({
        patch: { notifications: { browserPush: categories } },
        silent: true,
      });
      await enableBrowserPush();
    } finally {
      setBusy(false);
      dismiss();
    }
  };

  const anySelected = BROWSER_PUSH_ANY(categories);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) dismiss();
        else setOpen(true);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Bell className="h-4 w-4" aria-hidden />
            </span>
            Choose what to be notified about
          </DialogTitle>
          <DialogDescription>
            Pick the alerts you want on this device. You can change these anytime
            in Settings → Notifications. The in-app bell still shows everything.
          </DialogDescription>
        </DialogHeader>

        <BrowserPushCategoryToggles
          value={categories}
          onChange={setCategories}
          disabled={busy}
        />

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={dismiss}
            disabled={busy}
          >
            Not now
          </Button>
          <Button
            type="button"
            onClick={() => void onAllow()}
            disabled={busy || !anySelected}
          >
            {busy ? <LoadingSpinner size="sm" /> : null}
            Allow selected
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BROWSER_PUSH_ANY(prefs: Prefs): boolean {
  return Object.values(prefs).some(Boolean);
}
