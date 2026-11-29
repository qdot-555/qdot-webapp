# Task Management Repository — Index

**Last indexed:** 2026-02-14 · **Billing & invoicing indexed:** 2026-11-28 (at `36c2941`, see [Feature index: Billing & invoicing](#feature-index-billing--invoicing))

This document is a single entry point to navigate and understand the **task-management** repository (TaskPilot).

---

## Repository at a glance

| Item | Description |
|------|-------------|
| **Name** | TaskPilot — JIRA-like task management web app |
| **Monorepo** | Yarn Workspaces (`apps/*`, `packages/*`) |
| **Main app** | `apps/taskpilot` — Next.js 16, React 19, TypeScript |
| **Docs app** | `apps/docs` — VitePress documentation site |
| **Database** | PostgreSQL (Supabase), Drizzle ORM |
| **Auth** | Supabase Auth (OAuth: Google, Microsoft) |
| **Deploy** | Vercel (`vercel.json` at root) |

---

## Monorepo layout

```
task-management/
├── apps/
│   ├── taskpilot/          # Main Next.js app (~185 src files)
│   └── docs/               # VitePress docs (guide/, api/, features/, technical/)
├── packages/               # Shared packages (future)
├── package.json            # Root: workspaces, scripts (dev, build, lint, test, docs:*)
├── vercel.json
├── README.md
└── REPOSITORY_INDEX.md     # This file
```

**Root scripts:** `yarn dev` | `yarn build` | `yarn start` | `yarn lint` | `yarn typecheck` | `yarn test` | `yarn docs:dev` | `yarn docs:build` | `yarn docs:preview`

---

## Main app: `apps/taskpilot`

### Tech stack (summary)

- **Framework:** Next.js 16 (App Router), React 19
- **Language:** TypeScript (strict)
- **Styling:** Tailwind CSS 4, shadcn/ui (Radix), `components.json`
- **Data:** Drizzle ORM, Supabase (PostgreSQL + Auth)
- **State:** Zustand, TanStack Query
- **Forms/validation:** React Hook Form, Zod
- **Drag-and-drop:** @dnd-kit (core, sortable, modifiers)
- **Other:** Framer Motion, Lucide icons, Sonner (toasts), Sentry, Upstash Redis (rate limit), Nodemailer (SMTP)

### Source structure (`apps/taskpilot/src/`)

| Path | Purpose |
|------|--------|
| `app/` | Next.js App Router: pages, layouts, API routes |
| `app/(auth)/` | Login, signup (route group) |
| `app/api/` | API route handlers (see API index below) |
| `app/board/`, `app/board/[boardId]/` | Kanban board UI |
| `app/dashboard/` | Dashboard |
| `app/org/[identifier]/` | Org-scoped entry (deep link) |
| `app/settings/` | Settings: profile, team, organization, customers, credentials, etc. |
| `app/billing/` | Billing app: GST invoices, quotations, credit/debit notes, payments, billing settings (see [Billing & invoicing](#feature-index-billing--invoicing)) |
| `app/print/billing/[id]/` | Bare print page a headless browser renders into the document PDF |
| `app/invite/[token]/` | Invitation accept/decline |
| `app/onboarding/` | Onboarding flow |
| `components/` | React components (ui/, auth/, workspace/, credentials/, etc.) |
| `config/` | app-drawer-config, settings-navigation |
| `data/` | DB connection, repositories, devStore |
| `db/` | Drizzle schema (`schema.ts`), RLS, seed SQL |
| `lib/` | auth, supabase client/server, hooks, validations, utils, middleware |
| `types/` | Centralized types (`src/types/index.ts`) |

### API routes (`apps/taskpilot/src/app/api/`)

| Route prefix | Purpose |
|--------------|--------|
| `_templates/` | API route template + README (copy for new endpoints) |
| `auth/check-email`, `auth/lookup-email` | Auth helpers |
| `signup` | User registration |
| `profile` | User profile CRUD |
| `company-profile` | Company profile |
| `workspaces`, `workspaces/[workspaceId]/switch` | Workspaces & switch |
| `org/[identifier]/switch` | Switch org by identifier |
| `organizations`, `organizations/[orgId]` | Org CRUD |
| `organizations/[orgId]/invitations`, `.../invitations/[invitationId]` | Invitations |
| `organizations/[orgId]/members`, `.../members/bulk`, `.../members/[memberId]`, `.../members/[memberId]/branches` | Members & branch assignment |
| `organizations/[orgId]/branches`, `.../branches/[branchId]`, `.../branches/reorder` | Branches |
| `organizations/[orgId]/offices`, `.../offices/[officeId]` | Offices |
| `organizations/[orgId]/deletion-check` | Org deletion pre-check |
| `invitations`, `invitations/[token]`, `.../accept`, `.../decline` | Invitation accept/decline |
| `tasks`, `tasks/[taskId]`, `tasks/move` | Tasks & Kanban move |
| `credentials`, `credentials/bulk`, `credentials/[credentialId]` | Credentials |
| `credentials/columns`, `credentials/columns/[columnId]` | Credential columns |
| `customers`, `customers/[customerId]` | Customers |
| `billing/documents`, `billing/documents/[id]` (+ `actions`, `convert`, `date`, `duplicate`, `export`, `payments`, `pdf`) | Billing documents: list/create, read/update, cancel/issue, convert, re-date, duplicate, GST export, record payment, PDF |
| `billing/payments`, `billing/payments/[id]` | Payments register, delete a mistaken payment |
| `billing/settings`, `billing/series`, `billing/summary`, `billing/items`, `billing/ifsc`, `billing/gst-answer` | Billing settings, number series, dashboard figures, catalogue items for lines, IFSC lookup, GSTIN yes/no |
| `company-profile/gst-registrations`, `.../[id]` | Company GST registrations (GSTINs billed under) |
| `marketplace/orders/[orderId]/invoice` | Open the draft invoice for a shop order |

**Conventions:** Auth via `getServerUser()` / `getUserContext()`, workspace-scoped queries, Zod validation, types from `@/types`, template in `_templates/route.template.ts`.

### Key app pages (App Router)

- `/` — Landing
- `/(auth)/login`, `/(auth)/signup`
- `/dashboard` — Dashboard
- `/board`, `/board/[boardId]` — Kanban
- `/org/[identifier]` — Org entry
- `/invite/[token]` — Invitation
- `/onboarding` — Onboarding
- `/settings`, `/settings/profile`, `/settings/team`, `/settings/organization`, `/settings/organization/hub`, `/settings/organization/setup`, `/settings/organization-structure`, `/settings/customers`, `/settings/password`, `/settings/billing` (subscription plan page, not invoicing), etc.
- `/billing` — Billing dashboard; `/billing/invoices`, `/billing/quotations`, `/billing/credit-notes`, `/billing/debit-notes` (each with `new`, `[id]`, `[id]/edit`), `/billing/payments`, `/billing/settings`
- `/print/billing/[id]` — Print-only sheet used for PDFs
- `/profile/standalone`, `/about`

### Database (Drizzle schema summary)

**Location:** `apps/taskpilot/src/db/schema.ts`

**Core tables:**  
`workspaces`, `organizations`, `invitations`, `memberships`, `boards`, `columns`, `tasks`, `comments`, `auditLog`, `profiles`, `companyProfiles`, `branches`, `branchMemberships`, `invitationBranches`, `customers`, `credentialColumns`, `credentials` (and related).

**Billing tables** (`apps/taskpilot/src/db/schema/billing.ts`):  
`catalogueEntries`, `billingDocuments`, `billingDocumentLines`, `billingPayments`, `billingOrgSequences`, `billingSequences` (legacy). See [Billing data model](#data-model).

**Important:** Multi-tenancy is enforced via `workspaceId` (and where relevant `orgId`). All tenant-scoped queries must filter by workspace/org. See `docs/MULTI_TENANCY_SPEC.md` and `docs/AI_QUICK_REFERENCE.md`.

**Migrations:** `apps/taskpilot/drizzle/`, `drizzle.config.ts`. Commands: `yarn workspace taskpilot drizzle:generate`, `drizzle:push`, `db:seed`, `db:rls`.

---

## Feature index: Billing & invoicing

GST-compliant (India) billing inside **organization workspaces**: invoices, quotations, credit and debit notes, delivery challans, payments, per-GSTIN number series, 15 print templates, PDF download, and GST portal exports (e-Invoice INV-01 JSON/XML, GSTR-1 JSON/Excel). Opened from the app drawer (**Billing** → `/billing`, `src/config/app-drawer-config.ts`). Paths below are under `apps/taskpilot/` unless stated otherwise.

> Not part of this feature: `/settings/billing` (`src/components/settings/billing/BillingClient.tsx`) is the subscription-plan page with static plans, and `push_subscriptions` and `org_chat_receipts` only match the name.

### Change history

| Date | Commit | Change |
|------|--------|--------|
| 2026-09-26 | `16cfcfb` | **feat(billing): GST invoices, quotations and payments.** Tables, numbering, editor, payments, catalogue moved to the DB (merged via `shashi/billing`, `7487df2`) |
| 2026-09-26 – 10-10 | `2e7eb78`, `0b147f0`, `3de3f93`, `29598d9` | Review fixes: issued snapshots kept, save/convert races closed, catalogue sync, place of supply and tax split kept on issued docs |
| 2026-10-10 | `1aef5e8`, `1062a23` | Billing migrations renumbered 0057–0061 → 0063–0067 |
| 2026-10-17 | `8c85c7e`, `465b04b`, `222098c` | **Invoice templates, document settings, credit/debit notes, shop-order invoices.** Invoice customization, billing dashboard |
| 2026-10-24 | `99a891f` | Follow-ups on invoice customization |
| 2026-11-01 | `4d778bb` | Duplicate a document; update issue/due date |
| 2026-11-06 | `f2f21d9`, `5549818`, `d6a23f5`, `c05a2c8` | IFSC lookup, type-to-filter pickers, template preview; assistant, PDF renderer and logo-fetch-deadline fixes |
| 2026-11-07 | PR #20 (`60fb705`) | `shashi/billing-assistant-lint`: help-bot billing assistant + review fixes |
| 2026-11-14 | `f71d81b` | **GST download in JSON, Excel and XML** (GST portal / e-Invoicing compatible) |
| 2026-11-14 | `2e55e4b`, `6e6990d` | Invoice/PDF download UX (feedback, rage-click guard, more entry points); faster PDFs, parallel document queries, tuned caching |
| 2026-11-28 | _(uncommitted)_ | **Delivery challans (CGST Rule 55):** purpose, returnable goods and return-by date, delivered/returned tracking, convert to invoice, DC series per GSTIN, triplicate print, GSTR-1 Table 13 codes 9–12, transport mode and LR/RR/AWB fields |

Full list: `git log --oneline -- apps/taskpilot/src/lib/billing apps/taskpilot/src/components/billing apps/taskpilot/src/app/billing apps/taskpilot/src/app/api/billing apps/taskpilot/src/db/schema/billing.ts`

### Data model

Schema: `src/db/schema/billing.ts`. Billing settings live under the `"billing"` key of `organizations.settings` (`src/lib/billing/settings.ts`).

| Table | Purpose / key rules |
|-------|---------------------|
| `catalogue_entries` | Products & Services (moved from browser storage). PK `(workspace_id, id)`. Holds the full record in `data`, plus the columns an invoice line needs (HSN, unit, tax rate, price, tax-inclusive flag) |
| `billing_documents` | Invoice, quotation, credit note, debit note and delivery challan share one table (`doc_type`). Challans add `challan_type`, `returnable` and `delivery` (delivered on / received by / returned on); `due_date` is their return-by date. Customer, seller and template are **snapshotted at issue**. GST totals (CGST/SGST/IGST/cess), round-off, charges, transport (e-way bill), ship-to, custom fields, `supply_type` (`tax_invoice`, `bill_of_supply`, `reverse_charge`, `export_igst`, `export_lut`), `adjusts_document_id` + `net_adjustment` for notes, `source_document_id` (quotation → invoice), `source_order_id` (shop order). Numbers are unique per org + type |
| `billing_document_lines` | Lines with the item copied as billed (cascade on document delete) |
| `billing_payments` | Money received against an invoice (`mode`: cash, UPI, bank transfer, card, cheque, other). `amount > 0`. The invoice's `amount_paid` is kept in sync |
| `billing_org_sequences` | Current numbering: per org, doc type, series (`<registration>\|<prefix>`) and financial year. Bumped by an atomic upsert |
| `billing_sequences` | Legacy per-workspace counter, still updated for older code |

**Statuses:** invoice `draft`/`active`/`cancelled`; quotation `draft`/`open`/`converted`/`declined`/`cancelled`; delivery challan `draft`/`open`/`delivered`/`returned`/`converted` (shown as Invoiced)/`cancelled`; derived payment status `paid`/`partial`/`unpaid`/`overdue` (`src/lib/billing/types.ts`). Drafts get a number only when issued.

**Migrations** (`drizzle/`, idempotent, additive; apply with `node scripts/apply-migration.mjs <file.sql>` from `apps/taskpilot`):

| File | Adds |
|------|------|
| `0032_company_gst_identity_verification.sql` | Company profile GST identity-verification fields (earlier prerequisite) |
| `0063_billing.sql` | Documents, lines, payments, sequences, `catalogue_entries` |
| `0064_billing_extras.sql` | Extra discount, additional charges, transport/e-way bill |
| `0065_billing_org_numbers.sql` | Org-wide numbering (`billing_org_sequences`) |
| `0067_billing_catalogue_rls.sql` | RLS on billing and catalogue tables (Data API sees no rows) |
| `0070_invoice_customization.sql` | Templates, custom fields, per-GSTIN prefix series, supply types, cess, credit/debit notes, marketplace order → invoice |
| `0081_delivery_challans.sql` (+ `.down.sql`) | `delivery_challan` doc type, `challan_type` (required on challans only), `returnable`, `delivery` |

### Server & shared logic (`src/lib/billing/`)

| Area | Modules |
|------|---------|
| **Arithmetic** | `calc.ts`: line and document totals in integer paise (BigInt where needed), allocation, round-off, amount in words. `supply.ts`: supply type → which tax applies (`computeForSupply`) |
| **Document lifecycle** | `server.ts`: `requireBillingContext`, `createDocument`, `finalizeDraft`, `updateDocument`, `refreshAmountPaid`. `prepare.ts`: works out parties, place of supply and totals before save. `kept.ts`: what an issued doc keeps through edits. `document-input.ts`: re-save a doc (issue draft, convert). `read.ts`: rows → API shapes, `loadDocument`, summaries |
| **Validation & types** | `validation.ts` (Zod: lines, charges, transport, ship-to, payments, custom numbers, real ISO dates). `types.ts` (client-safe shared shapes) |
| **Numbering** | `numbering.ts`: FY, series per GSTIN + prefix, locked next number, hand-typed numbers. `series-server.ts`: next number of every series |
| **Company & GST** | `company.ts`: seller/customer snapshots. `registrations.ts`: GSTINs and GST status. `gst-states.ts`: state codes, GSTIN pattern. Related: `src/lib/identity/setu-gst.ts`, `src/lib/identity/tax-ids.ts`, `src/lib/location/gst-state-codes.ts`, `src/lib/tax-rates.ts` |
| **Credit/debit notes** | `notes.ts` (client-safe credit room), `notes-server.ts` (credit cap, net adjustment on the invoice) |
| **Settings & templates** | `settings.ts` (Zod schema: numbering, prefixes/suffixes, defaults, bank, signature), `custom-fields.ts`, `templates.ts` (15 base layouts + options), `template-settings.ts`, `template-labels.ts`, `sample.ts` (gallery sample invoice) |
| **PDF** | `pdf.ts`: headless Chrome (`puppeteer-core`; `@sparticuz/chromium` on Vercel/Lambda) prints `/print/billing/[id]` as the signed-in user, with a time-limited, private-address-guarded logo fetch |
| **GST exports** | `gst-export/`: `einvoice.ts` (FORM GST INV-01 JSON + XML), `gstr1.ts` (GSTR-1 register: b2b, b2cl, b2cs, exp, cdnr, cdnur, nil, hsn, doc_issue, plus JSON), `excel.ts` (GST Returns Offline Tool workbook via `xlsx`), `common.ts` (shared conversions and checks), `server.ts` (load doc → export shape) |
| **Delivery challans** | `challan.ts` (client-safe): the nine purposes with their Table 13 code, e-way bill sub-type, GST-or-not default, returnable default and legal return days, whether they convert to an invoice or may go to the business itself; statuses, copy labels, transport modes. `prepare.ts` `challanProblem` enforces purpose, consignee and ship-to rules |
| **Integrations** | `marketplace.ts` + `order-invoice.ts` (shop order → one draft invoice). `ifsc.ts` (bank branch via `ifsc.razorpay.com`, server-side, cached) |

### API (`src/app/api/billing/`)

Every route calls `requireBillingContext()`, which needs a signed-in user in an organization workspace.

| Method & path | Purpose |
|---------------|---------|
| `GET /api/billing/documents` | List by `type` (invoice, quotation, credit_note, debit_note), `status`, `q`, `from`/`to`, `fy`, `customerId`, with per-tab `counts` |
| `POST /api/billing/documents?type=` | Create, as a draft or issued; optional inline payment (not on drafts) |
| `GET`/`PUT /api/billing/documents/[id]` | Read with lines and payments / update |
| `POST /api/billing/documents/[id]/actions` | `issue`, `discard`, `decline`, `reopen`, `cancel` (owner/admin; invoice must have no payments or issued notes left); on challans `deliver {date, receivedBy}`, `return {date, note}` (returnable only) and `reopen` (undo the last step) |
| `POST /api/billing/documents/[id]/convert` | Open quotation, or open/delivered challan on approval, liquid gas or others → invoice dated today |
| `PATCH /api/billing/documents/[id]/date` | Change issue/due date with FY and sequence checks |
| `POST /api/billing/documents/[id]/duplicate` | Copy into a new document with the next number |
| `GET /api/billing/documents/[id]/export?format=json\|excel\|xml&kind=einvoice\|gstr1` | GST exports (not for quotations or challans) |
| `GET /api/billing/documents/[id]/pdf?copies=original,transport` | PDF (Node runtime, `maxDuration` 60s) |
| `POST /api/billing/documents/[id]/payments` | Record a payment |
| `GET /api/billing/payments` · `DELETE /api/billing/payments/[id]` | Payments register · delete a mistaken payment (owner/admin) |
| `GET`/`PUT /api/billing/settings` | Settings + company details, GSTINs, next numbers / save (owner/admin) |
| `PUT /api/billing/series` | Set next number of a series for this FY (owner/admin) |
| `GET /api/billing/summary` | Dashboard: current FY figures and outstanding across all years |
| `GET /api/billing/items` | Catalogue items as an invoice line sees them (no purchase prices) |
| `GET /api/billing/ifsc?code=` | Bank/branch for an IFSC |
| `POST /api/billing/gst-answer` | One-time "do you have a GSTIN?" (owner/admin) |

Related: `GET`/`POST /api/company-profile/gst-registrations`, `PATCH`/`DELETE .../[id]`; `POST /api/marketplace/orders/[orderId]/invoice`.

**Permissions** (`src/lib/auth/roles.ts`): `canEditBilling` allows every role except `viewer`. `canManageBilling` (owner/admin) is needed to cancel, delete payments, change settings/series, and answer the GST question.

### UI

**Pages** (`src/app/billing/`): `layout.tsx` + `page.tsx` (dashboard), `invoices/`, `quotations/`, `credit-notes/`, `debit-notes/`, `delivery-challans/` (each `page.tsx`, `new/`, `[id]/`, `[id]/edit/`), `payments/`, `settings/`. Print: `src/app/print/billing/[id]/page.tsx`.

**Components** (`src/components/billing/`):

| Group | Files |
|-------|-------|
| Navigation & lists | `BillingNav.tsx`, `DocumentList.tsx`, `DocumentTable.tsx`, `StatusBadge.tsx`, `hooks.ts` (TanStack Query, 15–60s `staleTime`), `format.ts` |
| Editor | `DocumentEditor.tsx`, `EditDocument.tsx`, `NewNote.tsx`, `editor-lines.ts`, `CustomerPicker.tsx`, `ProductPicker.tsx`, `DocumentExtras.tsx`, `TotalsCard.tsx`, `InlinePayment.tsx`, `editor/` (`EditorLinesTable`, `SupplyFields`, `PlaceOfSupplyField`, `ShipToFields`, `PartySummary`, `NoteHeader`, `GstQuestion`, `CustomFieldInputs`, `EditorNotices`) |
| Delivery challans | `editor/ChallanFields.tsx` (purpose, returnable, return by), `ChallanPanel.tsx` (delivery facts, mark delivered/returned dialog) |
| View, print & payments | `DocumentView.tsx`, `DocumentPreviewDialog.tsx`, `DocumentPrint.tsx`, `PrintableDocument.tsx`, `EditDateDialog.tsx`, `RecordPaymentDialog.tsx`, `PaymentModeChips.tsx` |
| Templates | `templates/` (`model.ts` sheet model, `blocks.tsx`, `layouts.tsx` with 15 layouts, `InvoiceSheet.tsx`, `TemplatePreview.tsx`) |
| Settings | `BillingSettingsForm.tsx`, `SignatureField.tsx`, `settings/` (`NumberingTab`, `TemplatesTab`, `TemplateOptionsForm`, `CustomFieldsTab`, `IfscInput`, `controls`) |

**Elsewhere:** `src/app/catalogue/products-and-services/TaxRateSelect.tsx`, `src/app/settings/company/GstRegistrationDialog.tsx`, `src/app/marketplace/shop/orders/[orderId]/OrderInvoice.tsx` (open/view the order's invoice, download its PDF).

### Assistant (help bot) integration

| File | Role |
|------|------|
| `src/lib/help/invoice-parse.ts` | Pure parser: "Create invoice for Ravi Traders, 10 Cement bag at 450, 18% GST" → request |
| `src/lib/help/invoice-action.ts` | Matches customer and items, computes GST like the editor, then saves via `/api/billing/documents` (wired through `run-action.ts`) |
| `src/lib/help/billing-answer.ts` | Answers "how much is to collect?", "show INV/…" from `/api/billing/summary` and `/documents`. Figures are never phrased by the model |
| `src/lib/help/topics/billing.ts` | Help content the assistant may quote |

Used by `src/components/dashboard/HomeAssistant.tsx` and `src/lib/assistant/use-assistant-chat.ts`.

### Runtime & configuration

- **PDF:** on Vercel/Lambda uses `@sparticuz/chromium`. Locally it looks for Chrome/Edge in standard paths; otherwise set `CHROME_EXECUTABLE_PATH`. `VERCEL_AUTOMATION_BYPASS_SECRET` lets the renderer reach the print page behind Vercel deployment protection.
- **Exports and PDFs** are served with `Cache-Control: private, no-store`.
- **External call:** IFSC lookup to `https://ifsc.razorpay.com` (server only).

### Tests (`apps/taskpilot/tests/`)

- Delivery challans: `billing-delivery-challan`, `billing-challan-routes`
- Billing core: `billing-calc`, `billing-numbering`, `billing-kept`, `billing-permissions`, `billing-quality`, `billing-followups`, `billing-cancel-notes`, `billing-duplicate-and-date`, `billing-document-route`
- Output: `billing-templates`, `billing-pdf`, `billing-logo`, `billing-gst-export`, `billing-gst-export-edge-cases`, `billing-gst-export-route`, `billing-ifsc`
- Integrations: `marketplace-order-invoice`, `help-billing-answer`, `help-billing-questions`, `help-invoice-parse`

Run: `yarn test billing help-invoice marketplace-order-invoice` (Vitest file-name filters; `billing` also matches the `help-billing-*` files).

---

## Documentation map

| Audience | Start here |
|----------|------------|
| **Anyone** | `README.md` — quick start, env, scripts |
| **AI / agents** | `apps/taskpilot/docs/AI_QUICK_REFERENCE.md` |
| **Developers** | `apps/taskpilot/docs/TECHNICAL_OVERVIEW.md` |
| **Multi-tenancy** | `apps/taskpilot/docs/MULTI_TENANCY_SPEC.md` |
| **Full doc index** | `apps/taskpilot/docs/INDEX.md` (by category, task, reading order) |

**Other docs (under `apps/taskpilot/docs/`):**  
`AI_AGENT_GUIDELINES.md`, `AI_CODE_REVIEW_CHECKLIST.md`, `IMPLEMENTATION_SUMMARY.md`, `ORGANIZATION_DELETION.md`, `BRANCH_OFFICE_MIGRATION.md`, etc.

**VitePress site:** `apps/docs/` — run `yarn docs:dev` for guide, API, features, technical docs.

---

## Development quick reference

- **Env:** `apps/taskpilot/.env.local` (see `README.md` for vars). Use `DEV_MODE=true` for local without DB.
- **Install:** `yarn install` (from repo root).
- **Run app:** `yarn dev` → http://localhost:3000
- **Run docs:** `yarn docs:dev` → docs dev server
- **Lint/typecheck:** `yarn lint`, `yarn typecheck`
- **Tests:** `yarn test` (Vitest in taskpilot)
- **New API route:** Copy `apps/taskpilot/src/app/api/_templates/route.template.ts` and follow `_templates/README.md` and `AI_QUICK_REFERENCE.md`.

---

## File counts (approximate)

| Area | Count |
|------|--------|
| `apps/taskpilot/src` (all files) | ~185 |
| API route files (`route.ts`) | 36 |
| App Router pages (`page.tsx`) | 29 |
| Config/docs (root + taskpilot docs) | 50+ |

This index is intended for humans and AI assistants to quickly orient in the repository. For deeper guidance, use the docs referenced above and the in-repo `INDEX.md` and `AI_QUICK_REFERENCE.md`.
