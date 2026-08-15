import { db } from "@/data/store";
import {
  boards,
  customers,
  fileExplorerEntries,
  tasks,
  workspaces,
} from "@/db/schema";
import { and, asc, desc, eq, ilike, sql } from "drizzle-orm";
import { currentIndianFyKey, indianFyLabel, isValidFyKey } from "@/lib/fy/indian";
import { previewModeForContentType } from "@/lib/files/preview";
import { getBackfillPhase } from "@/lib/files/backfill";
import { API } from "@/lib/api-paths";

function clampQ(q: string | null | undefined): string | null {
  if (!q) return null;
  const t = q.trim().slice(0, 64);
  return t.length >= 2 ? t : null;
}

export async function listExplorerCustomers(input: {
  orgId: string;
  workspaceId?: string | null;
  q?: string | null;
}) {
  const q = clampQ(input.q);
  const conditions = [eq(fileExplorerEntries.orgId, input.orgId)];
  if (input.workspaceId) {
    conditions.push(eq(fileExplorerEntries.workspaceId, input.workspaceId));
  }

  const rows = await db
    .select({
      id: customers.id,
      name: customers.customerName,
      company: customers.companyName,
      fileCount: sql<number>`count(*)::int`,
    })
    .from(fileExplorerEntries)
    .innerJoin(customers, eq(customers.id, fileExplorerEntries.customerId))
    .where(
      and(
        ...conditions,
        eq(customers.orgId, input.orgId),
        ...(q
          ? [
              sql`(
                ${customers.customerName} ILIKE ${`%${q}%`}
                OR COALESCE(${customers.companyName}, '') ILIKE ${`%${q}%`}
              )`,
            ]
          : [])
      )
    )
    .groupBy(customers.id, customers.customerName, customers.companyName)
    .orderBy(asc(customers.customerName));

  const backfillPhase = await getBackfillPhase(input.orgId);
  return {
    customers: rows.map((r) => ({
      id: r.id,
      name: r.name,
      company: r.company,
      fileCount: Number(r.fileCount),
    })),
    backfillPhase,
  };
}

export async function assertCustomerInOrg(orgId: string, customerId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: customers.id })
    .from(customers)
    .where(and(eq(customers.id, customerId), eq(customers.orgId, orgId)))
    .limit(1);
  return Boolean(row);
}

export async function listExplorerFys(input: {
  orgId: string;
  customerId: string;
  workspaceId?: string | null;
}) {
  const conditions = [
    eq(fileExplorerEntries.orgId, input.orgId),
    eq(fileExplorerEntries.customerId, input.customerId),
  ];
  if (input.workspaceId) {
    conditions.push(eq(fileExplorerEntries.workspaceId, input.workspaceId));
  }
  const rows = await db
    .select({
      fyKey: fileExplorerEntries.fyKey,
      fyLabel: fileExplorerEntries.fyLabel,
      fileCount: sql<number>`count(*)::int`,
      latest: sql<Date>`max(${fileExplorerEntries.uploadedAt})`,
    })
    .from(fileExplorerEntries)
    .where(and(...conditions))
    .groupBy(fileExplorerEntries.fyKey, fileExplorerEntries.fyLabel)
    .orderBy(desc(fileExplorerEntries.fyKey));

  const fys = rows.map((r) => ({
    fyKey: r.fyKey,
    fyLabel: r.fyLabel || indianFyLabel(r.fyKey),
    fileCount: Number(r.fileCount),
    latestUploadedAt: r.latest,
  }));

  if (fys.length === 0) {
    return { fys, defaultFyKey: null as string | null };
  }

  const current = currentIndianFyKey();
  const currentRow = fys.find((f) => f.fyKey === current && f.fileCount > 0);
  const defaultFyKey = currentRow
    ? current
    : [...fys].sort(
        (a, b) =>
          new Date(b.latestUploadedAt as unknown as string).getTime() -
          new Date(a.latestUploadedAt as unknown as string).getTime()
      )[0]!.fyKey;

  return { fys, defaultFyKey };
}

