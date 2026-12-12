# Credential Manager (Vault)

**Credential Manager** (`/settings/password`) is an organization-scoped encrypted vault for storing client portal logins, tax/government portal credentials, banking portals, and internal tool accounts.

![Credential Manager page showing the Credential Types sidebar and credential table controls](/screenshots/credentials.png)

## Who can access it

Only organization **owners** and **admins** can open `/settings/password`. Standard **members** and **viewers** see an **Admin access required** notice instead of the grid.

Navigate to **Organization Settings → Password** (or **Organization Settings → Credentials** depending on your sidebar group) from any organization workspace.

---

## Navigation & toolbar controls

| Control | What it does |
|---|---|
| **Credential Types** sidebar / dropdown | Switch between built-in portal types (such as **Income Tax**, **GST**, **TRACES**, **MCA**, **EPFO**, **ESIC**, and custom types). Click the layout icon next to **Credential Types** to toggle between the docked **sidebar view** and compact **dropdown view** (`Switch to dropdown view` / `Switch to sidebar view`). |
| **Add custom type** | Creates a new portal category with custom fields (e.g., *Text*, *Number*, *Date*, *Email*, *URL*, *Yes/No*, *Password*) ordered by drag-and-drop. |
| **Search credentials...** | Filters visible rows in real time across Company Name, User ID, Email, Phone, and other visible fields. |
| **Column headers** (`Sl.No`, etc.) | Click any sortable column header to toggle ascending/descending sort order (`^` / `v`). |
| **Export** | Opens the Excel export dialog for the selected type—or tick **Export multiple types** to download a multi-sheet `.xlsx` workbook. |
| **Import** | Opens a file picker for `.xlsx` / `.xls` workbooks and launches the **Import Preview** validator before saving rows into the selected type. |
| **Manage Columns** | Adds or deletes organization-wide custom columns (*Text*, *Number*, *Date*, *Email*, *URL*, *Yes/No*, or encrypted *Password*) stored per credential entry. |
| **+ Add Credential** | Opens the **Add Credential** dialog for the active credential type. |

---

## Create a credential

![Add New Credential dialog showing schema fields for the active credential type](/screenshots/credential-create-dialog.png)

1. Choose the portal category from **Credential Types** (for example **Income Tax**) or click **Add custom type** at the bottom of the type list to define a new schema first.
2. Click **+ Add Credential**.
3. Fill in the dynamic fields defined for that credential type (for example **Assessee Name \***, assessment-year fields, **Remarks**, **Site URL**, or standard **Company Name \***, **User ID**, **Password**, **App Ref No**, **Phone Number**, **Email**, plus any organization **Custom Columns**).
4. Click **Create Credential** to encrypt and add the row to the vault.

::: tip Custom columns & site URLs
Use **Manage Columns** when your team needs an extra field across credentials (such as *TAN*, *DSC Holder*, or *Renewal Date*). Note that `URL` fields on a type power the one-click **Open site** portal launcher inside each row's `...` menu rather than rendering as an extra table column.
:::

---

## View, copy, launch & update credentials

Each row keeps passwords masked (`••••••••`) by default:

| Control | What it does |
|---|---|
| **Eye icon** (inline in Password cell) | Decrypts and temporarily reveals the password on screen for **30 seconds** before automatically re-masking (or click again to hide immediately). |
| **`...` → Open site / Configure & open site** | Launches the saved portal login URL in a new browser tab. If no portal URL has been saved for that credential type yet, opens **Configure site URL** so you set it once for every row in that category. |
| **`...` → Edit site URL** | Updates the shared portal URL saved on the active credential type. |
| **`...` → Copy username** | Copies the row's **User ID** to your clipboard (disabled when no username is stored). |
| **`...` → Copy password** | Decrypts and copies the **Password** straight to your clipboard without showing it on screen. |
| **`...` → Copy login pack** | Copies formatted username + password details together for quick sign-in handoffs. |
| **`...` → Edit** | Opens **Edit Credential** so you can update usernames, contact details, notes, or custom columns. Existing stored passwords stay intact unless you tick **Change password** and enter a new secret. |

---

## Bulk import & export (`.xlsx` / `.xls`)

### Import from Excel

1. Select the destination **Credential Type** first.
2. Click **Import** and choose an `.xlsx` or `.xls` spreadsheet. TaskPilot automatically maps standard column headers such as *Company Name / Assessee Name*, *User ID*, *Password*, *Phone / Mobile No*, *Email*, *App Ref No*, plus matching custom column headers.
3. Inspect the **Import Preview** table: rows with missing company names, invalid phone numbers, or invalid emails are flagged so you know which rows are valid vs skipped.
4. Confirm to bulk-import all valid rows.

### Export to Excel

1. Click **Export** in the top toolbar.
2. Optionally check **Export multiple types** to select multiple credential types (each becomes a worksheet in the `.xlsx` file).
3. Choose either:
   - **Export without passwords** — downloads metadata and usernames with password cells omitted.
   - **Export with passwords** — requires typing `CONFIRM` before downloading decrypted secrets in plain Excel cells.

::: warning Security warning for password exports
Exported `.xlsx` files created with passwords contain readable secrets—even though values were masked on screen. Save exported files only in an approved encrypted location, never email them as unencrypted attachments, and delete temporary copies immediately after use.
:::

---

## Delete a credential

1. Open the row's **`...`** menu and click **Delete**.
2. Confirm in the **Delete Credential** dialog (**Delete**). Deletion is permanent and cannot be undone.

## Related guides

- [Customers](/using/customers) — Manage client profiles linked to your compliance work
- [Business operations](/using/business-operations) — Digital Signature Certificates (DSC) & business licenses
- [Team & roles](/using/team-and-roles) — Owner and admin access control
- [Profile & security](/using/profile-and-security) — Protect your own account with MFA and strong passwords
