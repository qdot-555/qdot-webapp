export type ChatKind = "dm" | "group" | "customer";
export type ParticipantKind = "member" | "customer";

export interface InboxThread {
  id: string;
  orgId: string;
  kind: ChatKind;
  title: string | null;
  lastMessageAt: string | null;
  updatedAt: string;
  unread: boolean;
  preview: string | null;
  archived: boolean;
  participants: Array<{
    userId: string;
    participantKind: ParticipantKind;
    customerId: string | null;
    displayName: string | null;
    avatarUrl: string | null;
  }>;
}
