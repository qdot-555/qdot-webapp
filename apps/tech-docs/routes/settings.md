# Settings & Administration Pages

TaskPilot provides comprehensive settings divided into Organization Administration (`settings/(organization)`) and Personal Settings (`settings/(personal)`).

## Organization Settings (18 Pages)

### 1. `/settings/organization` & `/settings/organization/hub`
- **Source**: `settings/(organization)/organization/page.tsx` & `hub/page.tsx`
- **Features**: General organization profile, company logo, PAN/GSTIN registration numbers, and verification status.

### 2. `/settings/organization/setup`
- **Source**: `settings/(organization)/organization/setup/page.tsx`
- **Features**: Step-by-step wizard for configuring branches, departments, and financial year start dates.

### 3. `/settings/organization-structure`
- **Source**: `settings/(organization)/organization-structure/page.tsx`
- **Features**: Visual tree editor for managing organizational hierarchy, branch offices, and department reporting lines.

### 4. `/settings/billing`
- **Source**: `settings/(organization)/billing/page.tsx`
- **Features**: Subscription tier, active seat counts, renewal invoices, and payment method details.

### 5. `/settings/client`
- **Source**: `settings/(organization)/client/page.tsx`
- **Features**: Customer portal configuration, custom client domain branding, and invitation template controls.

### 6. `/settings/customers`
- **Source**: `settings/(organization)/customers/page.tsx`
- **Features**: Master customer directory table with search, archive, restore, and CSV import.

### 7. `/settings/doc-in-out`
- **Source**: `settings/(organization)/doc-in-out/page.tsx`
- **Features**: Physical document register log table with courier tracking and handover notes.

### 8. `/settings/dsc`
- **Source**: `settings/(organization)/dsc/page.tsx`
- **Features**: Digital Signature Certificate token management, expiration calendar, and physical token vault location tracking.

### 9. `/settings/integrations` & `/settings/integrations/storage`
- **Source**: `settings/(organization)/integrations/page.tsx` & `storage/page.tsx`
- **Features**: Google Drive BYOS setup, OAuth connection, root folder picker, and sync diagnostics.

### 10. `/settings/licenses`
- **Source**: `settings/(organization)/licenses/page.tsx`
- **Features**: Software license key tracker, statutory compliance expirations, and renewal alerts.

### 11. `/settings/password`
- **Source**: `settings/(organization)/password/page.tsx`
- **Features**: Password change form and session timeout policies.

### 12. `/settings/task`
- **Source**: `settings/(organization)/task/page.tsx`
- **Features**: Default task settings: ticket ID prefix (e.g. `ACME-`), default priority, and default WIP limits.

### 13. `/settings/team` & `/settings/team-reports`
- **Source**: `settings/(organization)/team/page.tsx` & `team-reports/page.tsx`
- **Features**: Member invitation modal, role assignments (`admin`, `member`, `viewer`), and team attendance reports.

### 14. `/settings/vendor`
- **Source**: `settings/(organization)/vendor/page.tsx`
- **Features**: Vendor directory with GSTIN, contact emails, and payment terms.

### 15. `/settings/workload`
- **Source**: `settings/(organization)/workload/page.tsx`
- **Features**: Standard working hours per day, holiday calendar setup, and individual capacity overrides.

---

## Personal Settings (3 Pages)

### 1. `/settings`
- **Source**: `settings/(personal)/page.tsx`
- **Features**: Personal preferences: dark/light theme, email notifications, language.

### 2. `/settings/profile`
- **Source**: `settings/(personal)/profile/page.tsx`
- **Features**: Personal profile details (Display name, avatar image upload, phone number, bio).

### 3. `/settings/employee-profile`
- **Source**: `settings/(personal)/employee-profile/page.tsx`
- **Features**: Official employee ID, designation, reporting manager, and department info.

---

## Deep Links & Public Pages

- **`/`** (`src/app/page.tsx`): Product marketing landing page with feature walkthrough and CTA.
- **`/about`** (`src/app/about/page.tsx`): Platform overview and mission statement.
- **`/org/[identifier]`** (`src/app/org/[identifier]/page.tsx`): Dynamic deep link resolver that switches active workspace context or prompts for login.
- **`/invite/[token]`** (`src/app/invite/[token]/page.tsx`): Organization invitation acceptance landing.
- **`/profile/standalone`** (`src/app/profile/standalone/page.tsx`): Lightweight standalone user profile card for sharing.
