# UI/UX review + improvement brief — TaskPilot File Explorer

## Your role
You are a senior product designer embedded with engineering. Review **every File Explorer screen and access/entry point** for clarity, discoverability, hierarchy, density, accessibility, and production polish. Then propose **concrete UI/UX improvements** (copy, layout, interaction) that fit the existing TaskPilot design system.

Do **not** redesign the information architecture unless you find a clear failure. Prefer high-impact copy and interaction fixes over a full visual redesign.

---

## Product context (locked)

- **App:** TaskPilot — boards/tasks for teams (often CA / accounting firms).
- **Feature:** File Explorer — browse task attachments across boards.
- **Access:** **Owners and org admins only.** Hide entry points for others; deep links should show Access Denied (not a blank explorer).
- **Hierarchy (locked):** **Customer → Indian financial year (FY) → files**.
  - Indian FY = **1 Apr – 31 Mar** (Asia/Kolkata).
  - Label format: `FY 2025-26`.
  - FY is based on attachment **upload date**.
- **Browse-only:** download, preview (image/PDF), Open in Drive, copy link, go to task. **No** delete / rename / move in explorer.
- **Multi-customer tasks:** same file appears under each customer (Drive: canonical + shortcuts).
- **No customer on task:** excluded from explorer.
- **Feature flags:** `FILE_EXPLORER_ENABLED` / `NEXT_PUBLIC_FILE_EXPLORER_ENABLED`.
- **Chrome name:** prefer **Files** in UI; avoid “File Explorer” in user-facing titles unless needed for system/errors.

---

## Already fixed (verify; reopen only if incomplete)

1. FY tabs: `FY 2025-26 · 2 files` / `1 file` (not `FY 2025-26 (2)`).
2. Sidebar counts: pluralization + no `— ·` when company missing.
3. Type column: human labels (`Excel`, `PDF`, …) not MIME subtypes.
4. Chips: `Showing: this workspace` / `Showing: this task`.
5. Root empty: “Choose a customer” + Indian FY helper line.
6. Status: quiet when available; show `Unavailable in Drive` when not.
7. Row action: `Copy link` (not “Copy explorer link”).
8. Task picker body: “Open Files for one of this task’s customers.”

**Known open polish:** “Open in Drive” may still be clickable when Drive/folder unavailable (dead click → toast).

---

## Environment

- Base URL: `http://localhost:3000`
- Logged-in **owner/admin**.
- Capture **desktop** and **mobile (~390px)** for core explorer.

### Example routes

```
/dashboard
/files?workspaceId=<activeWorkspaceId>
/files/customers/<customerId>?workspaceId=<workspaceId>
/files/customers/<customerId>/fy/<fyKey>?workspaceId=<workspaceId>
/files/customers/<customerId>/fy/<fyKey>?taskId=<taskId>&workspaceId=<workspaceId>
/settings/customers
/board/<boardId>?task=<taskId>
```

### Code touchpoints

- `apps/taskpilot/src/components/files/FileExplorerClient.tsx`
- `apps/taskpilot/src/app/files/**`
- `apps/taskpilot/src/components/board/TaskFormSheet.tsx` (Browse files)
- `apps/taskpilot/src/components/customers/CustomerDetailDialog.tsx`
- `apps/taskpilot/src/app/settings/customers/CustomerManagement.tsx`
- `apps/taskpilot/src/app/dashboard/**` (Files quick action)
- `apps/taskpilot/src/config/app-drawer-config.ts`
- Docs: `apps/app-docs/using/files.md`

---

## Screen & access matrix (review ALL)

### A. Access & entry points

| # | Surface | What to evaluate |
|---|---------|------------------|
| A1 | Dashboard → Quick action **Files** | Visibility for admin vs non-admin; clarity of description; destination correctness |
| A2 | Header **Apps** drawer → **Files** | Label, description, pin/shortcut behavior, discoverability |
| A3 | Task sheet → Properties → **Browse files** | Placement, label, busy state, single-customer deep link |
| A4 | Task sheet → **Choose a customer** dialog | Multi-customer clarity, empty/error, destination (FY of latest attachment) |
| A5 | Customer detail dialog → **Browse customer files** (folder icon) | Discoverability, tooltip/aria, lands on customer root |
| A6 | Settings → Customers → ⋮ → **Browse files** | Consistency with other entry points |
| A7 | Feature flag off / non-admin | Entry points hidden; `/files` Access Denied (not broken UI) |
| A8 | Deep link without access | Trust, message, recovery CTA |

