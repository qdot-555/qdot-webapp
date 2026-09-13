# Credential Vault

The **Credential Vault** gives your team a single, safe place to store and organize sensitive client logins, portal URLs, and access details. Instead of keeping passwords in sticky notes or chat messages, everything is encrypted and tied directly to the right customer account.

## Why use the Credential Vault?

- **Everything in one place**: Find any customer's login details in seconds when working on their tasks.
- **Protected by roles**: Only authorized team members (such as Admins and Owners) can reveal or edit credentials.
- **Custom fields**: Add custom columns (like OTP recovery numbers, portal URLs, or license keys) suited to your business.
- **Import & Export**: Easily bring in existing credentials via spreadsheet or export backups when needed.

---

## How to access credentials

1. Open **Organization Settings** or select **Credentials** from the app drawer / sidebar.
2. You will see the **Credential Data Grid** showing existing accounts, types, and customer links.
3. Passwords and sensitive keys are masked by default (`••••••••`). Click the **Eye icon** to reveal or copy them.

---

## Adding a new credential

To store a new login or key:

1. Click **+ Add Credential** in the top-right corner.
2. Choose or create a **Credential Type** (such as *Tax Portal*, *Bank Login*, *Cloud Account*, or *Software License*).
3. Select the **Customer** this credential belongs to.
4. Enter the **Title** or account name (for example, `State Tax Portal - Primary`).
5. Provide the **Username**, **Password**, and optional **Portal URL**.
6. Fill in any custom fields your team has configured.
7. Click **Save**.

The credential is immediately saved and encrypted.

---

## Customizing credential types & columns

Different accounts require different information. For example, a banking portal might need a customer ID, a transaction pin, and a registered phone number.

- **Create Credential Types**: Click **Manage Types** to define new categories.
- **Add Custom Columns**: Use **Custom Columns** to define extra fields (text, numbers, URLs, or notes) that automatically appear for that specific credential type.
- **Configure Portal URLs**: Save direct login web links so your team can open client portals with a single click.

---

## Importing and exporting credentials

If you are migrating from spreadsheets or password managers:

1. **Import**: Click **Import** to upload a CSV file. TaskPilot shows an **Import Preview** dialog where you can match columns, verify customer names, and review entries before importing.
2. **Export**: Organization Owners and Admins can export credentials. A confirmation prompt ensures intentional, authorized exports.

---

## Keeping your data safe

- **Masked secrets**: Passwords are never shown in plain text on screen unless explicitly unmasked.
- **Access boundaries**: Team members only see credentials permitted by their workspace role and branch assignments.
- **Audit tracking**: Changes and deletions are recorded in the organization audit history.

---

## Related guides

- [Customers](/using/customers) — Link credentials and tasks to client accounts
- [Team & roles](/using/team-and-roles) — Understand who can view and edit sensitive records
- [Profile & security](/using/profile-and-security) — Keep your user account secure
