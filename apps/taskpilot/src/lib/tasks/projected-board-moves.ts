/**
 * What dropping a card on a collaborator's projected board does. A drop over another column (or
 * over a card in another column) moves the task to that column — a status change, checked again
 * by the server. A drop in the task's own column does nothing: card order within a column is the
 * owner's board order, shared by everyone, so collaborators do not reorder.
 */
export function resolveProjectedMove(args: {
  tasks: ReadonlyArray<{ id: string; columnId: string }>;
  columnIds: readonly string[];
  activeId: string;
  overId: string | null | undefined;
}): { taskId: string; fromColumnId: string; toColumnId: string } | null {
  const { tasks, columnIds, activeId, overId } = args;
  if (!overId) return null;
  const task = tasks.find((t) => t.id === activeId);
  if (!task) return null;
  const toColumnId = columnIds.includes(overId) ? overId : tasks.find((t) => t.id === overId)?.columnId;
  if (!toColumnId || !columnIds.includes(toColumnId) || toColumnId === task.columnId) return null;
  return { taskId: task.id, fromColumnId: task.columnId, toColumnId };
}
