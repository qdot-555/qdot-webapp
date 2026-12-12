# Payments, Billing Settings & Subscriptions

This guide covers collecting and reconciling payments (`/billing/payments`), configuring invoice templates, custom fields, numbering, and bank details (`/billing/settings`), and viewing organization subscription plans (`/settings/billing`).

---

## Recording & managing payments

You can record payments against an active invoice in three places:

1. **Inline during creation:** On `/billing/invoices/new`, check **Add payment (money received now)** at the bottom of the editor (ideal for counter sales).
2. **From the Billing Dashboard or Invoices list:** Click **Record** (`₹`) on any unpaid or partially paid invoice row.
3. **From the Invoice detail page:** Click **Record payment** in the top action bar or **Record another payment** inside the **Payment history** card.

### Record payment drawer

![Record payment side drawer showing amount, remaining balance calculation, payment date, payment type chips, reference, and notes](/screenshots/billing-record-payment.png)

| Field / Button | What it does |
|---|---|
| **Amount to be recorded** | Pre-filled with the current balance due. Enter a smaller amount for a partial payment; **Pending after this** updates live. Cannot exceed the balance due. |
| **Payment date** | Must be on or after the invoice's issue date and not in the future (IST). |
| **Payment type chips** | Choose **UPI**, **Cash**, **Card**, **Net Banking**, **Cheque**, **EMI**, **TDS**, **Bank transfer**, or **Other**. |
| **Reference** | Optional UTR, transaction ID, or cheque number (up to 100 characters). |
| **Notes** | Optional internal memo (up to 500 characters). |
| **Cancel / Record payment** | Closes without saving, or saves the receipt and updates invoice status (`Partially paid` or `Paid`). |

### Deleting a payment

- Only **Owners and Admins** can delete a recorded payment.
- Open the invoice (`/billing/invoices/[id]`), locate the entry under **Payment history**, click **Delete**, and confirm. The invoice balance due recalculates immediately.

---

## Payments & receipts register (`/billing/payments`)

![Payments & receipts page showing monthly/yearly metrics, payment mode chips, date range filter, and empty/receipts register](/screenshots/billing-payments.png)

| Control | What it does |
|---|---|
| **+ Record payment** | Shortcut to `/billing/invoices?status=unpaid&fy=` so you can pick an unpaid invoice and record a receipt. |
| **Summary cards** | **Received this month**, **Received this year** (with GST billed), and **Pending settlement** (clickable shortcut to unpaid invoices across all years). |
| **Mode filter chips** | Filter receipts by **All modes** or a specific payment mode (`UPI`, `Cash`, `Card`, `Net Banking`, `Cheque`, `EMI`, `TDS`, `Bank transfer`, `Other`). |
| **From / To dates** | Filter receipts by payment date range. |
| **Receipts table** | Shows `Date`, `Customer`, clickable `Invoice` link, `Mode`, `Reference`, `Amount`, and a quick **Download PDF** icon for that invoice. |

---

## Billing Settings (`/billing/settings`)

> [!NOTE]
> Everyone in the organization can view Billing Settings, but only **Owners and Admins** can edit or save changes. Every tab uses the sticky bottom bar (**Discard changes** and **Save settings**) when unsaved changes exist.

### 1. Templates tab

![Billing Settings Templates tab showing live sample previews of the 15 base templates and In use badge](/screenshots/billing-settings-templates.png)

- **15 base templates** (`Modern`, `Vintage`, `MRP + Discount`, `Elegant`, `Service template`, `Landscape template`, `Evergreen`, `Elegant with images`, `Classic`, `Compact`, `Bill to / Ship to`, `Legend`, `Service template 2`, `genZ`, `Professional`) plus any custom saved templates (`Mine`).
- **Card actions:**
  - **Double-click thumbnail** or click **Preview** — opens a full-size preview dialog with **Customize** and **Use this template**.
  - **Use this template** — sets the template as the default for new/draft invoices.
  - **Customize** — scrolls to the customizer below to adjust accent color, columns, header/footer options, and margins on a live sample preview.
  - **Save as my template** — saves your customized layout as a reusable named template (up to the workspace limit); custom templates also have a trash icon to delete them.
  - **Reset to defaults** — restores a base template's default styling options.

