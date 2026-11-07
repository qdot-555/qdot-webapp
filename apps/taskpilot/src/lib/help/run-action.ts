/**
 * What the assistant is about to do, shown before it does it.
 *
 * Split in two on purpose:
 *
 * - `planAction` only reads. It resolves a board name to a board, finds the
 *   column a task would land in, and returns a plain description of what would
 *   happen — or says what is in the way. Nothing is created.
 * - `runPlan` writes, and is only ever called after the person has pressed
 *   Confirm on that description.
 *
 * The reason for the seam: every write goes into the live database the whole team
 * shares, through the same API routes the screens use, so it lands with the
 * asker's own permissions and shows up in everyone's board. There is no undo for
 * "I meant a different board". So the plan is a sentence turned into figures the
 * person can check — board, column, title — and the write is one deliberate tap.
 * An invitation leaves the app altogether, as an email to a real person, so its
 * plan says so in as many words.
 *
 * A plan is plain data with no functions in it, so the component can hold it in
 * state and hand it back to `runPlan` untouched.
 */

import type { ActionRequest } from "@/lib/help/actions";
import { planItem, runItem, type CreateItemPlan } from "@/lib/help/item-action";
import { planInvoice, runInvoice, type CreateInvoicePlan } from "@/lib/help/invoice-action";
import { fetchJson } from "@/lib/help/fetch-json";

export interface ActionRow {
  label: string;
  value: string;
}

interface PlanBase {
  title: string;
  rows: ActionRow[];
  /** What this will do to shared data, said before it happens. */
  note: string;
  confirmLabel: string;
}

export interface CreateBoardPlan extends PlanBase {
  kind: "create-board";
  name: string;
}

export interface CreateTaskPlan extends PlanBase {
  kind: "create-task";
  taskTitle: string;
  boardId: string;
  boardName: string;
  columnId: string;
  columnName: string;
}

export interface CreateColumnPlan extends PlanBase {
  kind: "create-column";
  columnName: string;
  boardId: string;
  boardName: string;
}

export interface InviteMemberPlan extends PlanBase {
  kind: "invite-member";
  email: string;
  role: InviteRole;
  orgId: string;
  orgName: string;
}

export type ActionPlan =
  | CreateBoardPlan
  | CreateTaskPlan
  | CreateColumnPlan
  | InviteMemberPlan
  | CreateItemPlan
  | CreateInvoicePlan;

/** Something is in the way, and it is not the person's fault for asking. */
export interface PlanProblem {
  problem: string;
  href?: string;
  linkLabel?: string;
}

export interface ActionResult {
  ok: boolean;
  message: string;
  href?: string;
  linkLabel?: string;
}

/** Generic, so it can also sort out a board lookup that came back with a reason. */
export function isProblem<T extends object>(
  value: T | PlanProblem
): value is PlanProblem {
  return "problem" in value;
}

interface BoardRow {
  id: string;
  name: string;
}

interface ColumnRow {
  id: string;
  name: string;
  position: number;
}

interface OrgRow {
  id: string;
  name: string;
  role: string;
}

/** The roles an invitation can be sent for, as the invitations API accepts them. */
export type InviteRole = "admin" | "member" | "viewer";

/** The columns `POST /api/boards` gives a new board, named so the plan can say. */
const NEW_BOARD_COLUMNS = "To Do, In Progress and Done";

/** Who may invite. Everyone else is told, rather than being refused by the API. */
const CAN_INVITE = new Set(["owner", "admin"]);

/** What each role can do, said in the plan so a choice is an informed one. */
const ROLE_MEANS: Record<InviteRole, string> = {
  admin: "admin — can invite others and change settings",
  member: "member — can work on boards and tasks",
  viewer: "viewer — can look, not change",
};

const TEAM_PAGE = { href: "/settings/team", linkLabel: "Open Team Management" };

/** The body of a successful answer; null for any failure. */
async function getJson<T>(url: string): Promise<T | null> {
  const { status, data } = await fetchJson<T>(url);
  return status >= 200 && status < 300 ? data : null;
}

/** The boards the asker can see, or null when they cannot be read at all. */
async function loadBoards(): Promise<BoardRow[] | null> {
  const data = await getJson<{ ok?: boolean; boards?: BoardRow[] }>("/api/boards");
  return data?.ok && Array.isArray(data.boards) ? data.boards : null;
}

/**
 * The board that was meant.
 *
 * An exact name wins. Failing that, exactly one board containing the words is
 * taken as the answer — two are not, because picking one of them would be a
 * guess about where somebody's work is going.
 */
function matchBoard(boards: BoardRow[], wanted: string): BoardRow | BoardRow[] {
  const needle = wanted.trim().toLowerCase();
  const exact = boards.filter((board) => board.name.trim().toLowerCase() === needle);
  if (exact.length === 1) return exact[0];

  const loose = boards.filter((board) =>
    board.name.toLowerCase().includes(needle)
  );
  return loose.length === 1 ? loose[0] : loose;
}

