# Collaboration API

Endpoints for collaboration between organizations: partnership links, invitations, sharing tasks, partnership boards and update passing. How the pieces fit together: [Collaboration Between Organizations](/features/collaboration).

All endpoints require authentication. Unless stated otherwise, managing actions need an **owner** or **admin** of the acting organization; members and viewers only reach shared tasks assigned to them.

## Partnership links

### 1. List links
- **Method**: `GET`
- **Path**: `/api/organizations/[orgId]/delegation-links`
- **Source**: `src/app/api/organizations/[orgId]/delegation-links/route.ts`

Incoming and outgoing links with partner metadata and shared tasks, plus outgoing collaborator email invitations still pending. A request sent by email and not yet accepted shows "Invited organization" and the email only to the sender (`invitedEmail`).

---

### 2. Invite or request a link
- **Method**: `POST`
- **Path**: `/api/organizations/[orgId]/delegation-links`
- **Source**: same file

#### Request
```json
{ "targetOrgId": "uuid", "taskId": "uuid (optional)" }
```
or
```json
{ "email": "person@company.com", "taskId": "uuid (optional)" }
```

- `targetOrgId`: pending link to that organization (must be discoverable).
- `email` of someone in exactly one organization: pending link to it.
- `email` of someone in none or several: a person-bound `invitations` row (`role: collaborator`).
- `taskId`: the task travels with the request (a pending collaboration) or invitation.

#### Response (email)
```json
{ "ok": true, "isEmailInvitation": true, "message": "Invitation sent to person@company.com", "taskShared": true }
```
The same reply in every email case, so it never reveals the person's organization. Rate limited (30 per 10 minutes per user).

---

### 3. One partner in detail
- **Method**: `GET`
- **Path**: `/api/organizations/[orgId]/delegation-links/[linkId]`

Who connected the two, the partner's company details and owners/admins, and every task shared each way. `?back=` sets where task links return to.

---

### 4. Approve or revoke a link
- **Method**: `PATCH`
- **Path**: `/api/organizations/[orgId]/delegation-links/[linkId]`

```json
{ "status": "approved" }
```
Approving needs an owner/admin of the **target** organization; revoking (`"revoked"`) is allowed on either side and stops every collaboration between the two. The person whose email was used is notified of the answer.

---

### 5. Approved partners (for the Collaborate dialog)
- **Method**: `GET`
- **Path**: `/api/organizations/[orgId]/delegation-links/candidates`

Only approved partner organizations; never a global list.

---

### 6. Find organizations to invite
- **Method**: `GET`
- **Path**: `/api/organizations/[orgId]/collaboration-directory?q=`

A name (at least 3 characters) or a full organization code (matched exactly, its check digit verified; part of a code finds nothing). At most 10 results, name and code only. Excludes the caller's organization, ones already linked or requested, and ones that opted out.

---

### 7. Being findable
- **Method**: `GET` / `PUT`
- **Path**: `/api/organizations/[orgId]/collaboration-visibility`

```json
{ "discoverable": false }
```
Stored in `organizations.settings.collaborationDiscoverable` (default on).

## Invitations to a person

### 8. Pending invitations for the signed-in user
- **Method**: `GET`
- **Path**: `/api/invitations`

Includes `collaborationOrgs` on collaborator invitations (the organizations they can be accepted for) and `awaitingOrganization` (accepted before the user had an organization).

---

### 9. One invitation
- **Method**: `GET`
- **Path**: `/api/invitations/[token]`

Public. When signed in as the addressee, `viewer.collaborationOrgs` lists the choices:

```json
{ "orgId": "uuid", "name": "Sunrise Traders", "role": "admin", "canConnect": true }
```

---

### 10. Accept
- **Method**: `POST`
- **Path**: `/api/invitations/[token]/accept`

```json
{ "recipientOrgId": "uuid (needed when there is a choice)" }
```

| Outcome | Response |
|---------|----------|
| Connected (owner/admin organization) | `200` `isCollaboratorLink: true`, `recipientOrganization` |
| Sent to a member-only organization | `200` `requestSent: true`, `recipientOrganization` |
| No organization yet | `200` `awaitingOrganization: true` |
| Choice needed, none sent | `409` `code: org_selection_required`, `collaborationOrgs` |
| Not one of the user's organizations | `403` `code: invalid_recipient_org` |
| Already used or expired | `410` |

---

### 11. Decline
- **Method**: `POST`
- **Path**: `/api/invitations/[token]/decline`

## Sharing tasks

### 12. Collaborations on a task
- **Method**: `GET`
- **Path**: `/api/tasks/[taskId]/collaborations`

The collaborations the caller's organization started from this task (its chips) and, for an owner/admin, the partners and default columns for the dialog.

---

### 13. Start a collaboration
- **Method**: `POST`
- **Path**: `/api/tasks/[taskId]/collaborations`

Creates the collaboration subtask on the partnership board and notifies the partner, unless put on hold.

---

### 14. Act on one collaboration
- **Method**: `POST` (and `GET` for hand-over files)
- **Path**: `/api/tasks/[taskId]/collaborations/[delegationId]`

Body `{ "action": … }`: `start` (an on-hold one), `waiting_note` (`note`), `hand_over` (files and a note from another collaboration on the same task; `GET` lists what can be handed over), or `continue` (a stopped one as a new collaboration). Accept, decline and stop use the delegation routes below.

---

### 15. Partner answers / either side ends
| Method | Path | Body |
|--------|------|------|
| `POST` | `/api/tasks/[taskId]/delegations/[delegationId]/accept` | — |
| `POST` | `/api/tasks/[taskId]/delegations/[delegationId]/decline` | `{ "reason": "…" }` |
| `POST` | `/api/tasks/[taskId]/delegations/[delegationId]/revoke` | `{ "reason": "…" }` (stop or withdraw) |

Reasons are shown to both organizations.

---

### 16. Pending incoming collaborations
- **Method**: `GET`
- **Path**: `/api/organizations/[orgId]/delegations/incoming`

Feeds the dashboard's task **Collaboration invitation** cards.

---

### 17. History and updates
| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/tasks/[taskId]/collaboration-history` | The collaboration's history, for either organization |
| `GET` | `/api/tasks/[taskId]/collaboration-update` | The update waiting for the caller's organization |
| `POST` | `/api/tasks/[taskId]/collaboration-update` | Share it with chosen collaborators, or dismiss it |

## Partnership boards

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/collaborations` | The active organization's direct collaboration neighbours |
| `GET` | `/api/collaborations/[orgId]` | Tasks shared with one neighbour |
| `GET` | `/api/collaborations/board/[boardId]/tasks/[taskId]` | Task panel for a partner opening a card on the board |
| `GET` / `POST` / `PUT` | `/api/collaborations/board/[boardId]/columns` | List, add, reorder columns (either organization) |
| `PATCH` / `DELETE` | `/api/collaborations/board/[boardId]/columns/[columnId]` | Rename or remove (only the organization that added it, never while a task is in it) |

## Deprecated

`POST /api/tasks/[taskId]/delegations` (the old one-shared-task model) is no longer called by the app; new work goes through `POST /api/tasks/[taskId]/collaborations`.
