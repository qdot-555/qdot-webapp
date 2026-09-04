import { isDoneColumnKind } from "@/lib/tasks/completion";

export type HandoffBoardLite = {
  id: string;
  todoColumn: { id: string; name?: string } | null;
};

export function countEligibleHandoffBoards(
  boards: HandoffBoardLite[],
  currentBoardId: string
): number {
  return boards.filter((b) => b.id !== currentBoardId && b.todoColumn != null).length;
}

export type HandoffPromptInput = {
  persistSucceeded: boolean;
  readOnly: boolean;
  fromKind: string | undefined | null;
  toKind: string | undefined | null;
  otherEligibleBoardCount: number;
  skipBoardIds?: string[];
  currentBoardId: string;
};

export function shouldOfferBoardHandoff(input: HandoffPromptInput): boolean {
  if (!input.persistSucceeded) return false;
  if (input.readOnly) return false;
  if (isDoneColumnKind(input.fromKind)) return false;
  if (!isDoneColumnKind(input.toKind)) return false;
  if (input.otherEligibleBoardCount < 1) return false;
  if (input.skipBoardIds?.includes(input.currentBoardId)) return false;
  return true;
}