### B. Core explorer

| # | Surface | What to evaluate |
|---|---------|------------------|
| B1 | `/files` root — no customer selected | Empty teaching state, workspace chip, search |
| B2 | Customer list (sidebar) | Names, company line, counts, selected state, search `/` shortcut |
| B3 | Customer selected — FY tabs (desktop) | Count clarity, overflow when many FYs, active state |
| B4 | Customer selected — FY select (mobile) | Parity with tabs, usability |
| B5 | File table | Columns, scanability, density |
| B6 | Row actions menu | Order, labels, disabled Download when unavailable, Preview gating |
| B7 | Preview dialog (image/PDF) | Sandbox/safety feel, close, xlsx fallback |
| B8 | Task filter chip deep link | Clarity; Clear behavior |
| B9 | Workspace filter chip | Clarity; Clear; org-wide vs workspace scope |
| B10 | Breadcrumbs | Files / Customer / FY — consistency with tabs |
| B11 | Open in Drive (folder) | Availability, loading, failure, when to hide/disable |
| B12 | Load more / pagination | Discoverability if >50 files |
| B13 | Empty: no customers with files | CTA to add customer |
| B14 | Empty: customer with no indexed files | Copy + next action |
| B15 | Empty: filters miss | Distinguish “no files in FY” vs “no matches” |
| B16 | Backfill/indexing banner | Calm, non-alarming |

### C. Cross-cutting UX

| # | Topic |
|---|--------|
| C1 | Is Indian FY obvious enough? Tooltip / helper needed? |
| C2 | Naming consistency: Files vs File Explorer vs Customer files |
| C3 | Keyboard: `/` search, focus order, selected customer a11y |
| C4 | Loading skeletons vs layout shift |
| C5 | Error toasts vs inline errors |
| C6 | Alignment with dashboard/settings visual language |

---

## Review dimensions (score 1–5 each screen)

1. Information hierarchy & scanability
2. Label / count clarity
3. Entry-point discoverability
4. Navigation model (sidebar + FY + breadcrumbs + chips)
5. Table usability
6. Empty / loading / error states
7. Density & responsive behavior
8. Accessibility
9. Trust (Drive vs TaskPilot Storage, unavailable files)
10. Consistency across entry → landing destination

---

## Deliverables

1. **Executive summary** (5–8 bullets)
2. **Findings table** — P0 / P1 / P2 with screenshot, surface, problem, why, fix, effort S/M/L
3. **Copy system** — canonical strings
4. **Annotated ideal layout** for customer + FY screen
5. **Prioritized improvement backlog**
6. **Optional:** small component changes without changing locked IA

---

## Explicit questions

1. After `· N files` on tabs, is count ambiguity fully resolved, or do sidebar vs tab scopes still confuse?
2. Should Type stay a column, or become an icon + tooltip?
3. Should Open in Drive be hidden, disabled, or secondary when Drive isn’t connected?
4. When arriving from a task with `taskId`, should matching rows be highlighted more strongly?
5. Is master-detail still the right pattern vs a single-page tree?
6. Do non-admin users need any “why can’t I see Files?” education, or is silence OK?

---

## Constraints

- Stay within TaskPilot’s existing UI patterns.
- Avoid generic AI-dashboard aesthetics.
- Do not add explorer delete/rename/move.
- Do not change Indian FY definition or Customer→FY hierarchy.
- Prefer copy/CSS/small component tweaks first.

## Success criteria

A new owner/admin can: find Files from dashboard or task, understand Customer → FY → files, know what counts mean, download/preview/open Drive without confusion, and recover from empty/filtered/denied states without support.
