# Collaboration Between Organizations

Organizations work on tasks together while each keeps its own workspace, people and boards. Two organizations first **connect** (a partnership link), then **share tasks** (collaborations). Product help for end users: `apps/app-docs/using/collaboration.md`.

::: tip Not the same as delegation inside a team
Adding assignees with a handoff reason (`task_delegation_history`) is delegation *within* one organization. Everything on this page is *between* organizations and lives on `task_delegations` / `org_delegation_links`.
:::

## Model

```
Organization A ──(org_delegation_links: pending → approved)── Organization B

Task T (A, original) ─ never changes when shared
└── Collaboration subtask S  (tasks.parent_task_id = T, root_task_id = T's root)
    ├── owned by A, alone on A's partnership board for B
    ├── task_delegations row: task_id = S, delegated_by A → delegated_to B
    └── B may share S further: subtask S2 → C  (parent_delegation_id = S's edge)
```

- **Partnership link** (`org_delegation_links`): one row per pair of organizations, `pending` → `approved` (or `revoked`). Approving needs an owner/admin of the **target** organization; either side may revoke. Revoking stops every collaboration between the two, in both directions and below.
- **Collaboration** (`task_delegations` row on a *subtask*, migration 0077): sharing task T with B creates subtask S (a real task owned by A) and one edge S → B. Parent and subtask never sync after creation; shared fields are passed on explicitly (see *Updates* below).
- **Statuses**: `on_hold` (prepared, partner not told) → `pending` (invited) → `active` (accepted) → `declined` / `revoked` (stopped or withdrawn). Ending requires a reason (`ended_reason`, `ended_by_org_id`).
- **History**: a trigger writes every transition to `task_delegation_events` (append-only, no FK, outlives the edge). "Accepted" means a `status_changed → active` event exists; it decides whether the partner keeps a read-only record after a stop.
- **Chains**: each organization sees only its direct neighbours on a task. Notifications, updates and visibility never skip a level. Stopping an upper collaboration does not stop the ones below it.

Core module: `src/lib/tasks/collaboration-service.ts` (create, accept, decline, stop, continue). Older lifecycle helpers and authorization live in `src/lib/tasks/delegation-service.ts`.

## Partnership boards

One board per **direction** (owner → partner), `boards.collaboration_partner_org_id` (migration 0080, unique per direction). Every task A shares with B sits on A's board for B.

- **Columns belong to the partnership**: set by the first collaboration; later ones join in the backlog column. Either side's owners/admins may add columns; only the organization that added a column may rename or remove it, never while a task is in it.
- **Owner view** ("Shared with B"): all collaborations including invited, on-hold and stopped; a card opens the split view `/tasks/[taskId]/split?with=`.
- **Partner view** ("Shared by A"): accepted collaborations and records; a card opens over the board.

Module: `src/lib/tasks/partnership-boards.ts`, `collaboration-columns.ts`.

## Connecting: invitations and requests

`POST /api/organizations/[orgId]/delegation-links` with either `targetOrgId` (found in the directory) or `email`:

| Request | Result |
|---------|--------|
| `targetOrgId` | Pending link to that organization; its owners/admins are notified. Only for organizations with `organizations.settings.collaborationDiscoverable` ≠ false. |
| `email` of a person in **exactly one** organization (other than the sender) | Pending link to that organization (`invited_email` recorded, migration 0084). Owners/admins answer; the person is notified on send and on the answer (`lib/invitations/link-answer-notify.ts`). |
| `email` of a person in **zero or several** organizations | An `invitations` row with `role = 'collaborator'`, bound to the **person** (email + in-app notification). No organization is picked at send time. |

The reply is the same in every case (`isEmailInvitation`), so an email never reveals which organization it belongs to. Sending from a task (`taskId`) makes the task travel with the request or invitation (`invitations.task_id`, migration 0076).

Shared request logic (also used when an invitee forwards an invitation to an organization they are only a member of): `src/lib/invitations/partnership-request.ts`.

### Accepting a person-bound invitation

