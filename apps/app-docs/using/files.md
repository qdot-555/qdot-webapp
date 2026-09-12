# File Explorer

Owners and organization admins can browse task attachments across boards in one place.

## Hierarchy

Files are organized as:

**Customer → Indian financial year (FY) → files**

- Indian FY runs **1 April – 31 March** (Asia/Kolkata), labeled like `FY 2025-26`.
- A file’s FY is based on when it was uploaded.
- Tasks with **no customers** do not appear in the explorer.
- Tasks linked to **multiple customers** show the same file under each customer.

## How to open File Explorer

1. **Dashboard** — Quick action **File Explorer** (owners/admins only).
2. **App drawer** — **File Explorer** when the feature is enabled.
3. **Task** — **Browse files** in the task properties (opens the right customer FY folder; pick a customer when several are linked).
4. **Customer profile** — Folder icon in the customer dialog header, or **Browse files** in Organization Settings → Customers.

## Actions

- Preview images and PDFs in the app
- Download any available file
- **Open in Drive** for Google Drive–backed files
- Open the customer/FY folder in Google Drive when connected
- Copy a shareable explorer link
- Jump to the source task on its board

## Google Drive

When your organization uses Bring Your Own Storage (Google Drive):

- New uploads on customer-linked tasks are stored under  
  `Customers / {Customer Name} ({id}) / FY YYYY-YY /`
- Tasks without customers still use the workspace → board folder layout
- Multi-customer files use one canonical file plus shortcuts in the other customers’ FY folders

See also [Storage integration](./storage-integration.md).
