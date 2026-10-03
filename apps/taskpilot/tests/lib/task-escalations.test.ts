import { describe, expect, it } from "vitest";
import { canUserViewEscalation } from "@/lib/tasks/collaborators";

describe("Task Escalation & Notification Tests", () => {
  const SENDER_ID = "11111111-1111-4111-a111-111111111111";
  const RECIPIENT_ID = "22222222-2222-4222-a222-222222222222";
  const THIRD_PARTY_ID = "33333333-3333-4333-a333-333333333333";
  const regularOrgMemberIds = new Set([SENDER_ID]);

  it("identifies escalation recipient correctly for board task highlight", () => {
    const taskEscalations = [
      {
        id: "esc-1",
        taskId: "task-1",
        recipientUserId: RECIPIENT_ID,
        escalatedByUserId: SENDER_ID,
        urgencyLevel: "urgent",
        status: "sent",
        createdAt: new Date(),
      },
    ];

    // For the recipient user:
    const isRecipient = taskEscalations.some((e) => e.recipientUserId === RECIPIENT_ID);
    const isEscalated = taskEscalations.length > 0;
    const urgency = taskEscalations[0]?.urgencyLevel;

    expect(isRecipient).toBe(true);
    expect(isEscalated).toBe(true);
    expect(urgency).toBe("urgent");

    // For a third party or manager/creator who is not the recipient:
    const isManagerRecipient = taskEscalations.some((e) => e.recipientUserId === SENDER_ID);
    const isManagerHighlighted = isManagerRecipient; // Board highlight condition: only highlighted for recipient
    expect(isManagerRecipient).toBe(false);
    expect(isManagerHighlighted).toBe(false);

    const isThirdPartyRecipient = taskEscalations.some((e) => e.recipientUserId === THIRD_PARTY_ID);
    expect(isThirdPartyRecipient).toBe(false);
  });

  it("verifies visibility boundaries for recipient viewing escalation", () => {
    const isRecipientVisible = canUserViewEscalation({
      callerUserId: RECIPIENT_ID,
      isCustomer: false,
      isCollaboratorRole: true,
      escalationSenderUserId: SENDER_ID,
      escalationRecipientUserId: RECIPIENT_ID,
      regularOrgMemberIds,
    });

    expect(isRecipientVisible).toBe(true);

    const isUnrelatedVisible = canUserViewEscalation({
      callerUserId: THIRD_PARTY_ID,
      isCustomer: false,
      isCollaboratorRole: true,
      escalationSenderUserId: SENDER_ID,
      escalationRecipientUserId: RECIPIENT_ID,
      regularOrgMemberIds,
    });

    expect(isUnrelatedVisible).toBe(false);
  });

  it("ensures other management/creators not party to escalation cannot view escalation history", () => {
    const OTHER_MANAGER_ID = "44444444-4444-4444-a444-444444444444";
    const canOtherManagerView = canUserViewEscalation({
      callerUserId: OTHER_MANAGER_ID,
      isCustomer: false,
      isCollaboratorRole: false,
      escalationSenderUserId: SENDER_ID,
      escalationRecipientUserId: RECIPIENT_ID,
      regularOrgMemberIds,
    });

    expect(canOtherManagerView).toBe(false);
  });
});
