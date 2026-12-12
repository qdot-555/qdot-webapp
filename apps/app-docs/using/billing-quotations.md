# Quotations

Quotations (`/billing/quotations`) let you prepare estimates for customers, track whether they are open, declined, or converted, and turn accepted quotations into GST invoices in one click.

---

## Quotations list (`/billing/quotations`)

Go to **Billing → Quotations** (`/billing/quotations`):

| Control | What it does |
|---|---|
| **Document settings** | Opens `/billing/settings` (Quotation valid days and quotation prefix are configured there). |
| **+ Create quotation** | Opens `/billing/quotations/new` (for roles with edit access). |
| **Status pills** | Filter by **All**, **Open**, **Converted**, **Declined**, **Cancelled**, or **Drafts**. |
| **Search & FY filter** | Search by `Quote #`, customer name, phone, or GSTIN, and switch financial years. |
| **Row actions** | **View** (eye icon), **Send** (paper-plane icon), and **More actions (`⋯`)** (`Open`, `Edit`, `Download PDF`, `Print preview`, `Duplicate`, `Edit date`). |

---

## How to create a quotation (`/billing/quotations/new`)

![Create quotation form showing Customer picker, Quotation number, Quotation date, Valid till, Place of supply, Currency, and Additional details](/screenshots/billing-quotation-new.png)

1. Click **+ Create quotation** (or **+ Quotation** on the Billing Dashboard).
2. Select a **Customer** (shipping address is omitted on quotations; you can add it when converting to an invoice).
3. Review **Quotation number** (auto-assigned on issue, e.g. `QT/26-27/0001`), **Quotation date**, and **Valid till** (defaults to `Quotation valid for (days)` in Billing Settings, e.g., 30 days).
4. Set **Place of supply**, **Currency** (INR or foreign currency), optional **Reference** (PO / inquiry number), and any enabled **Additional details** custom fields.
5. Add **Products & Services**, **Additional charges**, **Notes**, **Terms**, and **Extra discount** just like an invoice.
6. In the sticky bottom bar, choose:
   - **Cancel** — discard unsaved edits.
   - **Save as draft** — save without consuming a quotation number.
   - **Save and print** — issue and open print preview.
   - **Save** — issue immediately with status **Open**.

---

## Quotation detail actions (`/billing/quotations/[id]`)

### On a **Draft** quotation
- **Issue quotation** — assigns the `QT/...` number and sets status to **Open**.
- **Discard draft** — permanently deletes the unnumbered draft after confirmation.
- **Edit**, **Duplicate**, **Edit date**, **Download**, **Print**.

### On an **Open** quotation

| Button | What it does |
|---|---|
| **Convert to invoice** | Creates a **new Draft invoice** pre-filled with the quotation's customer, items, charges, notes, and terms, marks the quotation **Converted**, links both documents (`Converted to invoice ...` / `Made from quotation ...`), and opens the new invoice so you can review and issue it. |
| **Mark declined** | Marks the quotation **Declined** if the customer rejected the estimate. |
| **Edit** | Opens `/billing/quotations/[id]/edit` to revise prices, quantities, or validity. |
| **Email / WhatsApp / Download / Print / Duplicate / Edit date** | Share PDFs, print, clone, or adjust dates. |
| **Cancel** *(Owners / Admins only)* | Marks the quotation **Cancelled** while retaining its number for records. |

### On a **Declined** quotation
- **Reopen** — returns the quotation from `Declined` back to `Open` so it can be edited or converted to an invoice.
- **Edit**, **Duplicate**, **Edit date**, or **Cancel** (Owners/Admins).

---

## How to update or delete a quotation

- **Update:** Open any **Draft**, **Open**, or **Declined** quotation and click **Edit** (or `⋯ → Edit` from the list). Make changes and click **Save**. (`Converted` and `Cancelled` quotations cannot be edited.)
- **Delete / Cancel:**
  - **Draft:** Click **Discard draft** and confirm to permanently delete it.
  - **Issued (`Open` or `Declined`):** Owners/Admins click **Cancel** and confirm to mark it `Cancelled` without deleting its sequential number.
