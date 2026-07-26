import type { TaskDTO } from "@/components/board/board-types";

/** Legacy: one sort for whole board (migrated into per-column map when present). */
const LEGACY_BOARD_SORT_PREFIX = "taskpilot:boardSort:v1:";

/** Per board: map of column id → sort kind (each column has its own order). */
const COLUMN_SORT_BY_BOARD_PREFIX = "taskpilot:columnSortByBoard:v1:";

export const BOARD_SORT_DEFAULT: BoardSortKind = "manual";

export const BOARD_SORT_KINDS = [
  "manual",
  "title_asc",
  "title_desc",
  "priority_urgent_first",
  "priority_low_first",
  "due_soonest",
  "due_latest",
  "assignee_az",
  "assignee_za",
  "created_newest",
  "created_oldest",
  "updated_recent",
  "updated_oldest",
  "customer_az",
  "customer_za",
] as const;

export type BoardSortKind = (typeof BOARD_SORT_KINDS)[number];

export const BOARD_SORT_LABELS: Record<BoardSortKind, string> = {
  manual: "Manual order",
  title_asc: "Title (A–Z)",
  title_desc: "Title (Z–A)",
  priority_urgent_first: "Priority (urgent first)",
  priority_low_first: "Priority (low first)",
  due_soonest: "Due date (soonest first)",
  due_latest: "Due date (latest first)",
  assignee_az: "Assignee (A–Z)",
  assignee_za: "Assignee (Z–A)",
  created_newest: "Created (newest first)",
  created_oldest: "Created (oldest first)",
  updated_recent: "Updated (recent first)",
  updated_oldest: "Updated (oldest first)",
  customer_az: "Customer (A–Z)",
  customer_za: "Customer (Z–A)",
};

function isBoardSortKind(v: string): v is BoardSortKind {
  return (BOARD_SORT_KINDS as readonly string[]).includes(v);
}

function legacyStorageKeyForBoardSort(boardId: string): string {
  return `${LEGACY_BOARD_SORT_PREFIX}${boardId}`;
}

export function storageKeyForColumnSorts(boardId: string): string {
  return `${COLUMN_SORT_BY_BOARD_PREFIX}${boardId}`;
}

/** @deprecated Legacy single board sort; used only to migrate into {@link parseStoredColumnSorts}. */
export function parseStoredSort(boardId: string): BoardSortKind {
  if (typeof window === "undefined") return BOARD_SORT_DEFAULT;
  try {
    const raw = window.localStorage.getItem(legacyStorageKeyForBoardSort(boardId));
    if (!raw) return BOARD_SORT_DEFAULT;
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && "kind" in parsed) {
      const kind = (parsed as { kind: unknown }).kind;
      if (typeof kind === "string" && isBoardSortKind(kind)) return kind;
    }
  } catch {
    /* ignore */
  }
  return BOARD_SORT_DEFAULT;
}

/** Per-column sort for a board. Missing columns default to manual; migrates legacy board-level sort if set. */
export function parseStoredColumnSorts(boardId: string, columnIds: string[]): Record<string, BoardSortKind> {
  const out: Record<string, BoardSortKind> = {};
  for (const id of columnIds) out[id] = BOARD_SORT_DEFAULT;

  if (typeof window === "undefined") return out;

  try {
    const raw = window.localStorage.getItem(storageKeyForColumnSorts(boardId));
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && "byColumn" in parsed) {
        const by = (parsed as { byColumn: unknown }).byColumn;
        if (by && typeof by === "object" && !Array.isArray(by)) {
          for (const id of columnIds) {
            const k = (by as Record<string, unknown>)[id];
            if (typeof k === "string" && isBoardSortKind(k)) out[id] = k;
          }
          return out;
        }
      }
    }
  } catch {
    /* ignore */
  }

  const legacy = parseStoredSort(boardId);
  if (legacy !== BOARD_SORT_DEFAULT && columnIds.length > 0) {
    for (const id of columnIds) out[id] = legacy;
  }
  return out;
}

export function writeStoredColumnSorts(boardId: string, byColumn: Record<string, BoardSortKind>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKeyForColumnSorts(boardId), JSON.stringify({ byColumn }));
  } catch {
    /* ignore */
  }
}

const PRIORITY_RANK: Record<string, number> = {
  low: 1,
  medium: 2,
  high: 3,
  urgent: 4,
};

function priorityRank(p: TaskDTO["priority"]): number {
  return PRIORITY_RANK[p ?? "medium"] ?? 2;
}

function tieTitle(a: TaskDTO, b: TaskDTO): number {
  return a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
}

function timeMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
}

function compareDue(a: TaskDTO, b: TaskDTO, direction: "asc" | "desc"): number {
  const ta = timeMs(a.dueDate);
  const tb = timeMs(b.dueDate);
  if (ta === null && tb === null) return tieTitle(a, b);
  if (ta === null) return 1;
  if (tb === null) return -1;
  const cmp = direction === "asc" ? ta - tb : tb - ta;
  if (cmp !== 0) return cmp;
  return tieTitle(a, b);
}

