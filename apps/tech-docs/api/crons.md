# Scheduled Cron Jobs API

TaskPilot automates recurring tasks, storage cleanup, and file cache synchronization using scheduled Vercel Cron jobs.

## Security & Authorization

All cron handlers enforce authorization via the `isCronAuthorized()` utility (`src/lib/cron-auth.ts`). Requests must include the `Authorization: Bearer <CRON_SECRET>` header, matching `process.env.CRON_SECRET`. Vercel Cron sends this header automatically once `CRON_SECRET` is set in the project's environment variables; in production a missing `CRON_SECRET` rejects every call. Outside production, with no `CRON_SECRET` set, `?test=1` is accepted for local testing.

Unauthorized calls receive `401 Unauthorized`.

---

## Endpoints

### 1. Recurring Tasks Generator
- **Method**: `GET`
- **Path**: `/api/cron/recurring-tasks`
- **Schedule**: `0 0 * * *` (Daily at 00:00 UTC)
- **Source**: `src/app/api/cron/recurring-tasks/route.ts`

For every recurring template, computes the next occurrence after `recurrence_last_generated_at` (initially the template's due date) in UTC, and when it falls on or before today creates one fresh task instance due on that date. The instance copies the template's content, estimates, customers and the owner org's own assignees, and goes into the template's column — or the board's To Do column if the template has been moved to Done. Assignees and customers are notified.

- Missed runs collapse into a single instance for the most recent due occurrence; boards are never back-filled with stale copies.
- `endDate` is inclusive; nothing is generated past it.
- Each occurrence is claimed under a row lock, so overlapping or repeated runs never create duplicates.
- A failing template is logged and counted in `errors` without stopping the rest of the run.

#### Response (`200 OK`, or `500` when `errors > 0`)
```json
{
  "ok": true,
  "created": 14,
  "errors": 0
}
```

---

### 2. Storage Maintenance & Token Cleanup
- **Method**: `GET, POST`
- **Path**: `/api/cron/storage-maintenance`
- **Schedule**: `0 */6 * * *` (Every 6 hours)
- **Source**: `src/app/api/cron/storage-maintenance/route.ts`

Purges expired upload staging tokens, removes orphaned temporary conversation files older than 24 hours, and releases uncommitted storage buffers.

---

### 3. File Explorer Cache Sync
- **Method**: `GET, POST`
- **Path**: `/api/cron/file-explorer-sync`
- **Schedule**: `*/5 * * * *` (Every 5 minutes)
- **Source**: `src/app/api/cron/file-explorer-sync/route.ts`

Scans linked Google Drive folders for changes and reconciles PostgreSQL file cache metadata to ensure fast searching in the file explorer.
