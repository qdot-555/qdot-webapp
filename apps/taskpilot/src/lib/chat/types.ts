export type ChatKind = "dm" | "group" | "customer";
export type ParticipantKind = "member" | "customer";

/** Own-message delivery tick (server-derived from peer receipts). */
export type MessageDeliveryStatus = "sent" | "delivered" | "read";

export interface MessageDelivery {
  status: MessageDeliveryStatus;
  deliveredAt: string | null;
  readAt: string | null;
}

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
