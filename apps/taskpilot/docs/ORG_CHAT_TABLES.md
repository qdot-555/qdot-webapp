# Org Messages — why these tables exist

This note is for the mobile app. **Messages** (people chat) is a new product surface. It does not reuse task comments, task conversation, or Ask TaskPilot.

Use the **HTTP APIs** below. Do not write to these tables from the mobile client. Browser/mobile JWTs may **SELECT** some chat rows for live updates; all creates, sends, archive, hide, delete, and presence heartbeats go through Next.js.

---

## All conversation / chat tables in the database

There are **three separate products**. Do not share rows or IDs across them.

| Product | Tables | What it is | Mobile inbox? |
|---|---|---|---|
| **Messages** (this doc) | `org_chat_threads` | One DM, group, or customer thread | **Yes** — Messages FAB |
| | `org_chat_participants` | Who is in the thread; per-user archive / hide / unread | |
| | `org_chat_messages` | Transcript + soft-delete | |
| | `org_chat_message_receipts` | Delivered / read ticks | |
| | `org_chat_presence` | “Active now” heartbeat | |
| **Ask TaskPilot** | `assistant_conversations` | One AI thread per user + workspace | No — sparkle / Ask UI |
| | `assistant_messages` | User + assistant turns, plans, payloads | |
| **Task comments** | `task_conversation_messages` | Comments on a **task**, not an org inbox | No — task detail |
| | `task_conversation_message_history` | Edit / delete history for a task comment | |
| | `task_conversation_attachment` | Files on a task comment | |
| **Task @mentions** | `mentions` | Index of `@` in task description or task comments (`source_type` is `task_description` or `conversation_message`). Not used by Messages. | No |
| **Alerts (shared)** | `notifications` | Badge pings. Messages uses `type = org_chat_message`. Not a chat log. | Badge only |

Supporting tables Messages **reads** but does not own: `organizations`, `memberships`, `profiles`, `customers`.

There is **no** generic `comments` or `conversations` table. Older task-comment work lives only in `task_conversation_*`.

---

## Why Messages needed new tables

Existing conversation tables already belong to other products:

| Existing area | Tables | Why Messages cannot use them |
|---|---|---|
| Task comments | `task_conversation_messages`, `task_conversation_message_history`, `task_conversation_attachment` | Each row is tied to a `task_id`. No org inbox, no DMs, no customer support thread. |
| Ask TaskPilot | `assistant_conversations`, `assistant_messages` | Per-user AI threads with `role`, `payload`, `status`. Not teammate/customer chat. |
| Mentions | `mentions` | Task-scoped `@` index. Messages does not write here. |
| Notifications | `notifications` | Alerts only. Not a transcript. |

Messages needs:

1. One inbox per org user (staff) or portal customer.
2. Three thread kinds: teammate DM, group, customer support.
3. Per-user archive and “remove from my inbox” without deleting the thread for others.
4. Soft-delete on a message so everyone still sees a tombstone.
5. Unread that is per participant, not per thread.
6. Online presence that is membership-gated (org id alone is not enough).

That is why **four new tables** were added (`0056`–`0058`), plus Realtime publication hardening (`0059`) and grant harden (`0060`). They **reference** existing org, customer, and profile data. They do not replace those tables.

```
organizations ──< org_chat_threads ──< org_chat_participants >── customers
                         │
                         └──< org_chat_messages

organizations ──< org_chat_presence
```

---

## New tables

### `org_chat_threads`

One conversation.

| Column | Meaning |
|---|---|
| `id` | Thread id (use this in all `/api/chat/threads/[id]/…` calls). |
| `org_id` | Organization. Cascade-deletes with the org. |
| `kind` | `dm` · `group` · `customer` |
| `title` | Group/customer title. DMs often have `null` — show the other person’s name. |
| `dm_pair_key` | Sorted `userA:userB`. Unique per org so two people share one DM. |
| `created_by_user_id` | Who started it. |
| `last_message_at` | Inbox sort. |
| `created_at` / `updated_at` | Timestamps. |

**Need:** a single list row for “this conversation,” independent of tasks and AI.

**Rules mobile should assume:**

- Staff can create `dm`, `group`, and `customer` threads (owner / admin / member).
- Portal users only see `customer` threads they belong to.
- Opening an existing DM with the same teammate returns the same thread (`dm_pair_key`).
- One customer has at most one support thread (`uq_org_chat_customer_participant`).

---

### `org_chat_participants`

Who is in the thread, and **that user’s** inbox state.

| Column | Meaning |
|---|---|
| `thread_id` + `user_id` | Unique membership. |
| `participant_kind` | `member` (staff) or `customer` (portal). |
| `customer_id` | Set for the customer participant. Links to `customers`. |
| `last_read_at` | Unread = thread `last_message_at` is newer than this. |
| `archived_at` | This user archived the chat. Others still have it in Inbox. |
| `hidden_at` | This user removed it from their inbox. Others still have it. |

**Need:** archive, hide, and unread are **per person**. A shared `archived` flag on the thread would hide the chat for everyone.

**Inbox tabs:**

- **Inbox** — `hidden_at` is null and `archived_at` is null.
- **Archived** — `archived_at` is set and `hidden_at` is null.
- Hidden rows do not appear in either list.

---

### `org_chat_messages`

The transcript.

| Column | Meaning |
|---|---|
| `thread_id` | Parent conversation. |
| `author_user_id` | Sender. |
| `body` | Text, max **4000** characters. |
| `created_at` | Order in the thread. |
| `deleted_at` | Soft delete. Row stays. |

