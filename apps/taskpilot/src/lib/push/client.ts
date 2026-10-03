/**
 * Browser helpers for Web Push subscription (client-only).
 */

import { API } from "@/lib/api-paths";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/** iOS Safari in a normal tab cannot receive Web Push; installed PWA can. */
export function isIosNeedsHomeScreen(): boolean {
  if (typeof window === "undefined") return false;
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  const standalone =
    ("standalone" in navigator && Boolean((navigator as { standalone?: boolean }).standalone)) ||
    window.matchMedia("(display-mode: standalone)").matches;
  return !standalone;
}

export async function registerPushServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!isWebPushSupported()) return null;
  return navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

async function fetchVapidPublicKey(): Promise<string | null> {
  const res = await fetch(API.PUSH_VAPID_PUBLIC_KEY);
  if (!res.ok) return null;
  const data = (await res.json()) as { ok?: boolean; publicKey?: string };
  return data.publicKey ?? null;
}

export async function syncPushSubscription(): Promise<"subscribed" | "unsupported" | "denied" | "unconfigured" | "error"> {
  if (!isWebPushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "denied";

  try {
    const reg = await registerPushServiceWorker();
    if (!reg) return "unsupported";
    await navigator.serviceWorker.ready;

    const publicKey = await fetchVapidPublicKey();
    if (!publicKey) return "unconfigured";

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });
    }

    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      return "error";
    }

    const res = await fetch(API.PUSH_SUBSCRIBE, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      }),
    });
    if (!res.ok) return "error";
    return "subscribed";
  } catch (err) {
    console.error("[Push] sync failed:", err);
    return "error";
  }
}

/** Request permission (must be from a user gesture) then subscribe. */
export async function enableBrowserPush(): Promise<
  "subscribed" | "unsupported" | "denied" | "unconfigured" | "error" | "ios-needs-install"
> {
  if (isIosNeedsHomeScreen()) return "ios-needs-install";
  if (!isWebPushSupported()) return "unsupported";

  const permission =
    Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();

  if (permission !== "granted") return "denied";
  return syncPushSubscription();
}

export async function disableBrowserPush(): Promise<void> {
  if (!isWebPushSupported()) {
    await fetch(API.PUSH_SUBSCRIBE, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    }).catch(() => undefined);
    return;
  }

  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      const endpoint = sub.endpoint;
      await sub.unsubscribe().catch(() => undefined);
      await fetch(API.PUSH_SUBSCRIBE, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      }).catch(() => undefined);
    } else {
      await fetch(API.PUSH_SUBSCRIBE, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      }).catch(() => undefined);
    }
  } catch (err) {
    console.error("[Push] disable failed:", err);
  }
}

export async function getLocalPushStatus(): Promise<{
  supported: boolean;
  permission: NotificationPermission | "unsupported";
  subscribed: boolean;
  iosNeedsInstall: boolean;
}> {
  if (!isWebPushSupported()) {
    return {
      supported: false,
      permission: "unsupported",
      subscribed: false,
      iosNeedsInstall: isIosNeedsHomeScreen(),
    };
  }
  let subscribed = false;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    subscribed = Boolean(sub);
  } catch {
    subscribed = false;
  }
  return {
    supported: true,
    permission: Notification.permission,
    subscribed,
    iosNeedsInstall: isIosNeedsHomeScreen(),
  };
}
