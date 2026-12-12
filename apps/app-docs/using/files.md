# Files

The **File Explorer** (`/files`) organizes customer-linked task attachments chronologically by **Indian financial year** (`1 Apr–31 Mar`) so teams can inspect all client deliverables and supporting documents in one structured browser instead of hunting board by board.

![File Explorer showing the Customer sidebar, Financial Year tabs, file table, and Open in Drive button](/screenshots/files.png)

## Open File Explorer

- From the **App Drawer** or top header, open **Files** (`/files`), or
- From **Organization Settings → Customer Management** (`/settings/customers`), click **`...` → Browse files** on any customer row to jump straight to `/files/customers/:customerId`.

---

## Navigation & toolbar controls

| Control | What it does |
|---|---|
| **Search customers** input (left sidebar) | Filters the customer list by customer name or company (triggers search at 2+ characters). Each row shows the customer's total indexed attachment count across all financial years. |
| **Customer item** (left sidebar) | Selects a customer, updates the URL to `/files/customers/:customerId/fy/:fy`, and loads their Financial Year tabs. |
| **Breadcrumb** (`File Explorer / Customer / FY`) | Shows your current customer and Financial Year; click **File Explorer** to clear the selection. |
| **Financial Year tabs** (e.g., `FY 2026-27 · 2 files`) | Switches between Indian financial years (`1 Apr–31 Mar`). On smaller screens this renders as a **Financial year** dropdown. Notice the sidebar count sums across all years, whereas each tab shows files for that single year. |
| **Search files** input | Searches indexed attachments inside the selected customer and Financial Year by file name (2+ characters). |
| **Storage provider** dropdown | Filters the file list by **All providers**, **TaskPilot Storage**, or **Google Drive**. |
| **Open in Drive** button | Opens this customer's Financial Year folder directly in Google Drive (enabled only when your organization has connected Google Drive in [File storage integration](/using/storage-integration)). |

---

## View, preview & manage files

Files appear in File Explorer automatically whenever a teammate attaches a document to a task description or delegation card on a task linked to that customer.

### Inline actions & table columns

Each row displays **Name**, **Type** (`PDF`, `Excel`, `Word`, `PowerPoint`, `Image`, `Text`, `Zip`, or `File`), **Uploaded** timestamp, **Size**, **Task** (plus board subtitle), **Status** (`Unavailable in Drive` if removed or inaccessible in Google Drive), and **Actions** (`...`):

| Action | What it does |
|---|---|
| **Click file name** / **`...` → Preview** | Opens the built-in **File Preview** modal for images and PDFs; non-previewable file types download/open in a new tab directly. |
| **`...` → Download** | Downloads the file through TaskPilot (respecting task visibility permissions; disabled if `Status` is **Unavailable in Drive**). |
| **`...` → Open in Drive** | Shown for Google Drive–backed files to inspect the item directly inside Google Drive. |
| **`...` → Copy link** | Copies a deep link (`?attachmentId=...&kind=...&taskId=...`) that highlights that exact row when opened by another authorized teammate. |
| **`...` → Go to task** / **Click task link** | Navigates straight to `/board/:boardId?task=:taskId` so you can view context, conversation, or delete/replace the attachment on the task itself. |
| **Load more** button | Loads the next cursor page when a customer's Financial Year contains many attachments. |

::: tip Adding or deleting files
File Explorer is an indexed read-only browser over task attachments. To add a new file for a customer, attach it inside a task linked to that customer; to delete a file, remove the attachment from the source task (`Go to task`).
:::

## Related guides

- [File storage integration](/using/storage-integration) — Connect Google Drive and configure customer FY folders
- [Customers](/using/customers) — Link tasks to customer profiles and jump to customer files
- [Tasks](/using/tasks) — Upload attachments in task descriptions and delegations
