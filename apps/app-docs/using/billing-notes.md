# Credit & Debit Notes

**Credit notes** (`/billing/credit-notes`) and **Debit notes** (`/billing/debit-notes`) are GST adjustment documents raised **against one specific issued invoice**.

- **Credit note (`CN/...`):** Reduces the amount the customer owes (for example, goods returned, post-sale discount, or excess tax/rate billed).
- **Debit note (`DN/...`):** Increases the amount the customer owes (for example, upward price revision, short-billed quantity, or undercharged tax).

Both follow the parent invoice's customer, GST registration, supply type, place of supply, and currency automatically.

---

## How to create a credit or debit note

You can start from either:
- **Method A (from the Invoice):** Open an issued invoice (`/billing/invoices/[id]`), scroll to **Credit and debit notes**, and click **Create credit note** or **Create debit note**.
- **Method B (from the Notes tab):** Open **Billing → Credit notes** (or **Debit notes**), click **+ Create credit note** (or **+ Create debit note**), search for the issued invoice, and click it in the chooser.

![Create credit note invoice chooser screen showing search and issued invoices](/screenshots/billing-credit-notes-chooser.png)

### Credit note editor (`/billing/credit-notes/new?invoice=[id]`)

![Create credit note editor showing Against invoice card, creditable room, Reason, locked supply/currency, and pre-filled lines](/screenshots/billing-credit-note-new.png)

1. Verify the **Against invoice** summary card:
   - Shows the parent invoice number, date, customer name, invoice total, and **how much can still be credited** (credit notes cannot exceed the invoice total minus any previously issued credit notes).
2. Enter a **Reason** (for example, `Goods returned` or `Rate difference`).
3. **Note number & date:** Leave **Credit note number** blank to auto-assign the next `CN/YY-YY/NNNN` number on issue, and verify the **Credit note date**.
4. **Locked fields:** **Supply type**, **Place of supply**, and **Currency** (with exchange rate) are inherited and locked to match the parent invoice.
5. **Adjust line items & charges:** The parent invoice's lines are pre-filled so you can remove unaffected lines or reduce quantities/prices to match the adjustment amount.
6. Click **Save as draft**, **Save and print**, or **Save** (issues immediately).

### Debit note editor (`/billing/debit-notes/new?invoice=[id]`)

![Create debit note editor showing Against invoice card, Reason, and Debit note number placeholder](/screenshots/billing-debit-note-new.png)

Follow the same steps as a credit note, entering the upward adjustment **Reason** (for example, `Price revised upward`) and the additional amount/items to charge.

---

## Lists and status tabs (`/billing/credit-notes`, `/billing/debit-notes`)

Both note lists provide:

| Control | What it does |
|---|---|
| **Status pills** | **All**, **Issued** (active), **Cancelled**, and **Drafts**. |
| **Search & FY filter** | Search by `Note #`, customer name, phone, or GSTIN, and switch financial years. |
| **Row actions** | **View** (eye), **Send** (paper-plane), and **More actions (`⋯`)**: `Open`, `Edit`, `Download PDF`, `Print preview`, **GST Compliance & Exports** (`.xlsx`, e-Invoice JSON, GSTR-1 JSON, GST XML), and `Edit date`. *(Notes cannot be duplicated because each note ties directly to a specific invoice's adjustment balance.)* |

---

## Updating, issuing, and deleting/cancelling notes

| Action | Draft note | Issued note |
|---|---|---|
| **Update / Edit** | Open → **Edit** (all line items, charges, dates, and reason are editable) → **Save draft** or **Issue**. | Open → **Edit** (lines, charges, date, reason editable; supply type, place of supply, and currency remain locked to the invoice) → **Save**. |
| **Edit date** | Available via header or `⋯ → Edit date`. | Available via header or `⋯ → Edit date` (must stay within the note's FY). |
| **Issue** | Open draft → click **Issue credit note** / **Issue debit note**. | Already issued (`Issued`). |
| **Delete / Cancel** | Open draft → click **Discard draft** and confirm (permanently deleted, no number used). | **Owners / Admins only:** Open → click **Cancel** and confirm. The note is marked `Cancelled`, its number stays reserved, and the parent invoice's balance recalculates. |

> [!NOTE]
> Once any **active** credit or debit note exists against an invoice, the parent invoice itself can no longer be edited or cancelled directly—further changes must be recorded as additional notes or by cancelling the note first.
