import { describe, expect, it } from "vitest";
import {
  computeMergedCollaboratorUserIds,
  filterVisibleCollaboratorsForTier,
  filterVisibleAssigneesForTier,
  canUserViewEscalation,
  type TaskCollaboratorLite,
} from "@/lib/tasks/collaborators";

describe("Collaboration Multi-Tier Hierarchy Tests", () => {
  // Test User IDs
  const OWNER_ID = "11111111-1111-4111-a111-111111111111";
  const ADMIN_ID = "22222222-2222-4222-a222-222222222222";
  const CONTRACTOR_1_ID = "33333333-3333-4333-a333-333333333333"; // 3rd party
  const CONTRACTOR_2_ID = "44444444-4444-4444-a444-444444444444"; // Ajay (invited by 3rd party)
  const CONTRACTOR_3_ID = "55555555-5555-4555-a555-555555555555"; // Vijay (invited by Ajay)
  const CONTRACTOR_B_ID = "66666666-6666-4666-a666-666666666666"; // Direct contractor B (invited by Owner)
  const CUSTOMER_ID = "77777777-7777-4777-a777-777777777777";

  const regularOrgMemberIds = new Set([OWNER_ID, ADMIN_ID]);

  // Inviter hierarchy map
  const inviterMap = new Map<string, string>([
    [CONTRACTOR_1_ID, OWNER_ID], // 3rd party invited by Owner (Tier 2)
    [CONTRACTOR_2_ID, CONTRACTOR_1_ID], // Ajay invited by 3rd party (Tier 3)
    [CONTRACTOR_3_ID, CONTRACTOR_2_ID], // Vijay invited by Ajay (Tier 4)
    [CONTRACTOR_B_ID, OWNER_ID], // Contractor B invited by Owner (Tier 2)
  ]);

  describe("computeMergedCollaboratorUserIds (Multi-Tier Preservation)", () => {
    it("allows Owner (Tier 1) to assign direct collaborator (3rd party)", () => {
      const merged = computeMergedCollaboratorUserIds({
        callerUserId: OWNER_ID,
        isCallerCollaborator: false,
        newCollaboratorUserIds: [CONTRACTOR_1_ID],
        existingCollaboratorUserIds: [],
        inviterMap,
        regularOrgMemberIds,
      });

      expect(merged).toEqual([CONTRACTOR_1_ID]);
    });

    it("preserves 3rd party when 3rd party (Tier 2) adds sub-collaborator Ajay (Tier 3)", () => {
      const merged = computeMergedCollaboratorUserIds({
        callerUserId: CONTRACTOR_1_ID,
        isCallerCollaborator: true,
        newCollaboratorUserIds: [CONTRACTOR_2_ID],
        existingCollaboratorUserIds: [CONTRACTOR_1_ID],
        inviterMap,
        regularOrgMemberIds,
      });

      // Both 3rd party (upstream) and Ajay (sub-collaborator) must be preserved!
      expect(merged).toContain(CONTRACTOR_1_ID);
      expect(merged).toContain(CONTRACTOR_2_ID);
      expect(merged).toHaveLength(2);
    });

    it("preserves upstream 3rd party when Ajay (Tier 3) adds Vijay (Tier 4)", () => {
      const merged = computeMergedCollaboratorUserIds({
        callerUserId: CONTRACTOR_2_ID,
        isCallerCollaborator: true,
        newCollaboratorUserIds: [CONTRACTOR_3_ID],
        existingCollaboratorUserIds: [CONTRACTOR_1_ID, CONTRACTOR_2_ID],
        inviterMap,
        regularOrgMemberIds,
      });

      expect(merged).toContain(CONTRACTOR_1_ID);
      expect(merged).toContain(CONTRACTOR_2_ID);
      expect(merged).toContain(CONTRACTOR_3_ID);
      expect(merged).toHaveLength(3);
    });

    it("preserves downstream Ajay when Owner (Tier 1) updates task and retains 3rd party", () => {
      const merged = computeMergedCollaboratorUserIds({
        callerUserId: OWNER_ID,
        isCallerCollaborator: false,
        newCollaboratorUserIds: [CONTRACTOR_1_ID],
        existingCollaboratorUserIds: [CONTRACTOR_1_ID, CONTRACTOR_2_ID],
        inviterMap,
        regularOrgMemberIds,
      });

      expect(merged).toContain(CONTRACTOR_1_ID);
      expect(merged).toContain(CONTRACTOR_2_ID);
      expect(merged).toHaveLength(2);
    });

    it("drops downstream Ajay when Owner (Tier 1) removes 3rd party", () => {
      const merged = computeMergedCollaboratorUserIds({
        callerUserId: OWNER_ID,
        isCallerCollaborator: false,
        newCollaboratorUserIds: [],
        existingCollaboratorUserIds: [CONTRACTOR_1_ID, CONTRACTOR_2_ID],
        inviterMap,
        regularOrgMemberIds,
      });

      expect(merged).toEqual([]);
    });

    it("replaces 3rd party with Contractor B and drops Ajay (since 3rd party was removed)", () => {
      const merged = computeMergedCollaboratorUserIds({
        callerUserId: OWNER_ID,
        isCallerCollaborator: false,
        newCollaboratorUserIds: [CONTRACTOR_B_ID],
        existingCollaboratorUserIds: [CONTRACTOR_1_ID, CONTRACTOR_2_ID],
        inviterMap,
        regularOrgMemberIds,
      });

      expect(merged).toEqual([CONTRACTOR_B_ID]);
    });
  });

  describe("filterVisibleCollaboratorsForTier (Board Boundary Visibility)", () => {
    const allTaskCollaborators: TaskCollaboratorLite[] = [
      {
        userId: CONTRACTOR_1_ID,
        displayName: "3rd Party Contractor",
        email: "3rdparty@qdot.org.in",
        avatarUrl: null,
      },
      {
        userId: CONTRACTOR_2_ID,
        displayName: "Ajay Sub-contractor",
        email: "ajay@gmail.com",
        avatarUrl: null,
      },
    ];

    it("shows only direct collaborator (3rd party) to Owner (Tier 1), hiding sub-collaborator (Ajay)", () => {
      const visible = filterVisibleCollaboratorsForTier({
        collaborators: allTaskCollaborators,
        currentUserId: OWNER_ID,
        isCollaboratorRole: false,
        inviterMap,
        regularOrgMemberIds,
      });

      expect(visible.map((c) => c.userId)).toEqual([CONTRACTOR_1_ID]);
    });

    it("shows direct collaborator to Owner even if inviter is null/untracked (direct org member)", () => {
      const untrackedCollab: TaskCollaboratorLite = {
        userId: "99999999-9999-4999-a999-999999999999",
        displayName: "Direct Legacy Collab",
        email: "legacy@org.in",
        avatarUrl: null,
      };

      const visible = filterVisibleCollaboratorsForTier({
        collaborators: [untrackedCollab],
        currentUserId: OWNER_ID,
        isCollaboratorRole: false,
        inviterMap, // does not have untrackedCollab
        regularOrgMemberIds,
      });

      expect(visible.map((c) => c.userId)).toEqual([untrackedCollab.userId]);
    });

    it("shows only sub-collaborator (Ajay) to 3rd party (Tier 2), excluding self", () => {
      const visible = filterVisibleCollaboratorsForTier({
        collaborators: allTaskCollaborators,
        currentUserId: CONTRACTOR_1_ID,
        isCollaboratorRole: true,
        inviterMap,
        regularOrgMemberIds,
      });

      expect(visible.map((c) => c.userId)).toEqual([CONTRACTOR_2_ID]);
    });

    it("shows empty list for Ajay (Tier 3) when no sub-collaborator is invited by Ajay", () => {
      const visible = filterVisibleCollaboratorsForTier({
        collaborators: allTaskCollaborators,
        currentUserId: CONTRACTOR_2_ID,
        isCollaboratorRole: true,
        isSubCollaborator: true,
        delegatorUserId: CONTRACTOR_1_ID,
        inviterMap,
        regularOrgMemberIds,
      });

      expect(visible).toEqual([]);
    });

    it("shows Vijay to Ajay (Tier 3) when Vijay was invited by Ajay", () => {
      const collabsWithVijay: TaskCollaboratorLite[] = [
        ...allTaskCollaborators,
        {
          userId: CONTRACTOR_3_ID,
          displayName: "Vijay Sub-sub-contractor",
          email: "vijay@gmail.com",
          avatarUrl: null,
        },
      ];

      const visible = filterVisibleCollaboratorsForTier({
        collaborators: collabsWithVijay,
        currentUserId: CONTRACTOR_2_ID,
        isCollaboratorRole: true,
        isSubCollaborator: true,
        delegatorUserId: CONTRACTOR_1_ID,
        inviterMap,
        regularOrgMemberIds,
      });

      expect(visible.map((c) => c.userId)).toEqual([CONTRACTOR_3_ID]);
    });
  });

  describe("filterVisibleAssigneesForTier (Assignee Tier Boundaries)", () => {
    const mergedAssignees = [
      { userId: OWNER_ID, displayName: "Roopendra", avatarUrl: null },
      { userId: ADMIN_ID, displayName: "Admin", avatarUrl: null },
      { userId: CONTRACTOR_1_ID, displayName: "3rd Party", avatarUrl: null },
      { userId: CONTRACTOR_2_ID, displayName: "Ajay", avatarUrl: null },
    ];

    it("Owner (Tier 1) sees regular members and direct collaborators; sub-collaborator (Ajay) is excluded", () => {
      const visible = filterVisibleAssigneesForTier({
        mergedAssignees,
        currentUserId: OWNER_ID,
        isCollaboratorRole: false,
        inviterMap,
        regularOrgMemberIds,
      });

      expect(visible.map((a) => a.userId)).toEqual([
        OWNER_ID,
        ADMIN_ID,
        CONTRACTOR_1_ID,
      ]);
    });

    it("Ajay (Tier 3) sees only themselves and direct delegator (3rd party)", () => {
      const visible = filterVisibleAssigneesForTier({
        mergedAssignees,
        currentUserId: CONTRACTOR_2_ID,
        isCollaboratorRole: true,
        isSubCollaborator: true,
        delegatorUserId: CONTRACTOR_1_ID,
        inviterMap,
        regularOrgMemberIds,
      });

      expect(visible.map((a) => a.userId)).toEqual([
        CONTRACTOR_1_ID,
        CONTRACTOR_2_ID,
      ]);
    });
  });

  describe("canUserViewEscalation (Escalation Privacy & Boundaries)", () => {
    it("Customer can only view escalations involving themselves and Project Lead", () => {
      expect(
        canUserViewEscalation({
          callerUserId: CUSTOMER_ID,
          isCustomer: true,
          isCollaboratorRole: false,
          escalationSenderUserId: CUSTOMER_ID,
          escalationRecipientUserId: OWNER_ID,
          regularOrgMemberIds,
        })
      ).toBe(true);

      expect(
        canUserViewEscalation({
          callerUserId: CUSTOMER_ID,
          isCustomer: true,
          isCollaboratorRole: false,
          escalationSenderUserId: OWNER_ID,
          escalationRecipientUserId: CONTRACTOR_1_ID,
          regularOrgMemberIds,
        })
      ).toBe(false);
    });

    it("Owner (Tier 1) sees Customer <-> Lead and Lead <-> Direct Collaborator escalations", () => {
      // Customer to Owner
      expect(
        canUserViewEscalation({
          callerUserId: OWNER_ID,
          isCustomer: false,
          isCollaboratorRole: false,
          escalationSenderUserId: CUSTOMER_ID,
          escalationRecipientUserId: OWNER_ID,
          regularOrgMemberIds,
        })
      ).toBe(true);

      // Owner to 3rd party
      expect(
        canUserViewEscalation({
          callerUserId: OWNER_ID,
          isCustomer: false,
          isCollaboratorRole: false,
          escalationSenderUserId: OWNER_ID,
          escalationRecipientUserId: CONTRACTOR_1_ID,
          regularOrgMemberIds,
        })
      ).toBe(true);

      // 3rd party to Ajay (downstream internal communication is hidden from Owner)
      expect(
        canUserViewEscalation({
          callerUserId: OWNER_ID,
          isCustomer: false,
          isCollaboratorRole: false,
          escalationSenderUserId: CONTRACTOR_1_ID,
          escalationRecipientUserId: CONTRACTOR_2_ID,
          regularOrgMemberIds,
        })
      ).toBe(false);

      // Admin (not party to Owner <-> 3rd party escalation) cannot view it
      expect(
        canUserViewEscalation({
          callerUserId: ADMIN_ID,
          isCustomer: false,
          isCollaboratorRole: false,
          escalationSenderUserId: OWNER_ID,
          escalationRecipientUserId: CONTRACTOR_1_ID,
          regularOrgMemberIds,
        })
      ).toBe(false);
    });

    it("3rd party (Tier 2) only sees escalations where they are the sender or recipient", () => {
      // Customer to Owner is hidden
      expect(
        canUserViewEscalation({
          callerUserId: CONTRACTOR_1_ID,
          isCustomer: false,
          isCollaboratorRole: true,
          escalationSenderUserId: CUSTOMER_ID,
          escalationRecipientUserId: OWNER_ID,
          regularOrgMemberIds,
        })
      ).toBe(false);

      // Owner to 3rd party is visible
      expect(
        canUserViewEscalation({
          callerUserId: CONTRACTOR_1_ID,
          isCustomer: false,
          isCollaboratorRole: true,
          escalationSenderUserId: OWNER_ID,
          escalationRecipientUserId: CONTRACTOR_1_ID,
          regularOrgMemberIds,
        })
      ).toBe(true);

      // 3rd party to Ajay is visible
      expect(
        canUserViewEscalation({
          callerUserId: CONTRACTOR_1_ID,
          isCustomer: false,
          isCollaboratorRole: true,
          escalationSenderUserId: CONTRACTOR_1_ID,
          escalationRecipientUserId: CONTRACTOR_2_ID,
          regularOrgMemberIds,
        })
      ).toBe(true);
    });

    it("Ajay (Tier 3) only sees escalations where Ajay is sender or recipient", () => {
      // Owner to 3rd party is hidden
      expect(
        canUserViewEscalation({
          callerUserId: CONTRACTOR_2_ID,
          isCustomer: false,
          isCollaboratorRole: true,
          escalationSenderUserId: OWNER_ID,
          escalationRecipientUserId: CONTRACTOR_1_ID,
          regularOrgMemberIds,
        })
      ).toBe(false);

      // 3rd party to Ajay is visible
      expect(
        canUserViewEscalation({
          callerUserId: CONTRACTOR_2_ID,
          isCustomer: false,
          isCollaboratorRole: true,
          escalationSenderUserId: CONTRACTOR_1_ID,
          escalationRecipientUserId: CONTRACTOR_2_ID,
          regularOrgMemberIds,
        })
      ).toBe(true);
    });
  });
});
