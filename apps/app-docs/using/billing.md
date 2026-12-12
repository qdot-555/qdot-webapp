# Billing

The **Billing** app (`/billing`) brings GST-compliant sales documents, delivery challans, payment collection, and compliance exports into your organization workspace.

![Billing dashboard overview showing FY 2026-27 metrics and recent invoices](/screenshots/billing-dashboard.png)

> [!NOTE]
> Billing is only available inside an **organization workspace** (invoices and challans are raised against your organization's customers and GST registration). If you open `/billing` from a personal workspace, TaskPilot prompts you to switch to or create an organization.

---

## Navigation tabs

Every Billing screen shares the top navigation bar:

| Tab | Route | Purpose |
|---|---|---|
| **Dashboard** | `/billing` | Financial year totals, overdue alerts, quick-create buttons, and recent invoices. |
| **Invoices** | `/billing/invoices` | Search, filter, create, edit, issue, print, export, and collect payments on sales bills. |
| **Quotations** | `/billing/quotations` | Send estimates, mark declined/reopen, and convert accepted quotes into invoices. |
| **Credit notes** | `/billing/credit-notes` | Reduce the payable value of an issued invoice (returns, post-sale discounts, rate corrections). |
| **Debit notes** | `/billing/debit-notes` | Increase the payable value of an issued invoice (underbilling, upward price revision). |
| **Delivery challans** | `/billing/delivery-challans` | Move goods under CGST Rule 55 (approval, job work, SKD/CKD lots, exhibition, own use) and track delivery/returns. |
| **Payments** | `/billing/payments` | Reconcile all recorded receipts across UPI, cash, card, bank transfer, cheque, EMI, and TDS. |
| **Settings** | `/billing/settings` | Configure invoice templates, custom fields, prefixes/suffixes, default notes/terms, bank/UPI details, logo, and signature. |

---

## What the Dashboard shows (`/billing`)

### Quick-create header buttons

Shown in the top-right of the Overview header when your role permits creating documents:

| Button | Destination | What it does |
|---|---|---|
| **+ Delivery challan** | `/billing/delivery-challans/new` | Opens the delivery challan editor. |
| **+ Quotation** | `/billing/quotations/new` | Opens the quotation editor. |
| **+ Invoice** | `/billing/invoices/new` | Opens the sales invoice editor. |

### Summary tiles

| Tile | What it counts | Click action |
|---|---|---|
| **Sales this year** | Total value of active (non-draft, non-cancelled) invoices in the current Indian financial year (`FY YY-YY`), plus invoice count and current-month sales. | Opens `/billing/invoices`. |
| **Received this year** | Total payments recorded against invoices in the current financial year, plus total GST billed (`CGST + SGST + IGST + Cess`). | Opens `/billing/payments`. |
| **To collect** | Total unpaid balance across **all** financial years (`payable - paid`, adjusted for credit/debit notes). | Opens `/billing/invoices?status=unpaid&fy=`. |
| **Overdue** | Total unpaid balance on active invoices whose **Due date** is earlier than today (IST), plus overdue count. | Opens `/billing/invoices?status=overdue&fy=`. |

### Recent invoices table

Lists up to the most recent invoices with quick inline actions:

| Column / Action | Description |
|---|---|
| **Number** | Click the invoice number (e.g. `INV/26-27/0002`) to open its full detail page (`/billing/invoices/[id]`). |
| **Customer** | Customer name and GSTIN or phone number. |
| **Date / Due** | Issue date and payment due date (highlighted in red when overdue). |
| **Amount / Balance** | Invoice total and remaining unpaid balance. |
| **Status** | `Paid`, `Partially paid`, `Unpaid`, `Overdue`, `Draft`, or `Cancelled`. |
| **Record** (`₹`) | Opens the **Record payment** drawer for active invoices with a balance due. |
| **Preview** (eye icon) | Opens the quick preview modal with copy selection, Email, WhatsApp, Download, and Print. |
| **More actions** (`⋯`) | Opens **Open**, **Download PDF**, **Print preview**, and **GST Compliance & Exports** (`.xlsx`, e-Invoice JSON, GSTR-1 JSON, GST XML). |
| **View all** | Jumps to `/billing/invoices`. |

---

## Permissions by role

| Action | Owner / Admin | Member | Viewer |
|---|---|---|---|
| View dashboard, lists, documents, PDFs, exports | Yes | Yes | Yes |
| Create, edit, duplicate, issue, discard drafts, record payments, convert quotes/challans | Yes | Yes | No |
| Edit issued document number | Yes | No | No |
| Cancel an issued document | Yes | No | No |
| Delete a recorded payment | Yes | No | No |
| Change **Billing Settings** (`/billing/settings`) | Yes | No | No |

---

## Billing guides

- [Invoices](/using/billing-invoices) — Creating, saving as draft vs issuing, editing, deleting/cancelling, PDFs, sharing, and GST exports
- [Quotations](/using/billing-quotations) — Estimates, declining/reopening, and converting to invoices
- [Credit & Debit Notes](/using/billing-notes) — Adjusting issued invoices and creditable balance rules
- [Delivery Challans](/using/billing-challans) — Rule 55 purposes, delivery & return tracking, triplicate copies, and invoicing
- [Payments, Billing Settings & Subscriptions](/using/billing-payments-and-settings) — Receipts, templates, custom fields, numbering series, bank/UPI, and organization plans