`collaborationOrgsFor(userId, inviterOrgId)` (`lib/invitations/collaborator-invitation.ts`) lists the invitee's organizations: owned, then administered, then the rest, each by name. Each option has `canConnect` (owner/admin).

| Options | `POST /api/invitations/[token]/accept` |
|---------|----------------------------------------|
| none | Accepted but not archived; connects when they create an organization (`POST /api/organizations`). |
| one with `canConnect` | Connects at once (no body needed). |
| several, or one member-only (`needsOrgChoice`, `lib/invitations/org-choice.ts`) | Body `{ recipientOrgId }` required, else **409 `org_selection_required`** with `collaborationOrgs`. A non-member org → **403 `invalid_recipient_org`**. |
| chosen org is owner/admin | Approves (or creates) the link and hands over the travelling task (`connectCollaboratorInvitation`). |
| chosen org is member-only | Sends a pending request to that organization (`requestSent: true`); its owners/admins answer. |

One invitation connects one organization; it is archived after use (a second accept returns 410).

UI: the dashboard renders collaborator invitations as a **Collaboration invitation** card (`components/invitations/CollaborationInvitationCard.tsx`); **Accept** expands the options inline (`OrgChoiceList.tsx`). The email link opens `/invite/[token]`, which shows the same list inline. `GET /api/invitations` and `GET /api/invitations/[token]` include `collaborationOrgs` for collaborator invitations.

### Directory and privacy

`GET /api/organizations/[orgId]/collaboration-directory?q=` (owners/admins, at most 10 results) matches a name (3+ characters) or a **full, valid organization code** (exactly; spaces, hyphens and case ignored; never a prefix, so codes cannot be enumerated) and returns name and code only, never the caller's own organization, ones already linked, or ones that opted out (`PUT /api/organizations/[orgId]/collaboration-visibility`). Module: `src/lib/collaborators/directory.ts`.

## Updates passing down

Shared fields: title, description, due date, priority, description files. Only the upper side changes them. When an organization edits them on a task it shares from (or receives an update), a `collaboration_updates` row (migration 0079, one open row per task + organization) highlights the fields and offers "Share this update with" its direct collaborators. Sharing applies the fields to the chosen collaborations and repeats one level down. `GET/POST /api/tasks/[taskId]/collaboration-update`. Module: `collaboration-updates.ts`.

## Visibility and roles

- Owners/admins manage everything; members/viewers see only shared tasks **assigned to them** (`task_assignees`), with the partner's name only (no company details), and none of the Collaborators menu, shared boards or details page.
- Time logs: each organization sees only its own hours on a shared task.
- Delete guards (`collaboration-delete-guards.ts`): tasks with collaborations, collaboration subtasks, partnership boards, boards holding such tasks, and organizations with collaborations cannot be deleted.
- Read-only records after a stop: `collaboration-record.ts`, `collaboration-record-guard.ts`.

## Migrations

| Migration | Change |
|-----------|--------|
| `0068_org_delegation_links` | Partnership links between organizations |
| `0072_task_delegations` | Organization-to-organization task edges |
| `0076_invitation_task` | `invitations.task_id`, `parent_delegation_id` (task travels with an invitation) |
| `0077_collaboration_subtasks` | `tasks.parent_task_id` / `root_task_id`, on-hold/ended columns, `task_delegation_events` + trigger |
| `0078_drop_legacy_clone_model` | Removes the old clone-based collaboration model |
| `0079_collaboration_updates` | Update passing |
| `0080_partnership_boards` | `boards.collaboration_partner_org_id`, merges one-card boards per direction |
| `0084_org_link_invited_email` | `org_delegation_links.invited_email` |
| `0085_organization_codes` | Generated, unique organization codes; `organizations.country_code` |

## Tests

- Real PostgreSQL (`tests/pg/`, `yarn test:pg`): `collaboration-routes`, `collaboration-directory-access` (directory, member email requests, multi-organization invitations), `collaborator-details`, `one-step-invite`, `partner-link-*`, `notification-links`.

## Related

- [Collaboration API](/api/collaboration)
- [Task Management](/features/tasks)
- [Database Design](/technical/database)
