# Notifications & Mentions

TaskPilot keeps you informed through three channels: the **in-app notification bell** in the top navigation bar, **@mentions** inside task conversations and descriptions, and **browser push notifications** configured in Personal Settings.

---

## In-app notification bell

![In-app Notifications popover showing Active and Archived tabs and View archived link](/screenshots/notifications-bell.png)

Click the **bell icon** in the top-right header bar to inspect in-app alerts without leaving your current screen:

| Control | What it does |
|---|---|
| **Active** tab | Shows unread and active notifications (tasks, mentions, invitations, messages, and collaboration alerts). |
| **Archived** tab / **View archived** | Switches to previously dismissed or archived notifications so you can review older alerts. |
| **Notification row** | Click any item to jump directly to the associated task, invitation card, or conversation. |

In-app notifications are always active and remain independent of browser push settings; turning off browser push does not hide alerts inside the bell menu.

---

## Browser push notifications (`/settings/notifications`)

![Personal Settings Notifications page showing permission status, category checkboxes, and Enable in this browser button](/screenshots/notifications.png)

To receive desktop or mobile push alerts when TaskPilot is minimized or running in a background tab:

1. Open **User Menu → Personal Settings → Notifications** (`/settings/notifications`) or scroll to the **Browser notifications** card on `/settings`.
2. Inspect the device status summary:
   - **Browser permission** — Shows `Not asked yet`, `Allowed`, `Blocked`, or `Unsupported`.
   - **This browser** — Shows whether this browser/device currently has an active push subscription (`On` or `Off`).
3. Toggle which categories under **Notify me about** trigger push alerts (changes save automatically to your account preferences):
   - **Messages** — Direct task conversation updates and replies.
   - **Tasks** — Task assignments, escalations, status updates, and due-date activity.
   - **Mentions** — Comments or descriptions where someone tagged you with `@`.
   - **Invitations** — Workspace member invitations and partner collaboration requests.
4. Click **Enable in this browser** and approve the browser's permission prompt. On iPhone/iPad, install TaskPilot to your Home Screen first so Web Push is supported.
5. To stop receiving push alerts on the current computer or phone without changing your category preferences, click **Disable on this device**.

::: tip If permission was blocked earlier
If **Browser permission** reads **Blocked**, the **Enable in this browser** button is disabled. Open your browser's site-settings icon beside the address bar, reset **Notifications** to **Ask** or **Allow**, reload TaskPilot, and click **Enable in this browser** again.
:::

---

## @Mentions in task conversations

1. Open any task panel (`/board/:boardId` → click a task card) and click into the **Description** or **Conversation** input.
2. Type `@` followed by a teammate's or customer contact's name.
3. Select the person from the autocomplete popup and save or send your message.
4. Mentioned recipients receive an in-app notification in the bell popover (and a browser push alert if their **Mentions** category and device subscription are enabled).

## Related guides

- [Tasks](/using/tasks) — Task conversations, handoff notes, and descriptions
- [Profile & security](/using/profile-and-security) — Manage your personal settings and security controls
- [Team & roles](/using/team-and-roles) — Workspace invitations and membership roles
- [Collaboration](/using/collaboration) — Who gets notified on shared partner tasks