function boardList(boards: BoardRow[]): string {
  return boards.map((board) => board.name).join(", ");
}

/**
 * Which board was meant, or what is in the way of knowing.
 *
 * `thing` is the word for what is being put on it — "task", "column" — so the
 * question reads like a question about the thing actually being made.
 */
async function resolveBoard(
  wanted: string | undefined,
  thing: string
): Promise<BoardRow | PlanProblem> {
  const boards = await loadBoards();
  if (!boards) {
    return {
      problem: `I could not read your boards just now, so I do not know where this ${thing} would go. Open Boards and add it there.`,
      href: "/board",
      linkLabel: "Open Boards",
    };
  }
  if (boards.length === 0) {
    return {
      problem: `There are no boards in this workspace yet, and a ${thing} has to live on one. Ask me to create a board first.`,
      href: "/board",
      linkLabel: "Open Boards",
    };
  }

  if (wanted) {
    const matched = matchBoard(boards, wanted);
    if (Array.isArray(matched)) {
      return {
        problem:
          matched.length === 0
            ? `There is no board called "${wanted}". You have: ${boardList(boards)}.`
            : `"${wanted}" matches more than one board: ${boardList(matched)}. Say which one.`,
        href: "/board",
        linkLabel: "Open Boards",
      };
    }
    return matched;
  }
  if (boards.length === 1) return boards[0];
  return {
    problem: `Which board should it go on? You have: ${boardList(boards)}.`,
    href: "/board",
    linkLabel: "Open Boards",
  };
}

async function planTask(
  request: Extract<ActionRequest, { kind: "create-task" }>
): Promise<ActionPlan | PlanProblem> {
  const board = await resolveBoard(request.board, "task");
  if (isProblem(board)) return board;

  const columnData = await getJson<{ ok?: boolean; columns?: ColumnRow[] }>(
    `/api/boards/${board.id}/columns`
  );
  const columns = columnData?.ok && Array.isArray(columnData.columns) ? columnData.columns : [];
  if (columns.length === 0) {
    return {
      problem: `"${board.name}" has no columns yet, so there is nowhere to put a task. Add a column on the board first.`,
      href: `/board/${board.id}`,
      linkLabel: `Open ${board.name}`,
    };
  }
  // The first column, which is where a new task belongs — the same place the
  // board's own Add task button puts one.
  const column = [...columns].sort((a, b) => a.position - b.position)[0];

  return {
    kind: "create-task",
    title: "Add a task",
    rows: [
      { label: "Task", value: request.title },
      { label: "Board", value: board.name },
      { label: "Column", value: column.name },
    ],
    note: "This creates the task in the shared workspace, where your team will see it. Nothing is created until you confirm.",
    confirmLabel: "Add task",
    taskTitle: request.title,
    boardId: board.id,
    boardName: board.name,
    columnId: column.id,
    columnName: column.name,
  };
}

async function planColumn(
  request: Extract<ActionRequest, { kind: "create-column" }>
): Promise<ActionPlan | PlanProblem> {
  const board = await resolveBoard(request.board, "column");
  if (isProblem(board)) return board;

  return {
    kind: "create-column",
    title: "Add a column",
    rows: [
      { label: "Column", value: request.name },
      { label: "Board", value: board.name },
      { label: "Position", value: "Last, at the right-hand end" },
    ],
    note: `This adds a column to "${board.name}" for everyone who uses that board. Nothing is created until you confirm.`,
    confirmLabel: "Add column",
    columnName: request.name,
    boardId: board.id,
    boardName: board.name,
  };
}

/**
 * An invitation is the one action here that leaves the app: a real email goes to
 * a real person, from the asker's name. So the plan says the address, the
 * organization and what the role lets them do, and the note says plainly that
 * mail will be sent — there is no unsending it.
 */
async function planInvite(
  request: Extract<ActionRequest, { kind: "invite-member" }>
): Promise<ActionPlan | PlanProblem> {
  const data = await getJson<{ ok?: boolean; organizations?: OrgRow[] }>(
    "/api/organizations"
  );
  const orgs = data?.ok && Array.isArray(data.organizations) ? data.organizations : null;
  if (!orgs) {
    return {
      problem:
        "I could not read your organizations just now, so I do not know who this invitation would come from. Team Management can send it.",
      ...TEAM_PAGE,
    };
  }
  if (orgs.length === 0) {
    return {
      problem:
        "An invitation comes from an organization, and you are not in one yet. Set one up first, and then I can invite people into it.",
      href: "/settings/organization",
      linkLabel: "Open Organization",
    };
  }
  if (orgs.length > 1) {
    // Which organization an invitation comes from decides what the person gets
    // access to, and nothing in the sentence said. Team Management asks properly.
    return {
      problem: `You are in more than one organization — ${orgs
        .map((org) => org.name)
        .join(", ")} — and an invitation comes from one of them. Send it from Team Management, where you can pick.`,
      ...TEAM_PAGE,
    };
  }

  const org = orgs[0];
  if (!CAN_INVITE.has(org.role)) {
    return {
      problem: `Only an owner or an admin can invite someone to ${org.name}, and you are a ${org.role} there. Ask one of them to send it.`,
      ...TEAM_PAGE,
    };
  }

  const role: InviteRole = request.role ?? "member";
  return {
    kind: "invite-member",
    title: "Invite someone",
    rows: [
      { label: "Email", value: request.email },
      { label: "Role", value: ROLE_MEANS[role] },
      { label: "Organization", value: org.name },
    ],
    note: `This sends a real email to ${request.email}, in your name, with a link that lets them join ${org.name}. Nothing is sent until you confirm.`,
    confirmLabel: "Send invitation",
    email: request.email,
    role,
    orgId: org.id,
    orgName: org.name,
  };
}

