# Invoices

Invoices live under **Billing → Invoices** (`/billing/invoices`). Use them to raise GST Tax Invoices, Bills of Supply, Reverse Charge invoices, and Export invoices (with IGST or under LUT/Bond), track unpaid balances, share PDFs, and export GST compliance payloads.

![Invoices list showing status filter pills, search bar, financial year filter, table, and actions](/screenshots/billing-invoices-list.png)

---

## Invoices list (`/billing/invoices`)

### Header & filter controls

| Control | What it does |
|---|---|
| **Document settings** | Opens `/billing/settings` to configure templates, numbering prefixes/suffixes, custom fields, and bank details. |
| **+ Create invoice** | Opens `/billing/invoices/new` (visible if your role can edit). |
| **Status pills** | Filter by **All**, **Pending**, **Partially paid**, **Overdue**, **Paid**, **Cancelled**, or **Drafts**. Each pill shows the matching count for the selected financial year. |
| **Search box** | Searches by invoice number, customer name, phone number, or GSTIN (debounced, updates URL `?q=`). |
| **Financial year selector** | Switches between the current FY, the previous 3 FYs, or **All years** (`?fy=`). |

### Row columns, action icons, and summary bar

| Control | What it does |
|---|---|
| **Bill # link** (`INV/26-27/0002` or `Draft`) | Opens the full invoice detail page (`/billing/invoices/[id]`). |
| **Record payment** (green `₹` icon) | Appears on active invoices with a pending balance. Opens the [Record payment drawer](/using/billing-payments-and-settings#record-a-payment-via-drawer). |
| **View** (eye icon) | Opens the [Invoice preview dialog](#preview-dialog-and-sharing). |
| **Send** (paper-plane icon) | Shown on issued (non-draft) invoices; opens the preview dialog where **Email** and **WhatsApp** buttons are ready to send. |
| **More actions** (`⋯` button) | Opens the row context menu (described below). |
| **Footer totals (`Total`, `Paid`, `Pending`)** | Sums all non-draft, non-cancelled invoices in the current list view (converting foreign-currency invoices to INR when multiple currencies appear). |
| **Pagination (`< 1/N >`)** | Appears when the filtered list has more than 25 rows (up to 500 latest rows per query; narrow by FY or search for older bills). |

### Row **More actions** (`⋯`) menu

![Row More actions dropdown showing Open, Edit, PDF, Print, GST Compliance Exports, Duplicate, and Edit date](/screenshots/billing-invoices-actions-menu.png)

| Menu item | Availability | What it does |
|---|---|---|
| **Open** | All rows | Navigates to `/billing/invoices/[id]`. |
| **Edit** | Drafts and active invoices without issued credit/debit notes | Navigates to `/billing/invoices/[id]/edit`. |
| **Download PDF** | All rows | Generates and downloads the PDF (`Customer` copy by default). Shows a spinner on the row while rendering. |
| **Print preview** | All rows | Navigates to `/billing/invoices/[id]?print=1` and opens the browser print dialog once loaded. |
| **Download GST Excel (.xlsx)** | Issued invoices | Exports GSTR-1 Offline Tool compatible Excel workbook. |
| **Download e-Invoice JSON** | Issued invoices | Exports IRP / GSP `INV-01` JSON payload. |
| **Download GSTR-1 JSON** | Issued invoices | Exports GST portal GSTR-1 return payload. |
| **Download GST XML** | Issued invoices | Exports `INV-01` standard XML file. |
| **Duplicate** | All rows (when role can edit) | Creates a new copy with today's date (and next number or draft as applicable) and opens it. |
| **Edit date** | Non-cancelled rows (when role can edit) | Opens the [Edit Invoice Date dialog](#edit-invoice-date-dialog) without opening the full editor. |

---

## How to create an invoice (`/billing/invoices/new`)

1. Open **Billing → Invoices** and click **+ Create invoice** (or click **+ Invoice** on the Billing Dashboard).
2. **Select Customer:** Search by customer name, company name, or GSTIN. Optionally tick **Ship to a different address** to enter a separate consignee name, address, phone, and state.
3. **Set Invoice metadata:**
   - **Invoice number:** Leave blank to auto-assign the next number on issue (e.g., `INV/26-27/0003`), or type a custom number (up to 16 letters, numbers, `-`, or `/`).
   - **Invoice date & Due date:** Defaults to today (IST) and your configured default due days (e.g., 15 days).
   - **Supply type:** Choose **Tax invoice**, **Bill of supply**, **Tax invoice (reverse charge)** (if enabled in company settings), **Export with IGST**, or **Export under LUT or bond** (adds **LUT or bond reference**). If your organization has no GSTIN, only **Bill of supply** is available.
   - **Supplied from GSTIN / Prefix / Suffix:** Shown when multiple GST registrations, prefixes, or suffixes are configured in Billing Settings.
   - **Place of supply:** Determines intra-state (`CGST + SGST`) vs inter-state (`IGST`). Automatically set to **Foreign Country** for exports.
   - **Currency:** Defaults to **INR**. Switching to a foreign currency automatically fetches the exchange rate (with an option to refresh or type a manual rate).
   - **Reference:** Optional PO or order reference.

![Create invoice top section showing customer picker, e-invoicing notice, dates, supply type, place of supply, and currency](/screenshots/billing-invoice-new.png)

> [!IMPORTANT]
> If **E-invoicing** is turned on for the selected GST registration in company settings, TaskPilot displays an amber notice because IRN generation is not performed in-app; you can still **Save as draft**, or turn e-invoicing off for that registration if you intend to issue directly here.

4. **Add Products & Services, Charges, and Non-GST Expenses:**
   - Search and add existing catalogue items via **Search or scan for existing products** → **+ Add to bill** (or click **+ Add new product?**), or click **+ Blank line** to enter an ad-hoc item.
   - For each line, enter **Item name**, **Description**, **HSN/SAC**, **Qty**, **Unit**, **Price** (toggle **Incl. tax** if your unit price already includes GST), **Disc %**, and **GST** rate.
   - Click **> More details** on any line to set **Section** (grouping heading on print), **Period** (e.g., `Oct 2026`), **Cess %**, or line-level custom fields.
   - Use **Discount % on all items** at the top-right of the table to apply a uniform percentage discount across all lines, or click the trash icon on a line to remove it (at least 1 line must remain).
   - Under **Additional charges**, click a quick chip (`+ Shipping charges`, `+ Packing charges`, `+ Delivery charges`, `+ Installation`) or **+ Charge** (up to 10) for taxable extra charges.
   - Under **Expenses paid on behalf of customer (non-GST)**, click a chip (`+ Stamp duty`, `+ Registration fee`, `+ Courier`, or `+ Govt. filing fee`) or **+ Expense** (up to 20) for pure-agent disbursements added after tax.

![Invoice editor line items, additional charges, non-GST expenses, notes, terms, totals summary, and sticky action bar](/screenshots/billing-invoice-editor-lines.png)

5. **Review Notes, Terms, Extra Discount & Totals:**
   - **Notes** and **Terms** pre-fill from Billing Settings and can be edited per invoice.
   - In **Invoice calculation**, toggle **Extra discount** between flat currency (`₹`) and percentage (`%`) applied before tax, and verify `Subtotal`, `Taxable amount`, `CGST/SGST` or `IGST`, `Cess`, `Round off`, amount in words, and `Total invoice amount`.
6. **Optional Transport & E-way bill / Inline Payment:**
   - Expand **E-way bill & transport (optional)** to enter `Mode of transport`, `LR / RR / AWB number & date`, `E-way bill number` (12 digits) & date, `Vehicle number`, `Transporter name`, `Transporter ID / GSTIN`, and `Distance (km)`.
   - On new invoices, tick **Add payment (money received now)** to record a counter-sale payment immediately: leave **Mark as fully paid** checked for full payment, or uncheck it to enter a partial **Amount received**, **Payment date**, **Reference** (UTR / cheque no.), and **Payment type** chip (`UPI`, `Cash`, `Card`, `Net Banking`, `Cheque`, `EMI`, `TDS`, `Bank transfer`, `Other`).

![E-way bill & transport fields, Add payment inline section, and sticky footer action bar](/screenshots/billing-invoice-new-transport-payment.png)

7. **Save or Issue using the sticky bottom bar:**

| Button | What it does |
|---|---|
| **Cancel** | Discards unsaved form edits and returns to the previous screen. |
| **Save as draft** | Saves the invoice with status `Draft` and **no official number** (`DRAFT-...`). Does not lock supply type, currency, or appear in live sales totals. |
| **Save and print** | Saves (and issues) the invoice, opens `/billing/invoices/[id]?print=1`, and triggers the print dialog. |
| **Save** (or **Issue invoice** when editing a draft) | Issues the invoice immediately, assigns the next sequential number (or your custom number), locks supply/tax snapshot, and opens the detail page. |

---

## Invoice detail page (`/billing/invoices/[id]`)

![Invoice detail page showing header actions, Reconciliation summary, Payment history, Supply facts, and live printable preview](/screenshots/billing-invoice-detail.png)

### All buttons on an **Issued** invoice

| Button / Area | Who sees it | What it does |
|---|---|---|
| **← Invoices** | Everyone | Returns to `/billing/invoices`. |
| **Edit date** | Editors (non-cancelled) | Opens the [Edit Invoice Date dialog](#edit-invoice-date-dialog). |
| **Record payment** | Editors (active, balance > 0) | Opens the [Record payment drawer](/using/billing-payments-and-settings#record-a-payment-via-drawer). |
| **Duplicate** | Editors | Clones the invoice into a new copy and opens it. |
| **Edit** | Editors (when editable) | Opens `/billing/invoices/[id]/edit`. *(Hidden if active credit/debit notes exist against the invoice.)* |
| **Email** | Everyone (non-draft) | Opens your mail client (`mailto:`) pre-addressed to the customer with invoice number, total, and balance due. |
| **WhatsApp** | Everyone (non-draft) | Opens WhatsApp (`wa.me`) pre-filled with a summary message for the customer's phone number. |
| **Download ▾** | Everyone | Dropdown with **PDF Document**, **GST Excel (.xlsx)**, **e-Invoice JSON (INV-01)**, **GSTR-1 JSON**, and **GST Invoice XML**. |
| **Print** | Everyone | Prints the selected copies (`Customer`, `Transport`, `Supplier`) using the browser print layout. |
| **Cancel** | **Owners / Admins only** | Cancels the invoice **only if `amountPaid == 0` and no active credit/debit notes exist**. The invoice number remains used and the record stays marked `Cancelled` for audit compliance. |
| **Copies checkboxes** (`Customer`, `Transport`, `Supplier`) | Everyone (issued invoices) | Selects which GST triplicate copies are included in **Print** and **Download → PDF Document**. At least one copy stays checked. |
| **Delivery challan** | Editors (active invoices) | Opens `/billing/delivery-challans/new?invoice=[id]` pre-filled with this invoice's customer, items, and reference. |
| **Record another payment** | Editors (balance > 0) | Inside **Payment history**, opens the Record payment drawer. |
| **Delete** (on a payment item) | **Owners / Admins only** | Deletes that payment entry after confirmation and restores the invoice's balance due. |
| **Create credit note** / **Create debit note** | Editors (active invoices) | Opens `/billing/credit-notes/new?invoice=[id]` or `/billing/debit-notes/new?invoice=[id]` under **Credit and debit notes**. |

### Draft invoice actions (`/billing/invoices/[draftId]`)

![Draft invoice detail page showing Issue invoice and Discard draft buttons](/screenshots/billing-invoice-draft.png)

Draft invoices have two extra lifecycle buttons:

| Button | What it does |
|---|---|
| **Issue invoice** | Assigns the official sequential invoice number, changes status from `Draft` to `Unpaid` (active), and includes it in financial totals. |
| **Discard draft** | **Permanently deletes** the draft after confirmation (`"Discard this draft? It has no number yet, so nothing is left behind."`) and returns to `/billing/invoices?status=draft`. |

---

## How to update (edit) an invoice (`/billing/invoices/[id]/edit`)

![Edit invoice form showing editable fields vs locked fields on an issued invoice](/screenshots/billing-invoice-edit.png)

1. Open an invoice and click **Edit** (or choose **Edit** from the `⋯` menu in the Invoices list).
2. **What you can change on a Draft:** Everything — customer, supply type, GST registration, place of supply, currency, dates, lines, charges, expenses, notes, terms, and transport.
3. **What is locked vs editable on an Issued invoice:**
   - **Editable:** Customer details (within limits), **Invoice date** (must stay within the same Financial Year `FY YY-YY`), **Due date**, **Reference**, **Products & Services**, **Additional charges**, **Non-GST expenses**, **Notes**, **Terms**, **Transport**, and **Custom fields**. **Invoice number** can only be edited by Owners/Admins.
   - **Locked after issue:** **Supply type**, **GST registration**, **Prefix/Suffix**, **Place of supply**, and **Currency** cannot be changed once issued. If any of those were wrong, cancel the invoice (or raise a credit note if payments/notes exist) and issue a new one.
   - **Invoices with issued credit/debit notes:** Cannot be edited directly; raise another credit/debit note to adjust them.
4. Click **Save** (or **Save and print**) in the sticky footer bar to commit changes.

### Edit Invoice Date dialog

![Edit Invoice Date dialog showing Issue Date, Payment Due Date, and FY restriction notice](/screenshots/billing-edit-date-dialog.png)

Use **Edit date** (in the invoice header or row `⋯` menu) to quickly adjust **Issue Date** and **Payment Due Date** without opening the full editor. For issued documents, the Issue Date must remain inside the document's Financial Year, and Due Date must be on or after the Issue Date.

---

## How to delete or cancel an invoice

TaskPilot distinguishes between **unnumbered drafts** and **numbered issued invoices** to protect GST sequential numbering:

- **To delete a draft:** Open the draft invoice and click **Discard draft**, then confirm. The draft is permanently deleted and consumes no invoice number.
- **To cancel an issued invoice:**
  1. Ensure **0 payments** are recorded (Owners/Admins must first delete any recorded payments in **Payment history**) and **no active credit or debit notes** are linked to it.
  2. Sign in as an **Owner** or **Admin** (`canManage`).
  3. Open the invoice detail page and click **Cancel** (red button in the top action bar), then confirm.
  4. The invoice status changes to **Cancelled**; its number remains permanently reserved in the series for GST audit compliance.

---

## Preview dialog and sharing

![Invoice preview dialog showing copy checkboxes, Delivery challan shortcut, Edit, Email, WhatsApp, Download, and Print](/screenshots/billing-preview-dialog.png)

Clicking the **View** (eye) or **Send** (paper-plane) icon from the Dashboard or Invoices list opens the **Invoice preview** modal without leaving the list:

- **Copy checkboxes (`Customer`, `Transport`, `Supplier`):** Choose which copies to print or include in PDF download.
- **Delivery challan:** Quickly create a challan pre-filled from this invoice.
- **Edit / Email / WhatsApp / Download ▾ / Print:** Same actions as the full detail page, right inside the modal.
