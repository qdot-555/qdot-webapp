# Next.js App Router Architecture & Page Directory

TaskPilot's frontend is constructed with the Next.js 16 App Router (`src/app/`), utilizing React Server Components (RSC) for initial page assembly and dynamic Client Components for rich interactivity (drag-and-drop, modals, search).

## Directory Organization & Route Groups

Next.js route groups (folders enclosed in parentheses like `(auth)`, `(org)`, `(organization)`, and `(personal)`) organize layouts and boundaries without affecting the external URL path:

```
src/app/
├── (auth)/                     # Unauthenticated authentication flows
│   ├── login/
│   ├── signup/
│   ├── forgot-password/
│   ├── reset-password/
│   └── login/mfa/
├── board/                      # Kanban board management
├── catalogue/                  # Products & services catalog
├── dashboard/                  # Core dashboard & workload
├── files/                      # Multi-customer financial year file explorer
├── marketplace/                # E-commerce add-on shop & checkout
├── onboarding/                 # Post-signup initial setup wizard
├── org/[identifier]/           # Deep link dynamic routing
├── portal/                     # External client portal
├── reports/                    # Operational, compliance & productivity reports
└── settings/                   # Organization and personal administration
    ├── (organization)/         # Org-level settings (billing, hub, team, storage)
    └── (personal)/             # User profile & employee information
```

## Routing Index (All 65 Pages)