### 2. Custom fields tab

![Billing Settings Custom fields tab showing Suggested fields toggles and Your custom fields list](/screenshots/billing-settings-custom-fields.png)

- **Suggested fields:** Toggle ready-made fields (`Buyer's order number`, `Purchase order date`, `Delivery note number`, `Salesperson`, `Project or cost centre`, `Serial or batch`, `Warranty until`) on or off.
- **Your custom fields (up to 12):**
  - Click **+ Add custom field** (or the **Edit** pencil icon on an existing field) to set `Label`, `Type` (`Text`, `Number`, `Date`, `Dropdown`), `Placement` (`Once on the invoice` vs `On every line`), `Choices` (for dropdowns), `Default value`, **Print on invoice**, and **Required before issue**.
  - Use the row switch to enable/disable a field without deleting it, or the trash icon to remove it. *(Already-issued invoices preserve the labels they were issued with.)*

### 3. Prefixes and suffixes tab

![Billing Settings Prefixes and suffixes tab showing prefixes, default radio, next number counter, and suffixes](/screenshots/billing-settings-numbering.png)

Configure independent numbering series for **Invoices**, **Credit notes**, **Debit notes**, **Delivery challans**, and **Quotation numbers**:

- **Prefixes:** Numbers format as `PREFIX/YY-YY/NNNN` (within the 16-character GST limit). Click **+ Add prefix** to maintain multiple series (e.g., per branch or GSTIN when multiple registrations exist), pick the **Default** radio button, or click the trash icon to delete an unused prefix.
- **Next number & Set next number:** After saving a prefix, adjust the **Next number** counter (`1–9999`) and click **Set next number** immediately without waiting for the bottom Save bar.
- **Suffixes:** Click **+ Add suffix** (up to 4 characters) and mark a **Default** suffix to append after the running number.
- **Quotation prefix:** Single prefix used for all quotations (`QT/YY-YY/NNNN`).

### 4. Notes and terms tab

![Billing Settings Notes and terms tab showing default Notes, Terms, due days, validity days, and round-off toggle](/screenshots/billing-settings-notes.png)

- **Notes & Terms:** Default text automatically filled into every new invoice and quotation (editable per document).
- **Invoice due after (days):** Default due-date offset (`0–365`) on new invoices.
- **Quotation valid for (days):** Default validity offset (`0–365`) on new quotations.
- **Round totals to the nearest rupee:** Automatically rounds invoice totals to whole rupees and records the rounding adjustment line.

### 5. Business and bank tab

![Billing Settings Business and bank tab showing company profile snapshot, GST state selector, and bank/UPI fields](/screenshots/billing-settings-business.png)

- **Your business on invoices:** Read-only summary of **Name**, **GSTIN**, **Address**, and **GST state** pulled from [Organization Settings → Company Profile](/using/organization) (click the link to edit company legal details).
- **GST state:** Override seller GST state if needed, or leave as **From company GSTIN**.
- **Bank and UPI details:** Enter `Account holder name`, `Account number`, `IFSC` (auto-looks up `Bank name` and `Branch`), and `UPI ID` printed on invoices.
- **Logo & Signature:** Upload a transparent PNG **Logo** (falls back to the organization profile logo URL if empty) and an **Authorised signatory** signature image printed at the bottom of invoices and quotations.

---

## Organization Subscription & Plan Billing (`/settings/billing`)

![Organization Settings Billing & Subscriptions page showing active plan, tier comparison cards, and billing history](/screenshots/settings-billing-subscription.png)

Separate from customer invoicing (`/billing`), **Organization Settings → Operations → Billing** (`/settings/billing`) manages your TaskPilot workspace subscription:

- **Active Plan card:** Displays your current tier (`Starter`, `Professional`, or `Enterprise`), status badge, renewal cadence, active seats, storage engine, and currency.
- **Available Plans:** Compare plan limits and click **Manage Details** or **Upgrade to Professional / Enterprise**.
- **Billing History & Invoices:** View past TaskPilot subscription invoices and click the download action to download a PDF copy.
