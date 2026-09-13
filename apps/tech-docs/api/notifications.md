# Notifications API

The Notifications API manages in-app alert streams for task assignments, @mentions, due date warnings, and organization invitations.

## Endpoints

### 1. List Notifications
- **Method**: `GET`
- **Path**: `/api/notifications`
- **Auth**: Required
- **Source**: `src/app/api/notifications/route.ts`

#### Response (`200 OK`)
```json
{
  "ok": true,
  "data": [
    {
      "id": "notif-uuid",
      "type": "mention",
      "title": "Ada mentioned you on Task #104",
      "body": "Please review the updated computation sheet.",
      "read": false,
      "link": "/board/board-uuid?taskId=task-uuid",
      "createdAt": "2026-09-13T08:30:00.000Z"
    }
  ]
}
```

---

### 2. Mark as Read
- **Method**: `POST`
- **Path**: `/api/notifications/mark-read`
- **Auth**: Required
- **Source**: `src/app/api/notifications/mark-read/route.ts`

#### Request
```json
{
  "notificationIds": ["notif-1-uuid", "notif-2-uuid"]
}
```
*(Omit `notificationIds` to mark all as read)*

---

### 3. Archive & Unarchive
- **Endpoints**:
  - `POST /api/notifications/archive` — Move notifications to archive.
  - `POST /api/notifications/unarchive` — Restore archived notification.
  - `DELETE /api/notifications/[id]` — Dismiss / delete notification permanently.
