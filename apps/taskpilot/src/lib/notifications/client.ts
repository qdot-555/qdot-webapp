import {
  createNotificationClient,
  type NotificationClient,
} from "@taskpilot/notification-sdk";

let cached: NotificationClient | null | undefined;

/**
 * Shared internal SDK client. Returns null when the notification service
 * is not configured (local/tests without the service).
 * Inbox emits via createNotifications fail closed in production when null.
 */
export function getNotificationClient(): NotificationClient | null {
  if (cached !== undefined) return cached;

  const baseUrl = process.env.NOTIFICATION_SERVICE_URL?.trim();
  const token = process.env.NOTIFICATION_SERVICE_TOKEN?.trim();
  if (!baseUrl || !token) {
    cached = null;
    return null;
  }

  cached = createNotificationClient({
    baseUrl,
    token,
    // Surface SDK errors to createNotifications, which logs and absorbs
    // post-commit runtime failures so domain writes are not rolled into 5xx.
    bestEffort: false,
  });
  return cached;
}

/** Test helper to reset cached client. */
export function __resetNotificationClientForTests(): void {
  cached = undefined;
}
