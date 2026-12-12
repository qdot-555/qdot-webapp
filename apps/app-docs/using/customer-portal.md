# Customer Portal

The **Customer Portal** (`/portal`) gives invited clients a clean, **read-only** window into the boards where their tasks are tracked—without exposing internal comments, team reports, credential vaults, or organization settings.

![Read-only Customer Portal landing page](/screenshots/customer-portal.png)

## What invited customers can do

| Screen / Control | Behavior |
|---|---|
| **Customer Portal home** (`/portal`) | Lists every board that has at least one task linked to that customer's record (grouped by workspace). If no customer tasks exist yet, shows an empty-state message with a **Go to Dashboard** button. |
| **Portal board view** (`/portal/board/:boardId`) | Opens the board's columns in read-only mode showing only tasks linked to that customer. Customers **cannot** create, edit, move, or delete tasks, nor see tasks belonging to other clients on the same board. |

::: info Requesting new work
The Customer Portal intentionally has no task-creation form. To make a task visible in a client's portal, an internal team member creates the task on an internal board and attaches that customer in the task's **Customers** field.
:::

---

## Invite a customer & share boards (Team Admins / Owners)

1. Open **Organization Settings → Customer Management** (`/settings/customers`).
2. Create or locate the customer profile (confirming their **Email** address). See [Customers](/using/customers) for creating and updating customer records.
3. Click **`...`** at the right of the customer row and choose **Invite to portal** (disabled once the customer already shows **Portal access granted**).
4. Assign that customer profile on any relevant task card:
   - Open the board (`/board/:boardId`) and click a task card to open the detail panel.
   - Select the customer under **Customers** and save.
5. As soon as one or more tasks on a board are linked to that customer, the board automatically appears when that customer signs in and visits `/portal`.

## Revoking or updating portal access

- **Hide specific work:** Remove the customer link from individual tasks (the board disappears from `/portal` once zero tasks on it reference that customer).
- **Edit customer contact details:** In `/settings/customers`, choose **`...` → Edit** on the customer record and click **Update**.
- **Remove a customer:** In `/settings/customers`, choose **`...` → Delete** to move the customer to the **Removed** tab (use **Restore** to reinstate).

## Related guides

- [Customers](/using/customers) — Create, edit, remove, and restore customer records
- [Boards & columns](/using/boards) — How board columns reflect progress in portal view
- [Tasks](/using/tasks) — Linking customers to tasks
- [Team & roles](/using/team-and-roles) — Internal member roles vs external client portal users
