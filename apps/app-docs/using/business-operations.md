# Organization Operations

The **Operations** section inside **Organization Settings** groups administrative registries and workflow defaults that support daily execution across boards: **Client**, **Vendor**, **Task**, **Doc In-Out**, **DSC**, **Licenses**, and **Billing**.

## Open the Operations sidebar

1. Open the **App Drawer** (grid icon) → **Organization** (or select any workspace → settings gear).
2. In the left navigation bar, click **Operations** to expand its sub-items:
   - **Client** (`/settings/client`)
   - **Vendor** (`/settings/vendor`)
   - **Task** (`/settings/task`)
   - **Doc In-Out** (`/settings/doc-in-out`)
   - **DSC** (`/settings/dsc`)
   - **Licenses** (`/settings/licenses`)
   - **Billing** (`/settings/billing`)

::: info UI note on operational registries
For **Vendor**, **Doc In-Out**, **DSC**, and **Licenses**, the table toolbar/empty states reference **Add Vendor**, **Log Document**, **Add Certificate**, and **Add License** actions, though those header buttons are currently omitted by the shared `SettingsPageLayout` shell (`showHeader` defaults to `false`). Row deletion works directly from the **Actions** column once records exist.
:::

---

## Client (`/settings/client`)

Opening **Client** automatically redirects to **Customer Management** (`/settings/customers`) in the active workspace so client profiles, GSTINs, opening balances, and Customer Portal invitations stay consolidated in one screen.

See [Customers](/using/customers) for step-by-step instructions on creating, editing, removing, restoring, and inviting clients.

---

## Vendor Management (`/settings/vendor`)

![Organization Settings Vendor page showing the vendor search bar and directory table columns](/screenshots/operations-vendor.png)

**Vendor** (`/settings/vendor`) tracks suppliers, contractors, service providers, procurement terms, and tax identifiers.

| Control / Column | What it does |
|---|---|
| **Search vendors by name, GSTIN, PAN...** | Debounced search input filtering the vendor directory by supplier name or tax numbers. |
| **Vendor Name** | Legal name of the supplier or service provider. |
| **Contact Person** | Primary point of contact for procurement or billing. |
| **Email & Phone** | Stacked vendor email and phone number. |
| **GSTIN / PAN** | Monospace GST and PAN identifiers for compliance and payables. |
| **Services / Goods** | Description of goods or services provided (e.g., *Cloud Hosting, Hardware*). |
| **Payment Terms** | Contractual payment schedule (defaults to `Net 30`). |
| **Actions** (`Trash` icon) | Prompts for confirmation (`Are you sure you want to delete this vendor?`) and deletes the vendor record. |

When creating a vendor record via the **Add New Vendor** form (when exposed or imported), TaskPilot stores `Vendor / Supplier Legal Name` *(required)*, `Contact Person`, `Phone Number`, `Email Address`, `GSTIN`, `PAN`, `Payment Terms`, and `Goods / Services`.

---

## Task Settings & Workflow Defaults (`/settings/task`)

![Organization Settings Task defaults page showing Default Priority, Auto Due Date, Auto-archive, and member board creation controls](/screenshots/operations-task.png)

**Task** (`/settings/task`) configures workspace-wide defaults applied when team members create cards and manage boards.

### Controls & fields

| Section | Control | What it does |
|---|---|---|
| **Task Defaults** | **Default Priority** | Pre-selects the initial urgency on quick-added tasks: **Low**, **Medium (Recommended)**, **High**, or **Urgent**. |
| **Task Defaults** | **Auto Due Date (Days from Creation)** | Sets how many calendar days after task creation (`0–365`, default `3`) a task's automatic due date is calculated. |
| **Board & Cleanup Automation** | **Auto-archive completed tasks after (Days)** | Threshold (`1–365`, default `30`) after which completed cards are archived from active board columns to keep boards fast. |
| **Board & Cleanup Automation** | **Allow standard members to create new boards** | Checkbox (checked by default) allowing **Members** to create Kanban boards; uncheck to restrict board creation to **Admins** and **Owners**. |
| Footer | **Save Settings** | Persists all Task Defaults and Board Automation settings for the organization. |

### Update workflow defaults