export async function listExplorerFiles(input: {
  orgId: string;
  customerId: string;
  fyKey: string;
  workspaceId?: string | null;
  q?: string | null;
  provider?: string | null;
  contentTypePrefix?: string | null;
  taskId?: string | null;
  cursor?: string | null;
  limit: number;
}) {
  if (!isValidFyKey(input.fyKey)) {
    return { files: [] as ReturnType<typeof mapFileRow>[], nextCursor: null as string | null };
  }
  const q = clampQ(input.q);
  const conditions = [
    eq(fileExplorerEntries.orgId, input.orgId),
    eq(fileExplorerEntries.customerId, input.customerId),
    eq(fileExplorerEntries.fyKey, input.fyKey),
  ];
  if (input.workspaceId) conditions.push(eq(fileExplorerEntries.workspaceId, input.workspaceId));
  if (input.provider) conditions.push(eq(fileExplorerEntries.storageProvider, input.provider));
  if (input.taskId) conditions.push(eq(fileExplorerEntries.taskId, input.taskId));
  if (input.contentTypePrefix) {
    conditions.push(ilike(fileExplorerEntries.contentType, `${input.contentTypePrefix}%`));
  }
  if (q) conditions.push(ilike(fileExplorerEntries.fileName, `%${q}%`));
  if (input.cursor) {
    conditions.push(sql`(${fileExplorerEntries.uploadedAt}, ${fileExplorerEntries.id}) < (
      SELECT e.uploaded_at, e.id FROM file_explorer_entries e WHERE e.id = ${input.cursor}::uuid
    )`);
  }

  const rows = await db
    .select({
      id: fileExplorerEntries.id,
      attachmentKind: fileExplorerEntries.attachmentKind,
      attachmentId: fileExplorerEntries.attachmentId,
      fileName: fileExplorerEntries.fileName,
      contentType: fileExplorerEntries.contentType,
      sizeBytes: fileExplorerEntries.sizeBytes,
      storageProvider: fileExplorerEntries.storageProvider,
      externalUrl: fileExplorerEntries.externalUrl,
      uploadedAt: fileExplorerEntries.uploadedAt,
      availability: fileExplorerEntries.availability,
      taskId: fileExplorerEntries.taskId,
      boardId: fileExplorerEntries.boardId,
      workspaceId: fileExplorerEntries.workspaceId,
      taskTitle: tasks.title,
      boardName: boards.name,
    })
    .from(fileExplorerEntries)
    .innerJoin(tasks, eq(tasks.id, fileExplorerEntries.taskId))
    .innerJoin(boards, eq(boards.id, fileExplorerEntries.boardId))
    .where(and(...conditions))
    .orderBy(desc(fileExplorerEntries.uploadedAt), desc(fileExplorerEntries.id))
    .limit(input.limit + 1);

  const page = rows.slice(0, input.limit);
  const nextCursor = rows.length > input.limit ? page[page.length - 1]?.id ?? null : null;
  return { files: page.map(mapFileRow), nextCursor };
}

function mapFileRow(r: {
  id: string;
  attachmentKind: string;
  attachmentId: string;
  fileName: string;
  contentType: string | null;
  sizeBytes: number;
  storageProvider: string;
  externalUrl: string | null;
  uploadedAt: Date;
  availability: string;
  taskId: string;
  boardId: string;
  workspaceId: string;
  taskTitle: string;
  boardName: string;
}) {
  const downloadPath =
    r.attachmentKind === "delegation"
      ? API.TASK_DELEGATION_ATTACHMENT(r.taskId, r.attachmentId)
      : r.attachmentKind === "conversation"
        ? API.TASK_CONVERSATION_ATTACHMENT(r.taskId, r.attachmentId)
        : API.TASK_DESCRIPTION_ATTACHMENT(r.taskId, r.attachmentId);
  return {
    id: r.id,
    attachmentKind: r.attachmentKind,
    attachmentId: r.attachmentId,
    fileName: r.fileName,
    contentType: r.contentType,
    sizeBytes: Number(r.sizeBytes ?? 0),
    storageProvider: r.storageProvider,
    externalUrl: r.externalUrl,
    uploadedAt: r.uploadedAt,
    availability: r.availability,
    taskId: r.taskId,
    boardId: r.boardId,
    workspaceId: r.workspaceId,
    taskTitle: r.taskTitle,
    boardName: r.boardName,
    downloadUrl: downloadPath,
    previewUrl: `${downloadPath}?inline=1`,
    previewMode: previewModeForContentType(r.contentType),
  };
}

