# Extended Subsystems Reference

Beyond core task and board management, TaskPilot includes a suite of enterprise management subsystems.

---

## 1. Credential Vault
- **Schema**: `src/db/schema/credentials.ts`
- **API**: `/api/credentials`
- **Key Tables**: `credentials`, `credential_types`, `credential_custom_columns`
- **Features**:
  - Encrypted storage for client portal logins, tax passwords, and software keys.
  - Granular RBAC masking: Passwords masked on screen; reveal action logged.
  - Custom dynamic columns per credential type (e.g. recovery phone numbers, portal URLs).
  - Bulk CSV import with preview mapping and validated export dialogs.

---

## 2. Customer Management & Client Portal
- **Schema**: `src/db/schema/customers.ts`
- **API**: `/api/customers`, `/api/portal`
- **Route**: `/portal`, `/portal/board`, `/invite-customer-portal`
- **Features**:
  - Customer profiles with PAN, GSTIN, and billing address.
  - Isolated client portal view allowing external clients to view dedicated boards without seeing internal team tasks, unassigned buckets, or financial reports.

---

## 3. Products & Services Catalogue
- **Schema**: `src/db/schema/catalogue.ts`
- **API**: `/api/catalogue`
- **Route**: `/catalogue`, `/catalogue/products-and-services`
- **Features**:
  - Centralized catalog of standard deliverables, service modules, and pricing packages.
  - Linkable directly to customer onboarding and task creation.

---

## 4. Marketplace & Add-ons
- **Schema**: `src/db/schema/marketplace.ts`
- **API**: `/api/marketplace`
- **Route**: `/marketplace`, `/marketplace/shop`
- **Features**:
  - Browse and install workflow templates and service packages.
  - Organization-level licensing and setup flows.

---

## 5. Enterprise Document Register (Doc In/Out)
- **Schema**: `src/db/schema/doc-register.ts`
- **API**: `/api/doc-in-out`
- **Features**:
  - Inward/outward dispatch register tracking physical and digital client documents.
  - Sender/receiver timestamps, courier tracking numbers, and handover acknowledgments.

---

## 6. Digital Signature Certificates (DSC)
- **Schema**: `src/db/schema/dsc.ts`
- **API**: `/api/dsc`
- **Features**:
  - Tracks physical USB token locations and expiration dates for client digital signatures.
  - Automated alerts before DSC tokens expire.

---

## 7. Licenses & Vendors Management
- **Schema**: `src/db/schema/licenses.ts`, `src/db/schema/vendors.ts`
- **API**: `/api/licenses`, `/api/vendors`
- **Features**:
  - Software and government license expiry tracking with renewal workflows.
  - Approved vendor database with contact profiles and contract terms.

---

## 8. File Explorer & BYOS (Bring Your Own Storage)
- **Schema**: `src/db/schema/file-explorer.ts`, `src/db/schema/storage.ts`
- **Features**:
  - Indian Financial Year folder organization: `Customers/{Customer Name} ({id})/FY YYYY-YY/`.
  - Google Drive OAuth integration (`drive.file` scope) with metadata caching in PostgreSQL.

---

## 9. Delegation & Workload Tracking
- **Schema**: `src/db/schema/delegation.ts`, `src/db/schema/workload.ts`
- **Features**:
  - Enforced handoff reasons when delegating tasks to teammates.
  - Sharing work with **other organizations** is a separate model: see [Collaboration Between Organizations](/features/collaboration).
  - Capacity calculation supporting multi-assignee task distribution.
