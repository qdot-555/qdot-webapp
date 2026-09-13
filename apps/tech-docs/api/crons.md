# Scheduled Cron Jobs API

TaskPilot automates recurring tasks, storage cleanup, and file cache synchronization using scheduled Vercel Cron jobs.

## Security & Authorization

All cron handlers enforce authorization via the `isCronAuthorized()` utility (`src/lib/cron-auth.ts`). Requests must include either:
- The `Authorization: Bearer <CRON_SECRET>` header, matching `process.env.CRON_SECRET`.
- Or legitimate internal Vercel Cron signatures when deployed on Vercel.

Unauthorized calls receive `401 Unauthorized`.

---

## Endpoints

### 1. Recurring Tasks Generator
- **Method**: `GET, POST`
- **Path**: `/api/cron/recurring-tasks`
- **Schedule**: `0 0 * * *` (Daily at 00:00 UTC)
- **Source**: `src/app/api/cron/recurring-tasks/route.ts`

Finds master recurring task templates due on the current day, clones them into fresh task instances, updates relative due dates, syncs assignees and customers, and fires notification emails.

#### Response (`200 OK`)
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