**Need:** a real message log with paging (`before` cursor, 50 per page). Task comments and AI messages have different authors, payloads, and permissions.

**Delete:** only the author can tombstone. Do not remove the row. UI copy is **“Message deleted”**. Empty `body` when `deleted_at` is set. Notifications for a deleted message are redacted.

Newest page comes from the API newest-first; web reverses it for chronological display.

---

### `org_chat_message_receipts`

Per-recipient delivery and read (single / double ticks on the author’s bubbles).

| Column | Meaning |
|---|---|
| `message_id` + `user_id` | Primary key — one row per recipient. |
| `thread_id` | Denormalized for Realtime filter + RLS. |
| `delivered_at` | Set when the message is committed (available to the recipient). |
| `read_at` | Set when that recipient marks the thread read. |

**Ticks (author only):** single ✓ = every peer has `delivered_at`; double ✓✓ = every peer has `read_at`. Hover shows Sent / Delivered / Read times.

---

### `org_chat_presence`

Who is “Active now” in this org.

| Column | Meaning |
|---|---|
| `user_id` + `org_id` | Primary key. |
| `last_seen_at` | Last successful heartbeat. |

**Need:** presence without a public Realtime channel keyed only by org UUID.

- Mobile should **POST** `/api/chat/presence` about every **25s** while Messages is open.
- **GET** `/api/chat/presence?orgId=` returns user ids the caller may see.
- Treat as online if `last_seen_at` is within **90 seconds**.
- This table is **not** on the Realtime publication.

---

## Existing tables Messages still uses

Do not create parallel copies of these.

| Table | Role in chat |
|---|---|
| `organizations` | Tenant for every thread. |
| `memberships` | Who may create threads and see teammates. |
| `profiles` | Display name and avatar on inbox rows and bubbles. |
| `customers` | Portal identity for `kind = customer`. |
| `notifications` | Unread pings (`type = org_chat_message`, `entityType = org_chat_thread`). Body is generic: “Open Messages to read it.” |

---

## APIs to implement against

All routes require a signed-in user. Org Messages defaults **on** when unset. Kill switch:

- `ORG_CHAT=0` — server APIs return **404** (immediate; no rebuild).
- `NEXT_PUBLIC_ORG_CHAT=0` — hide FAB/hub (requires rebuild/redeploy).
- Set both for a full kill. Does not affect Ask TaskPilot.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/chat/threads` | Inbox. Query: `orgId`, `kind`, `archived=1`, `portal=1`. |
| `POST` | `/api/chat/threads` | Create `dm` / `group` / `customer` (staff). |
| `GET` | `/api/chat/threads/:id/messages` | Page messages. `before`, `markRead=1`. |
| `POST` | `/api/chat/threads/:id/messages` | Send `{ body }`. |
| `DELETE` | `/api/chat/threads/:id/messages/:messageId` | Author tombstone. |
| `POST` | `/api/chat/threads/:id/read` | Mark read. |
| `POST` | `/api/chat/threads/:id/archive` | `{ archived: true \| false }` — this user only. |
| `POST` | `/api/chat/threads/:id/hide` | `{ hidden: true \| false }` — this user only. |
| `GET` | `/api/chat/unread` | Badge count (active inbox). `portal=1` for customers. |
| `GET` | `/api/chat/customers?orgId=` | Portal customers for “new customer chat”. |
| `GET` / `POST` | `/api/chat/presence` | Online ids / heartbeat. |

**Create body (staff):**

```json
{ "kind": "dm", "orgId": "<uuid>", "otherUserId": "<uuid>" }
```

```json
{ "kind": "group", "orgId": "<uuid>", "title": "Design", "memberUserIds": ["<uuid>"] }
```

```json
{ "kind": "customer", "orgId": "<uuid>", "customerId": "<uuid>", "memberUserIds": ["<uuid>"] }
```

Portal clients should send `portal=1` on list/unread/presence (GET and POST) and should not call create. Presence POST may also send `{ "orgId": "<uuid>", "portal": true }`.

---

## Live updates (optional)

`org_chat_messages` and `org_chat_threads` are on the `supabase_realtime` publication (`REPLICA IDENTITY FULL`).

- **Thread events** are metadata only (no message body).
- **Message events** still include the row payload (including `body`) for authorized subscribers who pass RLS. Clients must not trust or display WAL `body` — always refetch via the Messages API. Soft-deleted rows wipe `body` to empty in the table.
- Presence is **not** on the publication. Poll GET presence while Messages is open (web uses ~20s).

If mobile skips Realtime, polling inbox + messages is enough.

---

## Do not mix with

| Product | Tables | APIs |
|---|---|---|
| Ask TaskPilot | `assistant_conversations`, `assistant_messages` | `/api/assistant/…` |
| Task comments | `task_conversation_messages`, `task_conversation_message_history`, `task_conversation_attachment` | task conversation routes |
| Task @mentions | `mentions` | written when a task description or task comment is saved |

Schema: `src/db/schema/org-chat.ts`, `assistant.ts`, `conversation.ts`, `mentions.ts`.  
Messages migrations: `drizzle/0056_org_chat.sql`, `0057_org_chat_lifecycle.sql`, `0058_org_chat_presence.sql`, `0059_org_chat_realtime_threads.sql`, `0060_org_chat_grant_harden.sql`, `0061_org_chat_receipts.sql`.  
Ask TaskPilot: `0055_assistant_conversations.sql`. Task comments: `0048_task_conversation.sql`.
