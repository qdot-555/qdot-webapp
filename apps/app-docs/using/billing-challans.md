# Delivery Challans

**Delivery challans** (`/billing/delivery-challans`) document goods moved under **Rule 55 of the CGST Rules** without raising an invoice at the time of dispatch—such as goods sent on approval, job work, SKD/CKD lots against an existing invoice, exhibitions, or internal stock transfers.

![Delivery challans list showing status tabs, purpose column, total value of goods, and actions](/screenshots/billing-challans-list.png)

---

## Delivery challans list (`/billing/delivery-challans`)

| Control | What it does |
|---|---|
| **Document settings** | Opens `/billing/settings`. |
| **+ Create delivery challan** | Opens `/billing/delivery-challans/new`. |
| **Status pills** | Filter by **All**, **Open**, **Delivered**, **To come back** (returnable challans not yet returned), **Returned**, **Invoiced** (converted), **Cancelled**, or **Drafts**. |
| **Purpose column** | Shows the CGST Rule 55 purpose and, if returnable, the return-by date (`Back by ...`). |
| **Search & FY filter** | Search by `Challan #`, customer/consignee name, phone, or GSTIN, and switch financial years. |
| **Footer `Total`** | Shows the total value of goods across non-draft, non-cancelled challans in the current view. |

---

## Supported challan purposes

Picking a **Purpose** automatically configures whether the movement shows GST, whether goods are expected back, the default return window, whether it can be converted to an invoice, and the **GSTR-1 Table 13** / **E-way bill sub-type**:

| Purpose | Shows GST? | Returnable by default | Default return window | Can convert to invoice? | Allows "Own use / no customer"? | E-way bill sub-type |
|---|---|---|---|---|---|---|
| **Supply on approval** | Yes | Yes | 180 days (Sec 31(7)) | Yes | No | Others |
| **Job work** | No | Yes | 365 days (Sec 143) | No | No | Job Work |
| **Return after job work** | No | No | — | No | No | Job Work Returns |
| **Liquid gas (quantity not known)** | Yes | No | — | Yes | No | Others |
| **SKD/CKD or lots against an invoice** | Yes | No | — | No *(already billed)* | No | SKD/CKD/Lots |
| **Line sales** | No | No | — | No | Yes | Line Sales |
| **Own use or transfer within the same GSTIN** | No | No | — | No | Yes | For Own Use |
| **Exhibition or fair** | No | Yes | Manual | No | Yes | Exhibition or Fairs |
| **Other movement (not a supply)** | No | Optional | Manual | No | Yes | Others |

---

## How to create a delivery challan (`/billing/delivery-challans/new`)

![Create delivery challan form showing Consignee, Purpose, Returnable checkbox, GST on this challan, Place of supply, and Currency](/screenshots/billing-challan-new.png)

You can create a challan in two ways:
- **Blank challan:** Click **+ Create delivery challan** on `/billing/delivery-challans` (or **+ Delivery challan** on the Billing Dashboard).
- **Pre-filled from an invoice (for SKD/CKD lots):** Open an issued invoice (`/billing/invoices/[id]`) and click **Delivery challan**. This opens `/billing/delivery-challans/new?invoice=[id]` with Purpose set to `SKD/CKD or lots against an invoice`, the invoice's customer, items, and number pre-filled in **Reference**.

### Step-by-step creation
1. **Consignee (or Self):**
   - For purposes that allow self-movement (`Line sales`, `Own use`, `Exhibition`, `Other`), you can tick **The goods stay with us (own branch, fair or van): no customer** and provide the delivery destination address.
   - Otherwise, select the **Consignee** (buyer or job worker) and optionally tick **Deliver to a different address**.
2. **Challan number & date:** Leave **Delivery challan number** blank for auto-numbering (`DC/26-27/NNNN`) and confirm **Delivery challan date**.
3. **Purpose & Returnable:** Choose **Why are the goods moving?**. If **Returnable: the goods are expected back** is checked, set the **Return by** date.
4. **GST on this challan & Place of supply:** Automatically set based on purpose (`With GST` vs `Without GST`) and adjustable before issue. Even when GST is not charged, you can still pick GST rates per line item for e-way bill reporting.
5. **Reference, Items, Transport & Save:**
   - Fill **Reference** (required/recommended for `SKD/CKD` to link the main invoice, or PO/job work number).
   - Add line items, optional **Additional charges**, **Notes**, and **E-way bill & transport** details (expanded by default on challans).
   - Click **Save as draft**, **Save and print**, or **Save** (issues as `Open`).

---

## Challan detail page & lifecycle actions (`/billing/delivery-challans/[id]`)

![Delivery challan detail page showing Delivery facts card, Mark delivered button, triplicate copy checkboxes, and printable challan](/screenshots/billing-challan-detail.png)

### Action buttons on a Delivery Challan

| Button | When shown | What it does |
|---|---|---|
| **Mark delivered** | Status is `Open` | Opens a dialog to record **Delivered on** date and optional **Received by** (name of the person who signed), moving status to `Delivered`. |
| **Mark returned** | Returnable challan in `Open` or `Delivered` | Opens a dialog to record **Returned on** date and optional **Note** (what came back or why), closing the challan as `Returned`. *(Returned challans cannot be invoiced.)* |
| **Undo delivery / Undo return** | Status is `Delivered` or `Returned` | Reverts the last step (moves `Returned` back to out/delivered or `Delivered` back to `Open`) after confirmation. |
| **Convert to invoice** | `Supply on approval` or `Liquid gas` in `Open` or `Delivered` | Converts the challan into a **Draft invoice** pre-filled with the challan's items and customer, marks the challan **Invoiced**, and opens the invoice. |
| **Edit date** | Non-cancelled | Updates Issue Date or Return-By date. |
| **Duplicate** | All (when role can edit) | Clones the challan into a new copy. |
| **Edit** | `Draft`, `Open`, or `Delivered` | Opens `/billing/delivery-challans/[id]/edit`. *(Returned, Invoiced, and Cancelled challans cannot be edited.)* |
| **Email / WhatsApp / Download / Print** | All (Email/WhatsApp on non-draft) | Shares or prints the challan. |
| **Copies (`Consignee`, `Transporter`, `Consigner`)** | Issued challans | All 3 triplicate copies are selected by default per CGST Rule 55(2) for printing and PDF downloads. |
| **Issue delivery challan / Discard draft** | `Draft` only | Issues the draft with a `DC/...` number, or permanently deletes the unnumbered draft. |
| **Cancel** | **Owners / Admins only** (`Open`, `Delivered`, or `Returned`) | Marks the challan `Cancelled` while retaining its number for audit logs. |

---

## Updating and deleting challans

- **Update:** Open any `Draft`, `Open`, or `Delivered` challan and click **Edit** (or `⋯ → Edit`), revise the allowed fields, and click **Save**.
- **Delete / Cancel:**
  - **Draft:** Open → **Discard draft** → confirm (permanently deleted).
  - **Issued (`Open`, `Delivered`, `Returned`):** Owners/Admins open → **Cancel** → confirm (marked `Cancelled`, number kept).