function assigneeSortKey(t: TaskDTO): string {
  const names = (t.assignees ?? [])
    .map((a) => (a.displayName ?? "").trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  return (names[0] ?? "").toLowerCase();
}

function compareAssigneeAZ(a: TaskDTO, b: TaskDTO): number {
  const ka = assigneeSortKey(a);
  const kb = assigneeSortKey(b);
  const emptyA = !ka;
  const emptyB = !kb;
  if (emptyA && emptyB) return tieTitle(a, b);
  if (emptyA) return 1;
  if (emptyB) return -1;
  const cmp = ka.localeCompare(kb, undefined, { sensitivity: "base" });
  if (cmp !== 0) return cmp;
  return tieTitle(a, b);
}

/** Z–A with unassigned first (top). */
function compareAssigneeZA(a: TaskDTO, b: TaskDTO): number {
  const ka = assigneeSortKey(a);
  const kb = assigneeSortKey(b);
  const emptyA = !ka;
  const emptyB = !kb;
  if (emptyA && emptyB) return tieTitle(a, b);
  if (emptyA) return -1;
  if (emptyB) return 1;
  const cmp = kb.localeCompare(ka, undefined, { sensitivity: "base" });
  if (cmp !== 0) return cmp;
  return tieTitle(a, b);
}

function customerSortKey(task: TaskDTO): string {
  const names = (task.customers ?? []).map((c) => c.customerName.trim()).filter(Boolean);
  return names.sort((x, y) => x.localeCompare(y, undefined, { sensitivity: "base" })).join(", ").toLowerCase();
}

function compareCustomerAZ(a: TaskDTO, b: TaskDTO): number {
  const ka = customerSortKey(a);
  const kb = customerSortKey(b);
  const emptyA = !ka;
  const emptyB = !kb;
  if (emptyA && emptyB) return tieTitle(a, b);
  if (emptyA) return 1;
  if (emptyB) return -1;
  const cmp = ka.localeCompare(kb, undefined, { sensitivity: "base" });
  if (cmp !== 0) return cmp;
  return tieTitle(a, b);
}

function compareCustomerZA(a: TaskDTO, b: TaskDTO): number {
  const ka = customerSortKey(a);
  const kb = customerSortKey(b);
  const emptyA = !ka;
  const emptyB = !kb;
  if (emptyA && emptyB) return tieTitle(a, b);
  if (emptyA) return -1;
  if (emptyB) return 1;
  const cmp = kb.localeCompare(ka, undefined, { sensitivity: "base" });
  if (cmp !== 0) return cmp;
  return tieTitle(a, b);
}

function compareTimeField(
  a: TaskDTO,
  b: TaskDTO,
  field: "createdAt" | "updatedAt",
  newestFirst: boolean
): number {
  const ta = timeMs(a[field]);
  const tb = timeMs(b[field]);
  if (ta === null && tb === null) return tieTitle(a, b);
  if (ta === null) return 1;
  if (tb === null) return -1;
  const cmp = newestFirst ? tb - ta : ta - tb;
  if (cmp !== 0) return cmp;
  return tieTitle(a, b);
}

/** Manual order: position then title (matches previous BoardClient behavior). */
export function compareManualOrder(a: TaskDTO, b: TaskDTO): number {
  const pa = a.position ?? 0;
  const pb = b.position ?? 0;
  if (pa !== pb) return pa - pb;
  return tieTitle(a, b);
}

export function compareTasksForBoardSort(a: TaskDTO, b: TaskDTO, kind: BoardSortKind): number {
  if (kind === "manual") return compareManualOrder(a, b);

  switch (kind) {
    case "title_asc":
      return a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
    case "title_desc":
      return b.title.localeCompare(a.title, undefined, { sensitivity: "base" });
    case "priority_urgent_first": {
      const cmp = priorityRank(b.priority) - priorityRank(a.priority);
      if (cmp !== 0) return cmp;
      return tieTitle(a, b);
    }
    case "priority_low_first": {
      const cmp = priorityRank(a.priority) - priorityRank(b.priority);
      if (cmp !== 0) return cmp;
      return tieTitle(a, b);
    }
    case "due_soonest":
      return compareDue(a, b, "asc");
    case "due_latest":
      return compareDue(a, b, "desc");
    case "assignee_az":
      return compareAssigneeAZ(a, b);
    case "assignee_za":
      return compareAssigneeZA(a, b);
    case "created_newest":
      return compareTimeField(a, b, "createdAt", true);
    case "created_oldest":
      return compareTimeField(a, b, "createdAt", false);
    case "updated_recent":
      return compareTimeField(a, b, "updatedAt", true);
    case "updated_oldest":
      return compareTimeField(a, b, "updatedAt", false);
    case "customer_az":
      return compareCustomerAZ(a, b);
    case "customer_za":
      return compareCustomerZA(a, b);
    default:
      return compareManualOrder(a, b);
  }
}
