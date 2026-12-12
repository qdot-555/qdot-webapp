# Customers

**Customer Management** (`/settings/customers`) stores your organization's client profiles. Customer records connect across **Billing** (invoices, quotations, challans, notes), **Tasks & Boards**, **File Explorer** (grouped by customer and FY), **Credential Vault**, **Reports → Customers**, and the **Customer Portal**.

![Customer Management page showing Customers and Removed tabs, search bar, + Add Customer, and customer table](/screenshots/settings-customers.png)

---

## Controls & tabs (`/settings/customers`)

| Control | What it does |
|---|---|
| **Search customers…** | Searches customers by name, email, company name, or GSTIN. |
| **+ Add Customer** | Opens the **Add Customer** dialog to create a new client record. |
| **Customers** tab | Lists all `Active` customer records (`CUSTOMER`, `CONTACT`, `GSTIN`, `OPENING BALANCE`, `STATUS`). |
| **Removed** tab | Lists soft-removed customers so Owners/Admins can restore them later. |
| **Row menu (`⋯`)** | Per-customer actions: **Edit**, **Browse files** (`/files/customers/:customerId`), **Invite to portal** (or `Portal access granted`), and **Remove**. |

---

## How to create, update, remove, and restore a customer

![Add New Customer dialog showing Customer Information, Company Details, and Financial Information sections](/screenshots/customer-create-dialog.png)

### Create a customer
1. Open **Organization Settings → Customer Management** (`/settings/customers`).
2. Click **+ Add Customer**.
3. Fill in:
   - **Customer Information:** Customer Name *(required)*, Email Address *(required)*, Phone Number *(required)*.
   - **Company Details (Optional):** Company Name, Company Phone, Company Address, **GSTIN** (15-character alphanumeric GST identification number).
   - **Financial Information (Optional):** Opening Balance and Balance Type (**Debit** = Customer owes you, **Credit** = You owe customer).
4. Click **Create Customer**. *(You can also add customers inline while creating a billing document.)*

### Update a customer
1. Click the `⋯` menu on the customer row and choose **Edit** (or click **View details** from a linked task).
2. Update contact, company, GSTIN, or balance fields and click **Update Customer**.

### Remove and restore a customer
- **Remove:** Open `⋯ → Remove` on the customer row. If the customer has open tasks, TaskPilot warns you (`Remove and notify tasks`) before moving the customer to the **Removed** tab.
- **Restore:** Switch to the **Removed** tab and click **Restore** on the customer row to make them active again.

---

## Customer Portal invitations

From a customer's `⋯` menu, Owners/Admins can invite the customer to the **Customer Portal** (`/portal`). Once they accept the invitation (`/invite-customer-portal`), they get read-only access to boards containing tasks linked to their customer record. See [Customer Portal](/using/customer-portal).

## Related guides

- [Billing](/using/billing) — Raise GST invoices, quotations, and challans for customers
- [Files](/using/files) — Browse customer attachments by Indian financial year
- [Customer Portal](/using/customer-portal) — Read-only client board access
- [Credential Vault](/using/credentials) — Store customer portal logins securely
