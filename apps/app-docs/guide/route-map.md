# TaskPilot route map

TaskPilot currently contains **92 page routes**. Many are variants of one feature—for example, a list, a new-record form, a detail page, and an edit page. This map groups those route families so you can find the user-facing feature without treating every record ID as a separate feature.

Routes with `[id]`, `[boardId]`, `[taskId]`, `[customerId]`, `[fy]`, `[orderId]`, `[orgId]`, `[linkId]`, `[token]`, or `[identifier]` use a value supplied by the app. A route may be hidden, redirected, or read-only depending on sign-in state, role, workspace, feature flags, and available data.

## Everyday work

| Feature | Routes | What it is for |
|---|---|---|
| Dashboard | `/dashboard` | Ask TaskPilot, see workspace entry points, and open recent work. |
| Legacy Workload redirect | `/dashboard/workload` → `/reports/team-workload` | Older link that redirects to the current Team workload report. |
| Task Bucket / boards | `/board`, `/board/[boardId]` | Browse boards and work through tasks by workflow column. |
| Board workflow | `/board/[boardId]/workflow` | Configure the workflow for a board. |
| Task details | `/tasks/[taskId]` | View or update one task, its assignment, customer, files, and activity. |
| Task split view | `/tasks/[taskId]/split` | Open the task collaboration/split view. |
| Team workload | `/reports/team-workload` | Review team assignment load and drill into task details. |
| File Explorer | `/files`, `/files/customers/[customerId]`, `/files/customers/[customerId]/fy/[fy]` | Browse customer-linked files by financial year. |

## Reports

| Route | Feature |
|---|---|
| `/reports` | Reports hub |
| `/reports/tasks` | Task totals and trends |
| `/reports/worklog` | Logged time |
| `/reports/productivity` | Throughput and cycle-time analytics |
| `/reports/audit` | Recent activity |
| `/reports/customers` | Work grouped by customer |
| `/reports/members` | Work grouped by member |

## Organization and account settings

| Feature | Routes |
|---|---|
| Organization hub and setup | `/settings/organization/hub`, `/settings/organization/setup` |
| Company profile | `/settings/organization` |
| Organization structure | `/settings/organization-structure` |
| Team and invitations | `/settings/team`, `/settings/team/collaborators/[linkId]` |
| Customer Management | `/settings/customers` |
| Integrations and storage | `/settings/integrations`, `/settings/integrations/storage` |
| Credentials | `/settings/password` |
| Operations | `/settings/client`, `/settings/vendor`, `/settings/task`, `/settings/doc-in-out`, `/settings/dsc`, `/settings/licenses`, `/settings/billing` |
| Organization insights shortcuts | `/settings/team-reports`, `/settings/workload` |
| Personal settings | `/settings`, `/settings/profile`, `/settings/employee-profile`, `/settings/notifications` |

## Catalogue, Marketplace, and Billing

| Feature | Routes |
|---|---|
| Catalogue | `/catalogue`, `/catalogue/products-and-services` |
| Marketplace shop | `/marketplace`, `/marketplace/shop`, `/marketplace/shop/[id]`, `/marketplace/shop/cart`, `/marketplace/shop/checkout`, `/marketplace/shop/orders`, `/marketplace/shop/orders/[orderId]`, `/marketplace/shop/wishlist` |
| Billing overview and settings | `/billing`, `/billing/settings`, `/billing/payments` |
| Invoices | `/billing/invoices`, `/billing/invoices/new`, `/billing/invoices/[id]`, `/billing/invoices/[id]/edit` |
| Quotations | `/billing/quotations`, `/billing/quotations/new`, `/billing/quotations/[id]`, `/billing/quotations/[id]/edit` |
| Credit notes | `/billing/credit-notes`, `/billing/credit-notes/new`, `/billing/credit-notes/[id]`, `/billing/credit-notes/[id]/edit` |
| Debit notes | `/billing/debit-notes`, `/billing/debit-notes/new`, `/billing/debit-notes/[id]`, `/billing/debit-notes/[id]/edit` |
| Delivery challans | `/billing/delivery-challans`, `/billing/delivery-challans/new`, `/billing/delivery-challans/[id]`, `/billing/delivery-challans/[id]/edit` |
| Printable billing document | `/print/billing/[id]` |

## Customers and partner access

| Feature | Routes | What it is for |
|---|---|---|
| Customer Portal | `/portal`, `/portal/board/[boardId]` | Read-only view of boards containing tasks linked to an invited customer. |
| Organization collaboration | `/collaborations`, `/collaborations/[orgId]`, `/collaborations/board/[boardId]` | Manage or view cross-organization collaboration. |
| Invite acceptance | `/invite/[token]`, `/invite-customer-portal` | Accept an internal or customer-portal invitation. |

## Sign-in and other pages

| Feature | Routes |
|---|---|
| Sign-in and account recovery | `/login`, `/login/mfa`, `/signup`, `/forgot-password`, `/reset-password` |
| Onboarding | `/onboarding` |
| Organization entry | `/org/[identifier]` |
| Standalone profile | `/profile/standalone` |
| Product information | `/about` |
| Root entry | `/` |

## Where to start

- [What is TaskPilot?](/guide/) — Product overview
- [Using TaskPilot](/using/dashboard) — Feature guides and how-to instructions
- [Organization Operations](/using/business-operations) — Client, vendor, documents, and compliance tools
- [Billing overview & navigation](/using/billing) — Overview, workspace status switcher, filters, and shortcuts
- [Invoices](/using/billing-invoices) — Create, edit dates, preview, download/print PDF, record payments, and convert from challan
- [Quotations](/using/billing-quotations) — Draft quotations and convert to invoices
- [Credit & debit notes](/using/billing-notes) — Issue GST credit and debit notes linked to invoices
- [Delivery challans](/using/billing-challans) — Prepare challans, track items, and convert to invoices
- [Payments & billing settings](/using/billing-payments-and-settings) — Ledgers, templates, custom fields, numbering prefixes, notes, and bank setup
- [Organization operations](/using/business-operations) — Client, Vendor, Task defaults, Doc In-Out, DSC, Licenses, and Billing subscription settings
