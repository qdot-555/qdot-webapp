# File Explorer & Storage Pages

Enterprise file management organized by customer and Indian Financial Year (`FY YYYY-YY`), powered by Google Drive BYOS.

## Pages

### 1. `/files`
- **Source**: `src/app/files/page.tsx`
- **Access**: Authenticated
- **Features**:
  - Customer directory browser.
  - Storage connectivity banner showing Google Drive integration status.
  - Search bar across all customer files and financial years.

---

### 2. `/files/customers/[customerId]`
- **Source**: `src/app/files/customers/[customerId]/page.tsx`
- **Access**: Authenticated
- **Features**:
  - Customer file hub.
  - Financial year grid cards (`FY 2023-24`, `FY 2024-25`, `FY 2025-26`).
  - Storage quota usage for customer files.

---

### 3. `/files/customers/[customerId]/fy/[fy]`
- **Source**: `src/app/files/customers/[customerId]/fy/[fy]/page.tsx`
- **Access**: Authenticated
- **Features**:
  - Document file browser for specific financial year.
  - Direct file preview (PDF, images, spreadsheets).
  - Open in Google Drive external link.
  - File upload with automatic folder routing.