| Domain | Page Path | Route Group / File Location | Rendering Mode |
|--------|-----------|-----------------------------|----------------|
| **Public & Landing** | `/` | `src/app/page.tsx` | Server Component |
| **Public & Landing** | `/about` | `src/app/about/page.tsx` | Server Component |
| **Authentication** | `/login` | `(auth)/login/page.tsx` | Client Component |
| **Authentication** | `/login/mfa` | `(auth)/login/mfa/page.tsx` | Client Component |
| **Authentication** | `/signup` | `(auth)/signup/page.tsx` | Client Component |
| **Authentication** | `/forgot-password` | `(auth)/forgot-password/page.tsx` | Client Component |
| **Authentication** | `/reset-password` | `(auth)/reset-password/page.tsx` | Client Component |
| **Onboarding** | `/onboarding` | `src/app/onboarding/page.tsx` | Client Component |
| **Deep Links** | `/org/[identifier]` | `src/app/org/[identifier]/page.tsx` | Server Component (Redirect) |
| **Deep Links** | `/invite/[token]` | `src/app/invite/[token]/page.tsx` | Client Component |
| **Deep Links** | `/invite-customer-portal` | `src/app/invite-customer-portal/page.tsx` | Client Component |
| **Collaboration** | `/collaborations/board/[boardId]` | `src/app/collaborations/board/[boardId]/page.tsx` | Server Component (partnership board) |
| **Collaboration** | `/collaborations/[orgId]` | `src/app/collaborations/[orgId]/page.tsx` | Server Component (Redirect to the partnership board) |
| **Collaboration** | `/tasks/[taskId]/split` | `src/app/tasks/[taskId]/split/page.tsx` | Server Component (split view: original + collaboration) |
| **Collaboration** | `/settings/team/collaborators/[linkId]` | `settings/(organization)/team/collaborators/[linkId]/page.tsx` | Server Component (Collaborator details) |
| **Boards** | `/board` | `src/app/board/page.tsx` | Server Component |
| **Boards** | `/board/[boardId]` | `src/app/board/[boardId]/page.tsx` | Client Component (dnd-kit) |
| **Boards** | `/board/[boardId]/workflow` | `src/app/board/[boardId]/workflow/page.tsx` | Client Component |
| **Dashboard** | `/dashboard` | `src/app/dashboard/page.tsx` | Hybrid (RSC + Widgets) |
| **Dashboard** | `/dashboard/workload` | `src/app/dashboard/workload/page.tsx` | Client Component |
| **File Explorer** | `/files` | `src/app/files/page.tsx` | Hybrid |
| **File Explorer** | `/files/customers/[customerId]` | `files/customers/[customerId]/page.tsx` | Client Component |
| **File Explorer** | `/files/customers/[customerId]/fy/[fy]` | `files/customers/[customerId]/fy/[fy]/page.tsx` | Client Component |
| **Client Portal** | `/portal` | `src/app/portal/page.tsx` | Client Component |
| **Client Portal** | `/portal/board/[boardId]` | `portal/board/[boardId]/page.tsx` | Client Component |
| **Catalogue** | `/catalogue` | `src/app/catalogue/page.tsx` | Server Component |
| **Catalogue** | `/catalogue/products-and-services` | `catalogue/products-and-services/page.tsx` | Client Component |
| **Marketplace** | `/marketplace` | `src/app/marketplace/page.tsx` | Server Component |
| **Marketplace** | `/marketplace/shop` | `src/app/marketplace/shop/page.tsx` | Client Component |
| **Marketplace** | `/marketplace/shop/[id]` | `src/app/marketplace/shop/[id]/page.tsx` | Client Component |
| **Marketplace** | `/marketplace/shop/cart` | `src/app/marketplace/shop/cart/page.tsx` | Client Component |
| **Marketplace** | `/marketplace/shop/checkout` | `src/app/marketplace/shop/checkout/page.tsx` | Client Component |
| **Marketplace** | `/marketplace/shop/orders` | `src/app/marketplace/shop/orders/page.tsx` | Client Component |
| **Marketplace** | `/marketplace/shop/orders/[orderId]` | `marketplace/shop/orders/[orderId]/page.tsx` | Client Component |
| **Marketplace** | `/marketplace/shop/wishlist` | `src/app/marketplace/shop/wishlist/page.tsx` | Client Component |
| **Reports** | `/reports` | `src/app/reports/page.tsx` | Server Component |
| **Reports** | `/reports/team-workload` | `src/app/reports/team-workload/page.tsx` | Client Component |
| **Reports** | `/reports/audit` | `reports/(org)/audit/page.tsx` | Client Component |
| **Reports** | `/reports/customers` | `reports/(org)/customers/page.tsx` | Client Component |
| **Reports** | `/reports/members` | `reports/(org)/members/page.tsx` | Client Component |
| **Reports** | `/reports/productivity` | `reports/(org)/productivity/page.tsx` | Client Component |
| **Reports** | `/reports/tasks` | `reports/(org)/tasks/page.tsx` | Client Component |
| **Reports** | `/reports/worklog` | `reports/(org)/worklog/page.tsx` | Client Component |
| **Profile** | `/profile/standalone` | `src/app/profile/standalone/page.tsx` | Client Component |
| **Settings (Personal)** | `/settings` | `settings/(personal)/page.tsx` | Client Component |
| **Settings (Personal)** | `/settings/profile` | `settings/(personal)/profile/page.tsx` | Client Component |
| **Settings (Personal)** | `/settings/employee-profile` | `settings/(personal)/employee-profile/page.tsx` | Client Component |
| **Settings (Org)** | `/settings/organization` | `settings/(organization)/organization/page.tsx` | Client Component |
| **Settings (Org)** | `/settings/organization/hub` | `settings/(organization)/organization/hub/page.tsx` | Client Component |
| **Settings (Org)** | `/settings/organization/setup` | `settings/(organization)/organization/setup/page.tsx` | Client Component |
| **Settings (Org)** | `/settings/organization-structure` | `settings/(organization)/organization-structure/page.tsx` | Client Component |
| **Settings (Org)** | `/settings/billing` | `settings/(organization)/billing/page.tsx` | Client Component |
| **Settings (Org)** | `/settings/client` | `settings/(organization)/client/page.tsx` | Client Component |
| **Settings (Org)** | `/settings/customers` | `settings/(organization)/customers/page.tsx` | Client Component |
| **Settings (Org)** | `/settings/doc-in-out` | `settings/(organization)/doc-in-out/page.tsx` | Client Component |
| **Settings (Org)** | `/settings/dsc` | `settings/(organization)/dsc/page.tsx` | Client Component |
| **Settings (Org)** | `/settings/integrations` | `settings/(organization)/integrations/page.tsx` | Client Component |
| **Settings (Org)** | `/settings/integrations/storage` | `settings/(organization)/integrations/storage/page.tsx` | Client Component |
| **Settings (Org)** | `/settings/licenses` | `settings/(organization)/licenses/page.tsx` | Client Component |
| **Settings (Org)** | `/settings/password` | `settings/(organization)/password/page.tsx` | Client Component |
| **Settings (Org)** | `/settings/task` | `settings/(organization)/task/page.tsx` | Client Component |
| **Settings (Org)** | `/settings/team` | `settings/(organization)/team/page.tsx` | Client Component |
| **Settings (Org)** | `/settings/team-reports` | `settings/(organization)/team-reports/page.tsx` | Client Component |
| **Settings (Org)** | `/settings/vendor` | `settings/(organization)/vendor/page.tsx` | Client Component |
| **Settings (Org)** | `/settings/workload` | `settings/(organization)/workload/page.tsx` | Client Component |