1. Open **Organization Settings → Operations → Task** (`/settings/task`).
2. Adjust **Default Priority**, **Auto Due Date**, **Auto-archive completed tasks after (Days)**, or **Allow standard members to create new boards**.
3. Click **Save Settings** and confirm the success toast.

---

## Doc In-Out Register (`/settings/doc-in-out`)

![Doc In-Out Register showing expanded Operations sidebar, All/Inward/Outward filter tabs, and correspondence table](/screenshots/documents.png)

**Doc In-Out** (`/settings/doc-in-out`) maintains a chronological register of incoming and outgoing physical mail, courier parcels, and official correspondence.

| Control / Column | What it does |
|---|---|
| **All / Inward / Outward** tabs | Filters the register table between every entry, received correspondence (**Inward**), or dispatched items (**Outward**). |
| **Type** badge | Displays **Inward** (blue) or **Outward** (amber). |
| **Ref / Dispatch No.** | Monospace inward or outward reference identifier (for example `INW-2026-0042`). |
| **Subject** | Short description of the document (e.g., *Annual Audit Engagement Letter*). |
| **Sender / Recipient** | Originating organization/person and internal or external recipient. |
| **Mode & Tracking** | Delivery mode (**Courier**, **Speed Post / India Post**, **Hand Delivery**, or **Official Email**) alongside the AWB / tracking number. |
| **Date** | Entry date recorded for the dispatch or receipt. |
| **Actions** (`Trash` icon) | Prompts for confirmation and removes the correspondence record from the register. |

---

## Digital Signature Certificates — DSC (`/settings/dsc`)

![DSC certificate tracking page showing holder columns, expiry date column, and USB token storage location](/screenshots/operations-dsc.png)

**DSC** (`/settings/dsc`) tracks physical USB signing tokens, certificate holders, and expiration status across an organization.

| Column / Action | What it does |
|---|---|
| **Holder Name** | Full name of the director, partner, or authorized signatory holding the certificate *(required when adding)*. |
| **Designation** | Signatory title (e.g., *Director / Partner*). |
| **PAN** | Monospace PAN of the DSC holder. |
| **CA / Issuer** | Certifying authority such as *eMudhra*, *VSign*, or *Capricorn*. |
| **Valid Till** | Certificate expiry date used to calculate status automatically. |
| **Storage Location** | Physical vault or safe location where the USB token is kept (e.g., *Finance Safe Box #2*). |
| **Status** | Automatically computes **Valid** (emerald check badge) or **Expired** (red warning badge) based on **Valid Till**. |
| **Actions** (`Trash` icon) | Prompts for confirmation (`Delete this DSC certificate?`) and deletes the certificate row. |

---

## Licenses Management (`/settings/licenses`)

![Licenses management page showing license columns, renewal window, and expiry status](/screenshots/operations-licenses.png)

**Licenses** (`/settings/licenses`) centralizes statutory registrations, permits, and upcoming renewal reminder windows.

| Column / Action | What it does |
|---|---|
| **License Name** | Name of the license or registration (for example *FSSAI Central License*) *(required)*. |
| **License Number** | Monospace registration or permit number *(required)*. |
| **Issuing Authority** | Regulatory authority issuing the permit. |
| **Expiry Date** | Renewal deadline used to evaluate active vs expired status *(required)*. |
| **Renewal Window** | Lead-time reminder window displayed in days before expiry (default `30 days before`). |
| **Status** | Automatically displays **Active** or **Expired** relative to **Expiry Date**. |
| **Actions** (`Trash` icon) | Prompts for confirmation and removes the license entry. |

---

## Billing (`/settings/billing`)

**Organization Settings → Operations → Billing** (`/settings/billing`) hosts workspace billing and plan subscription details. For invoicing, quotations, credit/debit notes, delivery challans, payments, and GST numbering settings, see the dedicated [Billing guides](/using/billing).

![Organization Settings Billing subscription and invoices view](/screenshots/settings-billing-subscription.png)

---

## Related guides

- [Billing overview](/using/billing) — Full Billing app for invoices, quotations, notes, challans, and payments
- [Customers](/using/customers) — Create, update, remove, and invite clients to the portal
- [Organization](/using/organization) — Company profile, GST registrations, branches, and team setup
