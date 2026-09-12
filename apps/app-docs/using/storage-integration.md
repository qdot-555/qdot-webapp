# File storage integration

TaskPilot stores task attachments securely by default. Organizations can optionally **bring their own storage** so new board/task files go to **Google Drive** instead. TaskPilot keeps only metadata (name, type, size, and a link) — never the file bytes.

This is **optional**. Personal workspaces always use TaskPilot Storage. Profile photos always use TaskPilot Storage.

## Who can set this up

- **Connect / change folder / reconnect:** organization **owner** or **admin**
- **Disconnect:** organization **owner** only
- **View status:** any organization member

Open **Organization Settings → Integrations → File storage**.

## Connect Google Drive

1. Click **Connect Google Drive**.
2. Review the consent screen. TaskPilot requests the least-privilege `drive.file` scope: it can create and manage only files it creates (or folders you explicitly pick). It cannot browse the rest of your Drive.
3. After Google redirects back, choose a destination:
   - **Create a new folder** (recommended), ideally inside a **Shared Drive** so files stay with the company if the connecting admin leaves.
   - **Use a folder I pick** — paste the Drive folder ID from the folder URL.
4. Click **Save and run test**. TaskPilot writes a tiny probe file and deletes it to confirm access.

When connected, turn **Store new task attachments in Google Drive** on or off without disconnecting. Turning it off is the safe “pause” switch.

## What is stored where

| Content | Location when Drive is enabled |
|--------|--------------------------------|
| Description attachments | Google Drive |
| Delegation attachments | Google Drive |
| Profile avatars / banners | TaskPilot Storage (always) |
| Existing files uploaded before connect | Stay in TaskPilot Storage (not migrated) |

Anyone with access to the chosen Drive folder can see those files in Drive, in addition to people who can open the task in TaskPilot.

## Downloading files

In TaskPilot, click the file name to download through TaskPilot (access is checked against task visibility). Drive-hosted files also show an **Open in Drive** link when available.

## If something goes wrong

- **Needs reauthorization:** Google revoked access. New uploads fall back to TaskPilot Storage until an admin reconnects.
- **Quota exceeded / errors:** Check the status on the File storage page. You can **Test connection** or temporarily disable Drive uploads.
- **Disconnect:** Existing Drive files remain in your Drive. TaskPilot will no longer download them from tasks. New uploads return to TaskPilot Storage.

## Advanced: your own OAuth client

Some Workspace policies block third-party apps. Use **Advanced: use my own OAuth client** and register this redirect URI on your Google Cloud OAuth client:

`{your-app-url}/api/integrations/storage/google/callback`

Request the same scopes (`drive.file`, `openid`, `email`). Your client secret is stored encrypted and is never shown again after save.


## File Explorer layout (customer-linked uploads)

When the File Explorer feature is enabled, new attachments on tasks that have customers are stored under:

`{root}/Customers/{Customer Name} ({short id})/FY YYYY-YY/`

Tasks with no customers continue to use `{root}/{workspace}/{board}/`.

Multi-customer tasks keep one canonical Drive file and create shortcuts under the other customers’ FY folders. See [Files](./files.md).
