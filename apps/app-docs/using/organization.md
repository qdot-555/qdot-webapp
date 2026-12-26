# Organization

**Organization Settings** is your company's configuration hub for legal profile, PAN/GSTIN verification, branches/departments/teams, team access, customers, integrations, credentials, and operational modules.

---

## Open Organization Settings

1. Open the **Workspace switcher** in the top header and click the **settings gear** beside any organization (this scopes settings to that organization without switching your active workspace), **or**
2. Click **Apps → Organization** (`/settings/organization/hub`) when inside an organization workspace.
3. Use the left sidebar (and **Search org settings…** box) to jump to any section, or click **Personal Settings** at the bottom-left to switch to your user profile settings.

---

## Organization Hub (`/settings/organization/hub`)

![Organization Hub showing the Organization Setup checklist and Management quick-access cards](/screenshots/organization-hub.png)

| Section / Card | What it does |
|---|---|
| **Organization Setup** (`0/3`–`3/3`) | Guided checklist for new organizations (`Set Up Organization Structure`, `Invite Team Members`, `Complete Company Profile`). Click any step arrow to jump straight to that screen (or open `/settings/organization/setup`). |
| **Team Management → Manage** | Opens `/settings/team` to invite members, assign roles/branches, and manage collaborators. |
| **Customer Management → Manage** | Opens `/settings/customers` to create and manage client records and Customer Portal access. |
| **Organization Structure → Manage** | Opens `/settings/organization-structure` to build departments, offices, and nested teams. |
| **Company Profile → Manage** | Opens `/settings/organization` for legal name, PAN/GSTIN verification, addresses, and features. |

---

## Company Profile (`/settings/organization`)

![Company Profile showing completeness bar, verification badges, tabs, PAN verification, and sticky Save Changes bar](/screenshots/settings-company-profile.png)

The **Company Profile** header displays your organization's name, **profile completeness percentage**, and **PAN / GSTIN verification badges**.

### Tabs on Company Profile

| Tab | What you configure |
|---|---|
| **About** | **Company name**, **Trade name**, **Company PAN** (required to save), consent checkbox + **Verify PAN** (verifies legal name with Setu / Income Tax), and **Verify GSTIN** (optional enrichment that auto-fills company name, trade name, and address; if both GSTIN and PAN are present, the PAN embedded in the GSTIN must match). |
| **Contact & Address** | Primary company email, phone, website, registered address, and dispatch address (used on billing documents). |
| **Statutory** | GST registration details, e-invoicing toggle, reverse-charge eligibility, TAN, CIN, MSME, and additional state GST registrations. |
| **Features** | Enable or disable optional organization modules. |
| **Branch Offices** | Physical branch locations linked to company operations. |
| **Subsidiaries** | Sister/subsidiary company entities if used. |

- Use **Cancel** or **Save Changes** in the sticky bottom bar to discard or save updates.
- **Danger zone (Owners only):** Deleting an entire organization permanently removes its workspaces, boards, tasks, and data after confirmation.

---

## Organization code

Every organization gets an **organization code** when it is created, for example `IN 4821 7730 9152 6`:

- The first two letters are the organization's **country** (chosen when creating it; it starts from the country on your profile). The 13 digits are random, and the last one is a check digit, so a mistyped code is rejected instead of finding another organization.
- It is created by TaskPilot, is unique, and **never changes**. Nobody can type or edit it.
- Find it in **Organization Settings** → **Team Management** → **Settings**, with a copy button. Share it with organizations you want to [collaborate](/using/collaboration) with: they can find you by the **full** code.
- You can change the organization's **country** on the same page later. The code keeps the country it was created with.

---

## Organization Structure (`/settings/organization-structure`)

![Organization Structure showing branch search, type filter pills, Reorder, + New branch, and nested hierarchy](/screenshots/settings-org-structure.png)

Organize your company into **Departments**, **Offices**, **Teams**, and **Custom** units:

| Control | What it does |
|---|---|
| **Search branches…** | Filters the hierarchy by unit name. |
| **Type filter pills** (`All`, `Dept`, `Office`, `Team`, `Custom`) | Shows counts and filters the tree by unit type. |
| **Reorder** | Enters drag-and-drop reorder mode for top-level units. |
| **+ New branch** | Opens the dialog to create a Department, Office, Team, or Custom unit (with optional parent unit to nest units, e.g. `Sales → Marketing`). |
| **Expand / Collapse chevron** | Expands or collapses nested child units. |
| **Row menu (`⋯`)** | Edit unit name/type/parent, or delete the unit. |
| **Team Management → Members** link | Jumps to `/settings/team` to assign team members to branches. |

---

## Related guides

- [Team & roles](/using/team-and-roles) — Invite members, change roles, and assign branches
- [Organization Operations](/using/business-operations) — Client, vendor, doc in/out, DSC, licenses, and subscription billing
- [Billing](/using/billing) — Uses your Company Profile, GSTINs, and addresses on invoices
