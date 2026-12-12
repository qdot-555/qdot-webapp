# File storage integration

By default, TaskPilot hosts task attachments in **TaskPilot Storage**. Organization workspaces can optionally **bring their own storage** at `/settings/integrations/storage` so new task description attachments and delegation files are uploaded directly to your organization's **Google Drive** instead. TaskPilot stores only file metadata (file name, MIME type, size, and Drive link)—never your file contents.

![Organization Settings File Storage integration page showing Google Drive setup and Coming soon providers](/screenshots/settings-storage.png)

::: info Scope of File Storage Integration
Personal workspaces and user profile avatars/banners always use TaskPilot Storage. Existing attachments uploaded before enabling Google Drive remain in TaskPilot Storage and continue working without migration.
:::

---

## Permissions by role

| Action | Owner | Admin | Member / Viewer |
|---|---|---|---|
| View storage connection status & Drive file count | Yes | Yes | Yes |
| Connect Google Drive / Reconnect OAuth | Yes | Yes | No |
| Toggle **Store new attachments in Drive** or **Fallback** | Yes | Yes | No |
| **Change folder** / **Test connection** | Yes | Yes | No |
| **Disconnect** Google Drive | Yes | No | No |

Open **Organization Settings → Integrations → File storage** (`/settings/integrations/storage`).

---

## Connect Google Drive

1. Click **Connect Google Drive** inside the **Bring your own storage** card.
2. In the **Connect Google Drive** drawer:
   - Click **Continue with Google** to use TaskPilot's built-in OAuth app (requests only the least-privilege `drive.file` scope so TaskPilot can manage only files it creates or folders you explicitly select).
   - Or click **Advanced: use my own OAuth client** if your Google Workspace policy restricts third-party apps (see below).
3. Approve Google consent. After redirecting back to TaskPilot, complete the **Choose destination folder** card:
   - **Create a new folder** (default `TaskPilot`) — tip: create or move it into a **Shared Drive** so files stay with your company even if an admin leaves.
   - **Use a folder I pick (paste Drive folder ID)** — paste the folder ID from your Google Drive folder URL.
4. Click **Save and run test**. TaskPilot creates and deletes a small probe file inside that folder to confirm read/write permissions.

*(OneDrive, Amazon S3, and Dropbox cards appear as **Coming soon** in Phase 1.)*

---

## Manage an active connection

Once Google Drive is connected, **Organization owners and admins** see the following controls on `/settings/integrations/storage`:

| Control | What it does |
|---|---|
| **Open in Drive** link | Opens the configured root Drive folder in a new tab. |
| **Store new task attachments in Google Drive** checkbox | Safe pause toggle—uncheck to temporarily save new uploads in TaskPilot Storage while keeping your Drive connection and existing Drive files intact. |
| **Fall back to TaskPilot Storage on Drive failures** checkbox | Recommended **on**. When unchecked, strict data-residency mode blocks uploads instead of saving to TaskPilot Storage if Google Drive returns an error or quota limit. |
| **Test connection** button | Runs a live write/delete health check against the connected Drive folder and updates **Last checked**. |
| **Change folder** button | Opens the folder picker card so you can point future uploads to a new Drive folder without reconnecting OAuth. |
| **Reconnect** button | Re-runs Google OAuth consent (use this if tokens were revoked or **Needs reauthorization** appears). |
| **Disconnect** button *(Owner only)* | Opens a confirmation dialog requiring you to type the exact organization name before disconnecting. Files already in Drive stay in Drive, new uploads revert to TaskPilot Storage, and TaskPilot will no longer proxy downloads from Drive. |
| **What gets stored where?** collapsible | Expands a summary clarifying which attachments go to Drive vs TaskPilot Storage. |

---

## What is stored where

| Content | Location when Drive is enabled |
|---|---|
| Task description attachments | Google Drive (`drive.file` scope) |
| Task delegation attachments | Google Drive (`drive.file` scope) |
| Profile avatars & cover images | TaskPilot Storage (always) |
| Files uploaded before connecting Drive | Stay in TaskPilot Storage (not migrated automatically) |

Note that anyone with Google Drive permissions on the chosen folder can access those files directly in Drive, in addition to users who can view the linked task inside TaskPilot.

---

## File Explorer folder hierarchy (`/files`)

When using customer-linked tasks together with [Files](/using/files), new customer attachments follow an automatic Financial Year folder structure in Drive:

- **Customer-linked tasks:** `{root}/Customers/{Customer Name} ({short id})/FY YYYY-YY/`
- **Internal tasks without customers:** `{root}/{workspace}/{board}/`

Multi-customer tasks store a single canonical file in Google Drive and place Drive shortcuts inside the other linked customers' Financial Year folders.

---

## Advanced: connect your own Google OAuth client

If your Google Workspace administrator blocks external unverified OAuth apps:

1. Click **Connect Google Drive** → **Advanced: use my own OAuth client**.
2. In Google Cloud Console, configure an OAuth 2.0 Web Client with this authorized redirect URI:
   ```
   {your-app-url}/api/integrations/storage/google/callback
   ```
3. Enable the `drive.file`, `openid`, and `email` scopes.
4. Paste your **Client ID** and **Client secret** into the drawer and click **Connect with my client**. TaskPilot stores the client secret encrypted and never displays it again after saving.

## Related guides

- [Files](/using/files) — Browse customer files by Financial Year (`1 Apr–31 Mar`)
- [Tasks](/using/tasks) — Upload attachments to descriptions and delegations
- [Organization](/using/organization) — Integrations and organization settings
