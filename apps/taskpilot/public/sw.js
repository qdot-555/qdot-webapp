/* TaskPilot Web Push service worker — bump SW_VERSION when behavior changes. */
const SW_VERSION = "v2";

/** Same-app path: single leading slash, not protocol-relative `//`. */
const SAME_APP_HREF = /^\/(?!\/)/;

/**
 * Resolve notification click targets to same-origin only.
 * Relative app paths and absolute URLs matching self.location.origin are allowed.
 */
function safeNotificationHref(href) {
  const fallback = "/dashboard";
  if (typeof href !== "string" || !href) {
    return new URL(fallback, self.location.origin).href;
  }
  if (SAME_APP_HREF.test(href)) {
    return new URL(href, self.location.origin).href;
  }
  try {
    const url = new URL(href);
    if (url.origin === self.location.origin) {
      return url.href;
    }
  } catch {
    /* ignore invalid */
  }
  return new URL(fallback, self.location.origin).href;
}

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {
    title: "TaskPilot",
    body: "Open TaskPilot to view.",
    href: "/dashboard",
    tag: "taskpilot",
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    }
  } catch {
    try {
      const text = event.data?.text();
      if (text) data.body = text;
    } catch {
      /* ignore */
    }
  }

  const href = safeNotificationHref(
    typeof data.href === "string" ? data.href : "/dashboard"
  );
  event.waitUntil(
    self.registration.showNotification(data.title || "TaskPilot", {
      body: data.body || "Open TaskPilot to view.",
      tag: data.tag || "taskpilot",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { href, notificationId: data.notificationId, swVersion: SW_VERSION },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw =
    (event.notification.data && event.notification.data.href) || "/dashboard";
  const absolute = safeNotificationHref(raw);

  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of all) {
        if ("focus" in client && client.url.startsWith(self.location.origin)) {
          await client.focus();
          if ("navigate" in client) {
            try {
              await client.navigate(absolute);
              return;
            } catch {
              /* fall through */
            }
          }
          await self.clients.openWindow(absolute);
          return;
        }
      }
      await self.clients.openWindow(absolute);
    })()
  );
});
