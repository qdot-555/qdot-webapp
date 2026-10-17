# Notifications (independent service)

TaskPilot does **not** deliver Web Push or own the notification write path.
All emits go through the internal SDK to `apps/notification-service`.

## For developers and AI agents

### Emit a notification (only supported path)

```ts
import { createNotifications } from "@/lib/notifications/create";

// After domain transaction commits:
await createNotifications([
  {
    recipientUserId,
    type: "task_created",
    title: "Task created: …",
    recipientKind: "member", // or "customer" for portal deep links
    meta: { boardId, taskId }, // href auto-filled when missing
  },
]);
```

- **Do not** `db.insert(notifications)` from feature code.
- **Do not** import `web-push` in TaskPilot.
- **Do not** call the notification HTTP API directly — use `@taskpilot/notification-sdk` via `createNotifications` / `getNotificationClient()`.

### Architecture

1. TaskPilot → `@taskpilot/notification-sdk` → `POST /internal/v1/notifications`
2. Service inserts inbox row + `notification_outbox` job → `202`
3. Worker (`/internal/v1/worker/drain` cron) delivers Web Push

### Env

**TaskPilot**

- `NOTIFICATION_SERVICE_URL` (e.g. `http://localhost:3001`)
- `NOTIFICATION_SERVICE_TOKEN` (shared secret)

**notification-service**

- `DATABASE_URL`
- `NOTIFICATION_SERVICE_TOKEN` (same secret; required for emit/subscribe APIs)
- `CRON_SECRET` (optional; Vercel Cron bearer — drain accepts this **or** the service token)
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT`

### Local

```bash
# terminal 1
yarn workspace notification-service dev

# terminal 2
yarn workspace taskpilot dev
```

Apply outbox migration once:

```bash
yarn workspace notification-service db:apply-outbox
```

### Inbox UI

`NotificationBell` still reads via TaskPilot `/api/notifications` (same Postgres inbox table). Writes and push delivery are owned by the notification service.

### Browser permission prompt + categories

`BrowserPushProvider` (mounted from `HeaderActions` on authenticated shells) shows an in-app prompt when permission is still `default`. Users pick categories (Messages / Tasks / Mentions / Invitations), then **Allow selected** triggers the browser permission dialog. **Not now** dismisses for the session.

Prefs live in `user_preferences.notifications.browserPush`. `createNotifications` sets `deliverPush` per recipient from those prefs; the notification service still writes the in-app inbox row, but skips the Web Push outbox when `deliverPush: false`.

Change anytime in **Settings → Notifications**.
