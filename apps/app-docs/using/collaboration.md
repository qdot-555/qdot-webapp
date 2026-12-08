# Collaborating with other organizations

**Collaboration** lets your organization work on a task together with another organization that also uses TaskPilot: a contractor, a supplier, a consultant or any partner. Each organization keeps its own workspace, people and boards. Only the tasks you choose to share are seen by the other side.

::: tip Collaborate is not the same as delegate
**Delegating** hands a task to a teammate inside your own organization (see [Tasks](/using/tasks)). **Collaborating** shares a task with *another organization*.
:::

The examples below use **Govt Works Dept** (the organization that owns and shares a task) and **BuildCo Contractors** (the partner it is shared with).

## How it works

- **Connect first, then share.** Two organizations connect once. Connecting shows each side the other's name and contacts, but no tasks.
- **Always between organizations.** Someone who wants to collaborate on their own creates their own organization (it can be a one-person organization).
- **Two organizations per shared task.** If BuildCo shares the work further with CementMart, Govt never sees CementMart and CementMart never sees Govt.
- **Your original task stays yours.** Sharing creates a linked *collaboration task*; the conversation, files and updates with the partner happen there.
- **Owners and admins manage it.** Members and viewers only work on the shared tasks they are assigned to.
- **Nothing is deleted once work has started.** A collaboration can be stopped with a reason both sides see, and is kept as a record.

## Who can do what

| Action | Owner / Admin | Member / Viewer |
|--------|---------------|-----------------|
| Connect with, find or remove a partner organization | Yes | No |
| Answer a collaboration request for the organization | Yes | No — they are only told about it |
| Share a task, put it on hold, stop it | Yes | No |
| See shared boards, Collaborator details and partner company details | Yes | No — only the partner's name |
| Work on a shared task assigned to them | Yes | Members: move columns, talk, files, own time. Viewers: read, move the status |

## Connect with a partner

![Team Management Collaborators tab showing Organization-to-Organization discovery toggle and Add Collaborator button](/screenshots/team-collaborators.png)

Owners and admins:

