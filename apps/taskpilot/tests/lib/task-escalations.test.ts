import { describe, expect, it } from "vitest";
import { filterEscalationsForViewer } from "@/lib/tasks/escalations";
import { canUserViewEscalation } from "@/lib/tasks/collaborators";

describe("Task Escalation & Notification Tests", () => {
  const SENDER_ID = "11111111-1111-4111-a111-111111111111";
  const RECIPIENT_ID = "22222222-2222-4222-a222-222222222222";
  const THIRD_PARTY_ID = "33333333-3333-4333-a333-333333333333";
  const OTHER_USER_ID = "44444444-4444-4444-a444-444444444444";
  const regularOrgMemberIds = new Set([SENDER_ID]);

  describe("filterEscalationsForViewer", () => {
    const fixtureRows = [
      {
        id: "esc-1",
        taskId: "task-1",
        escalatedByUserId: SENDER_ID,
        recipientUserId: RECIPIENT_ID,
        urgencyLevel: "urgent",
      },
      {
        id: "esc-2",
        taskId: "task-2",
        escalatedByUserId: THIRD_PARTY_ID,
        recipientUserId: OTHER_USER_ID,
        urgencyLevel: "normal",
      },
    ];

    it("allows the sender to see their own escalations", () => {
      const visible = filterEscalationsForViewer(fixtureRows, SENDER_ID);
      expect(visible).toHaveLength(1);
      expect(visible[0].id).toBe("esc-1");
    });

    it("allows the recipient to see escalations sent to them", () => {
      const visible = filterEscalationsForViewer(fixtureRows, RECIPIENT_ID);
      expect(visible).toHaveLength(1);
      expect(visible[0].id).toBe("esc-1");
    });

    it("hides other people's escalations from unrelated viewers", () => {
      const visible = filterEscalationsForViewer(fixtureRows, "99999999-9999-4999-a999-999999999999");
      expect(visible).toHaveLength(0);
    });

    it("returns empty array for invalid inputs", () => {
      expect(filterEscalationsForViewer([], SENDER_ID)).toHaveLength(0);
      expect(filterEscalationsForViewer(fixtureRows, "")).toHaveLength(0);
    });
  });

  describe("canUserViewEscalation", () => {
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
      const canOtherManagerView = canUserViewEscalation({
        callerUserId: OTHER_USER_ID,
        isCustomer: false,
        isCollaboratorRole: false,
        escalationSenderUserId: SENDER_ID,
        escalationRecipientUserId: RECIPIENT_ID,
        regularOrgMemberIds,
      });

      expect(canOtherManagerView).toBe(false);
    });
  });
});
