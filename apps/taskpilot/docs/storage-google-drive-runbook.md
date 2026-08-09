# Google Drive BYO Storage — operator runbook

## Env vars

| Variable | Required | Notes |
|----------|----------|-------|
| `STORAGE_ENCRYPTION_KEY` | Yes (when connecting Drive) | Min 32 characters. Fail-closed AES-256-GCM for refresh tokens. |
| `STORAGE_ENCRYPTION_KEY_V1` / `V2` | Optional | Key rotation; current version prefers V2 if set. |
| `STORAGE_STAGING_TOKEN_SECRET` | Recommended | HMAC secret for upload staging tokens (falls back to encryption key). |
| `GOOGLE_OAUTH_CLIENT_ID` | Yes for platform OAuth | TaskPilot Google Cloud OAuth client. |
| `GOOGLE_OAUTH_CLIENT_SECRET` | Yes for platform OAuth | Never expose to the browser. |
| `NEXT_PUBLIC_APP_URL` | Yes | Used to build the OAuth redirect URI. |
| `NEXT_PUBLIC_BYO_STORAGE_ENABLED` | Optional | Set to `false` to hide the feature. Default: enabled. |
| `BYO_STORAGE_ORG_ALLOWLIST` | Optional | Comma-separated org UUIDs for pilot rollout. Empty = all orgs. |

## Google Cloud setup

1. Create (or reuse) a Google Cloud project for TaskPilot.
2. Enable **Google Drive API**.
3. Configure OAuth consent screen (External or Internal).
4. Create OAuth client ID (Web application).
5. Authorized redirect URI:

   `{NEXT_PUBLIC_APP_URL}/api/integrations/storage/google/callback`

6. Scopes used: `https://www.googleapis.com/auth/drive.file`, `openid`, `email`.
7. **Publish** the app (leave Testing only for internal QA — Testing refresh tokens expire in 7 days).

## Database

```bash
cd apps/taskpilot
npm run db:apply-storage-connections
npm run db:apply-attachment-provider-metadata
npm run db:rls
```

## Cron

`/api/cron/storage-maintenance` runs every 6 hours (see root `vercel.json`): health-checks connections and sweeps old staging/probe files in Drive.

## Observability

Structured logs: `source=storage` JSON lines with `event`, `provider`, `orgId`, `connectionId`, `outcome`, `errorCode`, `durationMs`.


## File Explorer sync cron

- Path: `/api/cron/file-explorer-sync` (every 5 minutes)
- Auth: `Authorization: Bearer $CRON_SECRET` or Vercel cron User-Agent; `?test=1` only outside production
- Work: outbox (shortcuts/moves), backfill checkpoint advance, sampled Drive availability probes
- Admin trigger: `POST /api/org/{orgId}/files/backfill`
- Bulk CLI (all orgs): `cd apps/taskpilot && yarn files:backfill-all` (`--force` to restart done orgs; `--org <id>` for one org)
