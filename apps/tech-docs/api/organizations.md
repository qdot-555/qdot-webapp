# Organizations & Multi-Tenancy API

The Organizations API allows management of company settings, branch office trees, physical locations, member roles, invitations, and deep links.

## Endpoints

### 1. List Organizations
- **Method**: `GET`
- **Path**: `/api/organizations`
- **Auth**: Required
- **Source**: `src/app/api/organizations/route.ts`

---

### 2. Create Organization
- **Method**: `POST`
- **Path**: `/api/organizations`
- **Auth**: Required
- **Source**: `src/app/api/organizations/route.ts`

Provisions a new organization, generates a unique deep link identifier (`orgIdentifier`), sets up the primary workspace, and assigns the caller as `owner`.

#### Request
```json
{
  "name": "Acme Global Solutions",
  "organizationCode": "ACME",
  "slug": "acme-global",
  "description": "Tax and Advisory Services"
}
```

#### Response (`201 Created`)
```json
{
  "ok": true,
  "organization": {
    "id": "org-uuid",
    "name": "Acme Global Solutions",
    "orgIdentifier": "acme-global",
    "deepLink": "/org/acme-global"
  },
  "workspace": {
    "id": "workspace-uuid",
    "name": "Acme Global Solutions"
  }
}
```

---

### 3. Get Organization Detail
- **Method**: `GET`
- **Path**: `/api/organizations/[orgId]`
- **Auth**: Required
- **Source**: `src/app/api/organizations/[orgId]/route.ts`

---

### 4. Update Organization
- **Method**: `PATCH`
- **Path**: `/api/organizations/[orgId]`
- **Auth**: Admin or Owner
- **Source**: `src/app/api/organizations/[orgId]/route.ts`

---

### 5. Delete Organization
- **Method**: `DELETE`
- **Path**: `/api/organizations/[orgId]`
- **Auth**: Owner only
- **Source**: `src/app/api/organizations/[orgId]/route.ts`

---

### 6. Deletion Pre-Flight Check
- **Method**: `GET`
- **Path**: `/api/organizations/[orgId]/deletion-check`
- **Auth**: Owner
- **Source**: `src/app/api/organizations/[orgId]/deletion-check/route.ts`

Audits active tasks, boards, invoices, and file attachments before allowing permanent deletion.

---

### 7. Branches Hierarchy
- **Endpoints**:
  - `GET /api/organizations/[orgId]/branches` — List branch office nodes and hierarchy.
  - `POST /api/organizations/[orgId]/branches` — Create branch unit.
  - `PATCH /api/organizations/[orgId]/branches/[branchId]` — Update branch.
  - `DELETE /api/organizations/[orgId]/branches/[branchId]` — Delete branch.
  - `POST /api/organizations/[orgId]/branches/reorder` — Re-index tree ordering.
- **Source**: `src/app/api/organizations/[orgId]/branches/route.ts`

---

### 8. Physical Offices
- **Endpoints**:
  - `GET /api/organizations/[orgId]/offices` — List physical corporate offices.
  - `POST /api/organizations/[orgId]/offices` — Add physical office.
  - `PATCH /api/organizations/[orgId]/offices/[officeId]` — Update address.
  - `DELETE /api/organizations/[orgId]/offices/[officeId]` — Delete office.
- **Source**: `src/app/api/organizations/[orgId]/offices/route.ts`

---

### 9. Team Members & Roles
- **Endpoints**:
  - `GET /api/organizations/[orgId]/members` — List members with roles (`owner`, `admin`, `member`, `viewer`).
  - `POST /api/organizations/[orgId]/members` — Add member.
  - `POST /api/organizations/[orgId]/members/bulk` — Bulk update member status.
  - `PATCH /api/organizations/[orgId]/members/[memberId]` — Change role.
  - `DELETE /api/organizations/[orgId]/members/[memberId]` — Remove member.
  - `GET /api/organizations/[orgId]/members/[memberId]/branches` — Get member branch assignments.
  - `PUT /api/organizations/[orgId]/members/[memberId]/branches` — Update member branch assignments.

---

### 10. Invitations
- **Endpoints**:
  - `GET /api/organizations/[orgId]/invitations` — Pending org invitations.
  - `POST /api/organizations/[orgId]/invitations` — Send email invitation.
  - `DELETE /api/organizations/[orgId]/invitations/[invitationId]` — Revoke invitation.
  - `GET /api/invitations` — Current user pending invites.
  - `GET /api/invitations/[token]` — Public invitation token details.
  - `POST /api/invitations/[token]/accept` — Accept invitation.
  - `POST /api/invitations/[token]/decline` — Reject invitation.

---

### 11. Deep Link Identifier Switch
- **Method**: `POST`
- **Path**: `/api/org/[identifier]/switch`
- **Auth**: Required
- **Source**: `src/app/api/org/[identifier]/switch/route.ts`

Resolves an `orgIdentifier` slug (e.g. `acme-global`) and switches the caller's active workspace session directly.
