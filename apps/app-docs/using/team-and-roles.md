# Team & Roles

**Team Management** (`/settings/team`) controls who belongs to your organization, what role they hold, which branches they belong to, pending invitations, and partner organization collaborators.

![Team Management Members tab showing search, Filters, Select, Invite member, member rows, and role dropdown](/screenshots/team-roles.png)

---

## Roles & permissions

| Role | Boards & tasks | Team & settings | Reports & billing |
|---|---|---|---|
| **Owner** | Sees and edits **all tasks** across all boards. | Full control (delete org, manage owners/admins, billing settings). | All 7 reports + Billing settings + cancel/delete invoices & payments. |
| **Admin** | Sees and edits **all tasks** across all boards. | Invite/remove members, change non-owner roles, manage customers & structure. | All 7 reports + Billing settings + cancel/delete invoices & payments. |
| **Member** | Create/edit boards and tasks; sees **only tasks assigned to them** (unassigned tasks are hidden). | Can view settings where permitted; cannot manage team or billing settings. | Self-scoped workload; can create/edit/issue billing documents. |
| **Viewer** | Read-only; sees **only tasks assigned to them**. | Read-only where allowed. | Read-only workload and billing views. |

---

## Tabs on Team Management (`/settings/team`)

| Tab | What it manages |
|---|---|
| **Members** | Active organization members, role assignments, branch memberships, and member removal. |
| **Invitations** | Pending, accepted, or expired email invitations (resend or revoke pending invites). |
| **Collaborators** | External partner organizations authorized for cross-org task delegation (also see [Collaboration](/using/collaboration)). |
| **Settings** | Organization-level team preferences. |

---

## How to invite, update, and remove members

### Invite a team member

![Invite team member dialog showing Email address, Organization role selector, Branches checkboxes, and Send invitation button](/screenshots/team-invite-dialog.png)

1. Open **Organization Settings → Team Management** (`/settings/team`).
2. Click **Invite member** (top right).
3. Enter **Email address**, select **Organization role** (`Admin`, `Member`, or `Viewer`), and check at least one **Branches \*** assignment for the member.
4. Click **Send invitation**. TaskPilot displays a shareable invite link alongside the email notification; the recipient accepts via `/invite/[token]` (ideally signing in with the same email).

### Change role or assign branches
- **Role dropdown:** On any non-owner row, click the role dropdown (e.g., `Viewer`) and pick the new role.
- **Expand row / `⋯` menu:** Click the expand chevron or `⋯` (`Actions for <Name>`) on a member row to assign/unassign **Branches** (e.g., `POF - Bengaluru`, `Marketing`) or remove the member from the organization.
- **Search, Filters & Select:** Use **Search by name or email…**, **Filters** (by role/branch), or **Select** for bulk selection actions.

---

## Collaborators tab (`/settings/team?tab=collaborators`)

![Team Management Collaborators tab showing Organization-to-Organization discovery toggle and Add Collaborator](/screenshots/team-collaborators.png)

| Control | What it does |
|---|---|
| **Let other organizations find us** | Toggle whether owners/admins of other TaskPilot organizations can look up your organization by name or code to send a collaboration request. *(When off, partners can still invite via email.)* |
| **+ Add Collaborator** | Opens the dialog to find an organization by name/code or invite a partner by email. |
| **Partner row / View details** | Opens `/settings/team/collaborators/[linkId]` showing partner contacts, company details, and tasks shared in each direction. |

## Related guides

- [Collaboration](/using/collaboration) — Delegating tasks across connected organizations
- [Organization](/using/organization) — Branches, departments, and Company Profile
- [Workload](/using/workload) — Reviewing member task load
