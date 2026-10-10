/* TaskPilot Web Push service worker — bump SW_VERSION when behavior changes. */
const SW_VERSION = "v1";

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

  const href = typeof data.href === "string" ? data.href : "/dashboard";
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
  const href =
    (event.notification.data && event.notification.data.href) || "/dashboard";
  const absolute =
    href.startsWith("http://") || href.startsWith("https://")
      ? href
      : new URL(href, self.location.origin).href;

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
