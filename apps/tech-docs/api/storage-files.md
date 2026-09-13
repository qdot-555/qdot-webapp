# Storage & File Explorer API

TaskPilot implements a BYOS (Bring Your Own Storage) architecture integrating directly with Google Drive API (`drive.file` OAuth scope) and organizes files using Indian Financial Year directories (`Customers/{Customer Name} ({id})/FY YYYY-YY/`).

## Endpoints

### 1. Storage Integration Status
- **Method**: `GET`
- **Path**: `/api/integrations/storage`
- **Auth**: Admin
- **Source**: `src/app/api/integrations/storage/route.ts`

Returns connection state, connected Google account email, quota usage, and root folder ID.

---

### 2. Configure Root Storage Folder
- **Method**: `POST`
- **Path**: `/api/integrations/storage/folder`
- **Auth**: Admin
- **Source**: `src/app/api/integrations/storage/folder/route.ts`

---

### 3. Disconnect Storage
- **Method**: `POST`
- **Path**: `/api/integrations/storage/disconnect`
- **Auth**: Admin
- **Source**: `src/app/api/integrations/storage/disconnect/route.ts`

---

### 4. Test Storage Connection
- **Method**: `POST`
- **Path**: `/api/integrations/storage/test`
- **Auth**: Admin
- **Source**: `src/app/api/integrations/storage/test/route.ts`

Creates and deletes a test file to verify read/write credentials.

---

### 5. Google Drive OAuth 2.0 Flow
- **Endpoints**:
  - `GET /api/integrations/storage/google/authorize` — Initiates Google OAuth consent screen with `drive.file` scope.
  - `GET /api/integrations/storage/google/callback` — Exchanges auth code, encrypts refresh token, and redirects back to settings.

---

### 6. Customer File Directories
- **Endpoints**:
  - `GET /api/org/[identifier]/files/customers` — List customers with initialized folders.
  - `GET /api/org/[identifier]/files/customers/[customerId]/fys` — List financial year folders (e.g. `FY 2024-25`, `FY 2025-26`).
  - `GET /api/org/[identifier]/files/customers/[customerId]/fy/[fyKey]` — List document files in selected FY folder.
  - `GET /api/org/[identifier]/files/search` — Full-text and metadata search across customer files.
  - `GET /api/org/[identifier]/files/folder-link` — Open direct web view in Google Drive.
  - `POST /api/org/[identifier]/files/task-browse-target` — Link file or folder to a task.
  - `POST /api/org/[identifier]/files/backfill` — Scan Drive hierarchy and sync metadata into PostgreSQL.
