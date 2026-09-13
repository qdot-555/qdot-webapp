# Customers

Many organizations manage work on behalf of external **customers** (clients). TaskPilot makes it easy to tie tasks, client files, reports, and logins directly to specific customer accounts.

## Where customers appear across TaskPilot

- **Task Bucket (Boards)**: Every task can have an assigned customer tag.
- **Credential Vault**: Passwords and portal URLs are organized under customer accounts.
- **File Explorer**: Customer files are automatically sorted into customer-named folders by Indian Financial Year (`FY YYYY-YY`).
- **Reports**: Admins can view hours logged and task completion rates broken down by client.
- **Customer Portal**: Clients can log in to view progress on designated boards.

---

## Creating and managing customers

If you have an Owner or Admin role:

1. Go to **Organization Settings** → **Customer Management** (or open **Customers** from the drawer).
2. Click **+ Add Customer**.
3. Enter client profile details:
   - **Company / Customer Name** (required)
   - **Contact Person & Email**: Primary point of contact for project communications.
   - **Phone Number**: For quick communication and OTP verification.
   - **Billing & Tax Information**: Optional GSTIN, PAN, and billing address.
4. Click **Save**.

::: tip Quick shortcut
When creating a task on a board, you can also click the **+** icon next to the customer dropdown to add a new customer on the fly!
:::

---

## Associating work with customers

### 1. Linking tasks
When creating or editing any task:
1. Open the **Customer** dropdown in the task detail sidebar.
2. Select the client company.
3. Save the task.

Once linked, the customer name appears as a badge on the task card, and the task will be included in all customer-specific filters and reports.

### 2. Linking credentials
In the **Credential Vault**, every saved login (such as government portals, accounting software, or banking sites) is attached to a customer. This ensures team members working on a customer’s task can find the exact credentials they need without searching elsewhere.

### 3. Automatic file organization
When you attach files to a customer-linked task:
- If Google Drive BYOS is connected, TaskPilot creates and maintains a structured directory:
  `{Google Drive Root}/Customers/{Customer Name} ({id})/FY YYYY-YY/`
- Files are organized automatically by financial year based on when they were uploaded.

---

## Customer Reports & billing insights

Owners and Admins can open the **Customers Report** from the Reports hub to view:
- **Total Task Volume**: Open, in progress, and completed tasks for each client.
- **Time Logged**: Total hours and minutes recorded by team members on client work.
- **Overdue Count**: Client tasks that need immediate resolution.

---

## Related guides

- [Credential Vault](/using/credentials) — Store sensitive client logins securely
- [Customer Portal](/using/customer-portal) — Invite clients to view their live project boards
- [File Explorer](/using/files) — Browse customer files organized by financial year
- [Reports](/using/reports) — Review client time and task metrics