export async function searchExplorerFiles(input: {
  orgId: string;
  q: string;
  workspaceId?: string | null;
  limit: number;
}) {
  const q = clampQ(input.q);
  if (!q) return { files: [] as ReturnType<typeof mapFileRow>[] };
  const conditions = [
    eq(fileExplorerEntries.orgId, input.orgId),
    ilike(fileExplorerEntries.fileName, `%${q}%`),
  ];
  if (input.workspaceId) conditions.push(eq(fileExplorerEntries.workspaceId, input.workspaceId));

  const rows = await db
    .select({
      id: fileExplorerEntries.id,
      attachmentKind: fileExplorerEntries.attachmentKind,
      attachmentId: fileExplorerEntries.attachmentId,
      fileName: fileExplorerEntries.fileName,
      contentType: fileExplorerEntries.contentType,
      sizeBytes: fileExplorerEntries.sizeBytes,
      storageProvider: fileExplorerEntries.storageProvider,
      externalUrl: fileExplorerEntries.externalUrl,
      uploadedAt: fileExplorerEntries.uploadedAt,
      availability: fileExplorerEntries.availability,
      taskId: fileExplorerEntries.taskId,
      boardId: fileExplorerEntries.boardId,
      workspaceId: fileExplorerEntries.workspaceId,
      taskTitle: tasks.title,
      boardName: boards.name,
      customerId: fileExplorerEntries.customerId,
      fyKey: fileExplorerEntries.fyKey,
    })
    .from(fileExplorerEntries)
    .innerJoin(tasks, eq(tasks.id, fileExplorerEntries.taskId))
    .innerJoin(boards, eq(boards.id, fileExplorerEntries.boardId))
    .where(and(...conditions))
    .orderBy(desc(fileExplorerEntries.uploadedAt))
    .limit(input.limit);

  return {
    files: rows.map((r) => ({
      ...mapFileRow(r),
      customerId: r.customerId,
      fyKey: r.fyKey,
    })),
  };
}

export async function resolveTaskBrowseTarget(input: {
  orgId: string;
  taskId: string;
  customerId?: string | null;
}): Promise<
  | { ok: true; customerId: string; fyKey: string; workspaceId: string; boardId: string }
  | { ok: false; error: string; status: number }
> {
  const [taskRow] = await db
    .select({
      boardId: tasks.boardId,
      workspaceId: boards.workspaceId,
      orgId: workspaces.orgId,
    })
    .from(tasks)
    .innerJoin(boards, eq(boards.id, tasks.boardId))
    .innerJoin(workspaces, eq(workspaces.id, boards.workspaceId))
    .where(eq(tasks.id, input.taskId))
    .limit(1);

  if (!taskRow || taskRow.orgId !== input.orgId) {
    return { ok: false, error: "Not found", status: 404 };
  }

  const { loadTaskCustomersByTaskIds } = await import("@/lib/tasks/customers");
  const map = await loadTaskCustomersByTaskIds(db, [input.taskId]);
  const linked = map.get(input.taskId) ?? [];
  if (linked.length === 0) {
    return { ok: false, error: "Task has no customers", status: 400 };
  }

  let customerId = input.customerId ?? null;
  if (!customerId) {
    if (linked.length === 1) customerId = linked[0]!.id;
    else return { ok: false, error: "customerId is required when task has multiple customers", status: 400 };
  }
  if (!linked.some((c) => c.id === customerId)) {
    return { ok: false, error: "Customer is not linked to this task", status: 400 };
  }

  const [latest] = await db
    .select({ fyKey: fileExplorerEntries.fyKey })
    .from(fileExplorerEntries)
    .where(
      and(
        eq(fileExplorerEntries.orgId, input.orgId),
        eq(fileExplorerEntries.taskId, input.taskId),
        eq(fileExplorerEntries.customerId, customerId)
      )
    )
    .orderBy(desc(fileExplorerEntries.uploadedAt))
    .limit(1);

  return {
    ok: true,
    customerId,
    fyKey: latest?.fyKey ?? currentIndianFyKey(),
    workspaceId: taskRow.workspaceId!,
    boardId: taskRow.boardId,
  };
}