1. Open **Organization Settings** → **Team Management** → **Collaborators**.
2. Click **Add Collaborator**.
3. Choose one of:
   - **Find organization** — type at least 3 characters of its name, or its full [organization code](/using/organization#organization-code) (e.g. `IN 4821 7730 9152 6`), pick it, and click **Send request**. Part of a code finds nothing: ask the other organization for its full code.
   - **Invite by email** — enter a person's email and click **Send invitation**.

The Collaborators tab displays **Incoming Collaboration Requests** (**Accept Collaboration** / **Decline**), **Outgoing Pending Invitations** (**Awaiting Acceptance** / **Cancel Invitation**), and your **Connected organizations**. Click a partner's name to open **Collaborator details** (`/settings/team/collaborators/:linkId`): contacts, company details, and every task shared each way.

### Where the invitation goes

| You invited… | Who answers |
|--------------|-------------|
| An organization found by name or full code | Its owners and admins |
| The email of someone in **exactly one** organization | That organization's owners and admins. The person is told when it is sent and when it is answered. |
| The email of someone in **two or more** organizations | **That person** chooses which of their organizations it is for (see below) |
| The email of someone with **no organization** (or not on TaskPilot yet) | That person. It connects as soon as they create their organization. |

An email invitation never reveals which organization the email belongs to. Your list shows **"Invited organization"** with the email until they accept.

### Accepting when you are in several organizations

If your email belongs to more than one organization, TaskPilot never picks one for you. The invitation appears on your **dashboard** as a **Collaboration invitation** card (the link in the email works too):

1. Click **Accept**. Your organizations open inside the card: those you own first, then those you administer, then those where you are a member.
2. Pick one and click **Accept**.
   - An organization you **own or administer** connects straight away.
   - One where you are **only a member** shows **Send to organization**: it goes there as a request, and its owners and admins decide. You are told their answer.

One invitation connects one organization; once accepted it is used up. If your only organization is one where you are a member, you still choose it — it is never sent anywhere automatically.

### Let other organizations find us

The **Let other organizations find us** switch on the Collaborators tab decides whether others can find your organization by name or by its full code. It is **on** by default and shows only your name and code. When it is off, you cannot be found or invited that way — someone can still invite a person in your organization by email.

### Remove a collaborator

**Remove Collaborator** on a partner's card ends the connection and stops every collaboration between the two organizations, in both directions. Tasks, conversations and history are kept as records.

## Share a task

1. Open the task. In the task header, click **Collaborate** (owners and admins; it is off by default for every task).
2. In the **Collaboration** section, click **+ Collaborate**.
3. Choose the **partner organization**.
4. For the first task you share with that partner, choose the **columns** of your shared board (a **To Do** column is required). Later tasks join the same board.
5. Optional: **Put on hold** to prepare it now and start it later, and a **Waiting on** note the partner sees.
6. Click **Collaborate** (or **Create on hold**).

**Partner not in the list?** Click **Not in the list?** in the same dialog to find an organization or invite by email. One invitation then does both: it asks them to connect *and* shares this task.

### Follow a collaboration

Each partner appears as a **chip** in the task's Collaboration section:

| Chip shows | Meaning |
|------------|---------|
| **INVITED** | Waiting for the partner to accept |
| **ON HOLD** | Prepared, not started; the partner has not been told |
| A column name | Accepted; the column it is in on the shared board |
| **DECLINED** / **STOPPED** | Ended; hover ⓘ for the reason |

The chip's **⌄** menu has **Start and invite**, **Add waiting note**, **Manage columns**, **Hand over** (pass files and a note to another collaboration on the same task), **Stop collaboration** (reason required) and **Continue as new collaboration**.

Click the partner's name on a chip to open the **split view**: your task on the left, the collaboration on the right.

### Sharing changes you make

The partner gets the task's title, description, due date, priority and description files as they were when you shared it. When you change any of these, the task asks **"Share this update with:"** — tick the collaborations that should get it, or choose **Not now**.

## Shared boards

Everything you share with one partner sits on **one shared board** per direction: Govt sees **"Shared with BuildCo Contractors"**, BuildCo sees **"Shared by Govt Works Dept"**. Open it from the **workspace menu** (top left) → **Collaborators** → the partner.

## The partner's side

1. The partner's owners and admins get a **Collaboration invitation** (on the dashboard and in notifications).
2. **Accept** opens the task on their shared board; **Decline** asks for a reason the owner sees.
3. On the shared task they can move columns, talk, share files, assign their own people, log their own time, escalate, and share it further with their own partners.
4. They cannot change the title, description, due date or priority they were given, see the owner's other work, or delete the task.

If a collaboration they had accepted is stopped, they keep it as a **read-only record** with the reason.

## Members and viewers

On either side, members and viewers see **only the shared tasks assigned to them**. An owner or admin assigns them in the task's **Assignees**, like any task. They do not see the Collaborators menu, shared boards, Collaborator details or the partner's company details — only its name.

## Notifications

| When | Who is notified |
|------|-----------------|
| You invite an organization | Its owners and admins |
| You invite by email someone in exactly one organization | That organization's owners and admins, and the person |
| You invite by email someone in several organizations | Only that person, until they choose an organization |
| They accept or decline the connection | The sender and your owners/admins |
| You share a task, or start one on hold | The partner's owners/admins |
| The partner accepts, declines or stops | The sharing organization's owners/admins |
| A shared task moves column, or an update is shared | The other organization's owners/admins |

## Related guides

- [Tasks](/using/tasks) — Task panel, assignees and delegation inside your team
- [Team & roles](/using/team-and-roles) — What owners, admins, members and viewers can do
- [Organization](/using/organization) — Settings, company profile and branches
- [Notifications & Mentions](/using/notifications-and-mentions) — Where alerts appear
- [FAQ](/help/faq#collaboration) — Common collaboration questions