/**
 * Works out what would happen, without doing any of it.
 *
 * Reads only — boards, their columns, the organizations the asker belongs to —
 * so a plan can be shown and then thrown away at no cost if it was not what the
 * person meant.
 */
export async function planAction(
  request: ActionRequest
): Promise<ActionPlan | PlanProblem> {
  if (request.kind === "create-column") return planColumn(request);
  if (request.kind === "invite-member") return planInvite(request);
  if (request.kind === "create-item") return planItem(request);
  if (request.kind === "create-invoice") return planInvoice(request);
  if (request.kind === "create-board") {
    return {
      kind: "create-board",
      title: "Create a board",
      rows: [
        { label: "Board name", value: request.name },
        { label: "Columns", value: NEW_BOARD_COLUMNS },
        { label: "Workspace", value: "The one selected in the header" },
      ],
      note: `A new board starts with ${NEW_BOARD_COLUMNS}, in the workspace you have open, and everyone in that workspace will see it. Nothing is created until you confirm.`,
      confirmLabel: "Create board",
      name: request.name,
    };
  }
  return planTask(request);
}

/** The error the API gave, or a plain admission that we do not know. */
async function failure(response: Response, fallback: string): Promise<ActionResult> {
  let message = "";
  try {
    const data = (await response.json()) as { error?: unknown };
    if (typeof data.error === "string") message = data.error;
  } catch {
    // A body that is not JSON tells us nothing worth passing on.
  }
  return { ok: false, message: message || `${fallback} (${response.status}).` };
}

/**
 * Does the thing. Called only after Confirm.
 *
 * Reports what actually happened, including failure — an action that says it
 * worked when it did not is the one bug that would make the whole box useless.
 */
export async function runPlan(plan: ActionPlan): Promise<ActionResult> {
  try {
    // The one write that does not go through an API route: the catalogue lives in
    // this browser, so there is no request to make and nothing to go wrong on the
    // network.
    if (plan.kind === "create-item") return await runItem(plan);
    if (plan.kind === "create-invoice") return await runInvoice(plan);

    if (plan.kind === "create-board") {
      const response = await fetch("/api/boards", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: plan.name }),
      });
      if (!response.ok) return await failure(response, "The board was not created");

      const data = (await response.json()) as { board?: { id?: string; name?: string } };
      const id = data.board?.id;
      return {
        ok: true,
        message: `Created the board "${data.board?.name ?? plan.name}", with ${NEW_BOARD_COLUMNS}.`,
        href: id ? `/board/${id}` : "/board",
        linkLabel: id ? "Open it" : "Open Boards",
      };
    }

    if (plan.kind === "create-column") {
      const response = await fetch(`/api/boards/${plan.boardId}/columns`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: plan.columnName }),
      });
      if (!response.ok) return await failure(response, "The column was not created");

      return {
        ok: true,
        message: `Added the column "${plan.columnName}" to ${plan.boardName}.`,
        href: `/board/${plan.boardId}`,
        linkLabel: `Open ${plan.boardName}`,
      };
    }

    if (plan.kind === "invite-member") {
      const response = await fetch(`/api/organizations/${plan.orgId}/invitations`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: plan.email, role: plan.role }),
      });
      if (!response.ok) return await failure(response, "The invitation was not sent");

      return {
        ok: true,
        message: `Invited ${plan.email} to ${plan.orgName} as ${plan.role}. The email is on its way, and the invitation shows up in Team Management.`,
        ...TEAM_PAGE,
      };
    }

    const response = await fetch("/api/tasks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        boardId: plan.boardId,
        columnId: plan.columnId,
        title: plan.taskTitle,
      }),
    });
    if (!response.ok) return await failure(response, "The task was not created");

    return {
      ok: true,
      message: `Added "${plan.taskTitle}" to ${plan.columnName} on ${plan.boardName}.`,
      href: `/board/${plan.boardId}`,
      linkLabel: `Open ${plan.boardName}`,
    };
  } catch {
    return {
      ok: false,
      message:
        plan.kind === "invite-member"
          ? "That did not reach the server, so no invitation was sent. Check your connection and try again."
          : "That did not reach the server, so nothing was created. Check your connection and try again.",
    };
  }
}
