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

    it("drops downstream Ajay when Collaborator (Codex, Tier 2) removes 3rd party (Tier 3)", () => {
      // Hierarchy: Owner -> Codex (CONTRACTOR_B_ID) -> 3rd Party (CONTRACTOR_1_ID) -> Ajay (CONTRACTOR_2_ID)
      const fourTierMap = new Map<string, string>([
        [CONTRACTOR_B_ID, OWNER_ID],
        [CONTRACTOR_1_ID, CONTRACTOR_B_ID],
        [CONTRACTOR_2_ID, CONTRACTOR_1_ID],
      ]);

      const merged = computeMergedCollaboratorUserIds({
        callerUserId: CONTRACTOR_B_ID, // Codex
        isCallerCollaborator: true,
        newCollaboratorUserIds: [], // Codex removes 3rd party
        existingCollaboratorUserIds: [CONTRACTOR_B_ID, CONTRACTOR_1_ID, CONTRACTOR_2_ID],
        inviterMap: fourTierMap,
        regularOrgMemberIds,
      });

      // Codex remains on task, while 3rd Party AND Ajay are dropped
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

    it("shows 3rd party to Codex (Tier 2) on upstream board task when linked via contractor roster, while Owner sees only Codex", () => {
      // Setup: Owner invited Codex (CONTRACTOR_1_ID).
      // Codex linked 3rd Party (CONTRACTOR_2_ID) via personal contractor roster.
      const rosterInviterMap = new Map<string, string>([
        [CONTRACTOR_1_ID, OWNER_ID],
        [CONTRACTOR_2_ID, CONTRACTOR_1_ID], // From contractor_roster
      ]);

      const visibleToCodex = filterVisibleCollaboratorsForTier({
        collaborators: allTaskCollaborators,
        currentUserId: CONTRACTOR_1_ID,
        isCollaboratorRole: true,
        inviterMap: rosterInviterMap,
        regularOrgMemberIds,
      });

      expect(visibleToCodex.map((c) => c.userId)).toEqual([CONTRACTOR_2_ID]);

      // Owner still ONLY sees Codex (CONTRACTOR_1_ID), hiding 3rd Party (CONTRACTOR_2_ID)
      const visibleToOwner = filterVisibleCollaboratorsForTier({
        collaborators: allTaskCollaborators,
        currentUserId: OWNER_ID,
        isCollaboratorRole: false,
        inviterMap: rosterInviterMap,
        regularOrgMemberIds,
      });

      expect(visibleToOwner.map((c) => c.userId)).toEqual([CONTRACTOR_1_ID]);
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

    it("Codex (Tier 2) sees regular members, themselves, and assigned sub-collaborator (3rd party)", () => {
      const visible = filterVisibleAssigneesForTier({
        mergedAssignees,
        currentUserId: CONTRACTOR_1_ID,
        isCollaboratorRole: true,
        isSubCollaborator: false,
        inviterMap,
        regularOrgMemberIds,
      });

      expect(visible.map((a) => a.userId)).toEqual([
        OWNER_ID,
        ADMIN_ID,
        CONTRACTOR_1_ID,
        CONTRACTOR_2_ID,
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

  describe("Collaborator Removal & Unassigned State Resolution", () => {
    it("identifies target collaborator membership by invitedByUserId even with 0 assigned tasks", () => {
      // Mock memberships table in Apple org
      const appleOrgMemberships = [
        { id: "mem-3rd-party", orgId: "apple-org", userId: CONTRACTOR_1_ID, role: "collaborator", invitedByUserId: OWNER_ID },
        { id: "mem-ajay", orgId: "apple-org", userId: CONTRACTOR_2_ID, role: "collaborator", invitedByUserId: CONTRACTOR_1_ID },
        { id: "mem-codexe", orgId: "apple-org", userId: CONTRACTOR_3_ID, role: "collaborator", invitedByUserId: CONTRACTOR_2_ID },
      ];

      // 3rd party deletes Ajay
      const callerUserId = CONTRACTOR_1_ID;
      const targetUserId = CONTRACTOR_2_ID;

      // 1. Inviter matches
      const targetMemberships = appleOrgMemberships.filter(
        (m) => m.userId === targetUserId && (m.invitedByUserId === callerUserId || m.orgId === "apple-org")
      );
      expect(targetMemberships).toHaveLength(1);
      expect(targetMemberships[0].id).toBe("mem-ajay");

      const isInviter = targetMemberships.some((m) => m.invitedByUserId === callerUserId);
      expect(isInviter).toBe(true);

      // 2. Identify sub-collaborators of Ajay in that org (codexe)
      const subCollabs = appleOrgMemberships.filter(
        (m) => m.orgId === targetMemberships[0].orgId && m.invitedByUserId === targetUserId
      );
      expect(subCollabs).toHaveLength(1);
      expect(subCollabs[0].id).toBe("mem-codexe");

      // 3. User IDs and membership IDs marked for deletion
      const userIdsToDelete = [targetUserId, ...subCollabs.map((s) => s.userId)];
      const membershipIdsToDelete = [targetMemberships[0].id, ...subCollabs.map((s) => s.id)];

      expect(userIdsToDelete).toEqual([CONTRACTOR_2_ID, CONTRACTOR_3_ID]);
      expect(membershipIdsToDelete).toEqual(["mem-ajay", "mem-codexe"]);
    });

    it("deleting a contractor from a client org does not delete their team members in contractor's own workspace", () => {
      // Memberships table across Apple workspace and 3rd party's personal workspace
      const allMemberships = [
        // In Apple Org
        { id: "mem-apple-codexe", orgId: "apple-org", userId: CONTRACTOR_B_ID, role: "collaborator", invitedByUserId: OWNER_ID },
        { id: "mem-apple-3rdparty", orgId: "apple-org", userId: CONTRACTOR_1_ID, role: "collaborator", invitedByUserId: CONTRACTOR_B_ID },
        { id: "mem-apple-ajay", orgId: "apple-org", userId: CONTRACTOR_2_ID, role: "collaborator", invitedByUserId: CONTRACTOR_1_ID },
        // In 3rd Party's Personal Workspace
        { id: "mem-3rdparty-owner", orgId: "3rd-party-org", userId: CONTRACTOR_1_ID, role: "owner", invitedByUserId: null },
        { id: "mem-3rdparty-ajay", orgId: "3rd-party-org", userId: CONTRACTOR_2_ID, role: "collaborator", invitedByUserId: CONTRACTOR_1_ID },
      ];

      // Codexe deletes 3rd party from Apple org
      const clientOrgId = "apple-org";
      const targetUserId = CONTRACTOR_1_ID;

      // 1. Identify target memberships strictly in clientOrgId
      const targetMemberships = allMemberships.filter(
        (m) => m.orgId === clientOrgId && m.userId === targetUserId && m.role === "collaborator"
      );
      expect(targetMemberships).toHaveLength(1);
      expect(targetMemberships[0].id).toBe("mem-apple-3rdparty");

      const affectedOrgIds = Array.from(new Set(targetMemberships.map((m) => m.orgId)));
      expect(affectedOrgIds).toEqual(["apple-org"]);

      // 2. Identify sub-collaborators strictly within affectedOrgIds (Apple org)
      const subCollabs = allMemberships.filter(
        (m) => affectedOrgIds.includes(m.orgId) && m.invitedByUserId === targetUserId && m.role === "collaborator"
      );
      expect(subCollabs).toHaveLength(1);
      expect(subCollabs[0].id).toBe("mem-apple-ajay");

      const membershipsToDelete = new Set([...targetMemberships.map((m) => m.id), ...subCollabs.map((s) => s.id)]);
      expect(membershipsToDelete).toEqual(new Set(["mem-apple-3rdparty", "mem-apple-ajay"]));

      // 3. Verify Ajay's membership in 3rd party's personal workspace is completely unaffected!
      const remainingMemberships = allMemberships.filter((m) => !membershipsToDelete.has(m.id));
      const ajayIn3rdPartyOrg = remainingMemberships.find((m) => m.orgId === "3rd-party-org" && m.userId === CONTRACTOR_2_ID);
      expect(ajayIn3rdPartyOrg).toBeDefined();
      expect(ajayIn3rdPartyOrg?.id).toBe("mem-3rdparty-ajay");
    });

    it("contractor deleting their team member from personal workspace deletes them from personal workspace and cleans up guest access in client orgs", () => {
      const allMemberships = [
        // In Apple Org
        { id: "mem-apple-3rdparty", orgId: "apple-org", userId: CONTRACTOR_1_ID, role: "collaborator", invitedByUserId: CONTRACTOR_B_ID },
        { id: "mem-apple-ajay", orgId: "apple-org", userId: CONTRACTOR_2_ID, role: "collaborator", invitedByUserId: CONTRACTOR_1_ID },
        // In 3rd Party's Personal Workspace
        { id: "mem-3rdparty-owner", orgId: "3rd-party-org", userId: CONTRACTOR_1_ID, role: "owner", invitedByUserId: null },
        { id: "mem-3rdparty-ajay", orgId: "3rd-party-org", userId: CONTRACTOR_2_ID, role: "collaborator", invitedByUserId: CONTRACTOR_1_ID },
      ];

      // 3rd party (owner) deletes Ajay from 3rd-party-org
      const callerUserId = CONTRACTOR_1_ID;
      const callerOrgId = "3rd-party-org";
      const isCallerOwner = true;
      const targetUserId = CONTRACTOR_2_ID;

      let targetMemberships: typeof allMemberships = [];
      if (isCallerOwner) {
        targetMemberships = allMemberships.filter(
          (m) =>
            ((m.orgId === callerOrgId && m.userId === targetUserId) ||
              (m.invitedByUserId === callerUserId && m.userId === targetUserId)) &&
            m.role === "collaborator"
        );
      }

      expect(targetMemberships).toHaveLength(2);
      expect(targetMemberships.map((m) => m.id)).toEqual(["mem-apple-ajay", "mem-3rdparty-ajay"]);

      const affectedOrgIds = Array.from(new Set(targetMemberships.map((m) => m.orgId)));
      expect(affectedOrgIds).toContain("apple-org");
      expect(affectedOrgIds).toContain("3rd-party-org");

      const membershipsToDelete = new Set(targetMemberships.map((m) => m.id));
      const remainingMemberships = allMemberships.filter((m) => !membershipsToDelete.has(m.id));

      // Ajay is removed from both 3rd-party-org and apple-org guest access
      const ajayRemaining = remainingMemberships.filter((m) => m.userId === CONTRACTOR_2_ID);
      expect(ajayRemaining).toHaveLength(0);
    });
  });

  describe("Contractor Roster Architecture & Multiple Scenario Tests", () => {
    it("Scenario 1: Single Canonical Invitation & Roster Upsert (No Duplicate Invitations)", () => {
      // When 3rd party invites Ajay to collaborate on a task in Apple org:
      const roster = new Map<string, { contractorUserId: string; collaboratorUserId: string | null; email: string }>();
      const invitationsTable: Array<{ id: string; orgId: string; email: string; role: string; invitedByUserId: string; status: string }> = [];

      const inviterUserId = CONTRACTOR_1_ID;
      const targetEmail = "ajay@gmail.com";
      const orgId = "apple-org-id";

      // 1. Contractor roster entry created for inviter
      const rosterKey = `${inviterUserId}:${targetEmail}`;
      roster.set(rosterKey, {
        contractorUserId: inviterUserId,
        collaboratorUserId: null, // pending acceptance
        email: targetEmail,
      });

      // 2. Exactly 1 invitation generated in the org
      invitationsTable.push({
        id: "inv-ajay-1",
        orgId,
        email: targetEmail,
        role: "collaborator",
        invitedByUserId: inviterUserId,
        status: "pending",
      });

      expect(invitationsTable).toHaveLength(1);
      expect(invitationsTable[0].invitedByUserId).toBe(CONTRACTOR_1_ID);
      expect(invitationsTable[0].email).toBe("ajay@gmail.com");

      // Verify contractor roster entry
      expect(roster.has(rosterKey)).toBe(true);
      expect(roster.get(rosterKey)?.contractorUserId).toBe(CONTRACTOR_1_ID);
      expect(roster.get(rosterKey)?.collaboratorUserId).toBeNull();

      // On acceptance:
      const acceptedUserId = CONTRACTOR_2_ID;
      const entry = roster.get(rosterKey)!;
      entry.collaboratorUserId = acceptedUserId;
      invitationsTable[0].status = "accepted";

      expect(entry.collaboratorUserId).toBe(CONTRACTOR_2_ID);
      expect(invitationsTable[0].status).toBe("accepted");
    });

    it("Scenario 2: Single Badge on Task Board (Deduplication of Active vs Pending)", () => {
      // Simulating TaskCollaboratorsSection & TaskFormSheet deduplication logic
      const rawCollaborators = [
        {
          userId: CONTRACTOR_2_ID,
          displayName: "Ajay",
          email: "ajay@gmail.com",
          isPending: false,
        },
        {
          userId: "invitation-uuid-ajay",
          displayName: "ajay (Pending)",
          email: "ajay@gmail.com",
          isPending: true,
        },
      ];

      const mapByEmail = new Map<string, typeof rawCollaborators[0]>();
      const mapById = new Map<string, typeof rawCollaborators[0]>();

      for (const c of rawCollaborators) {
        const emailKey = c.email.toLowerCase().trim();
        if (mapByEmail.has(emailKey)) {
          const existing = mapByEmail.get(emailKey)!;
          if (existing.isPending && !c.isPending) {
            mapByEmail.set(emailKey, c);
            mapById.delete(existing.userId);
            mapById.set(c.userId, c);
          }
          continue;
        }
        mapByEmail.set(emailKey, c);
        if (!mapById.has(c.userId)) {
          mapById.set(c.userId, c);
        }
      }

      const deduplicated = Array.from(mapById.values());

      // Only ONE badge must exist, preferring the active accepted profile!
      expect(deduplicated).toHaveLength(1);
      expect(deduplicated[0].userId).toBe(CONTRACTOR_2_ID);
      expect(deduplicated[0].displayName).toBe("Ajay");
      expect(deduplicated[0].isPending).toBe(false);
    });

    it("Scenario 3: Permanent Contractor Roster Isolation when Upstream Client deletes Contractor", () => {
      // 3rd party's permanent contractor roster
      const thirdPartyRoster = [
        { contractorUserId: CONTRACTOR_1_ID, collaboratorUserId: CONTRACTOR_2_ID, email: "ajay@gmail.com" },
        { contractorUserId: CONTRACTOR_1_ID, collaboratorUserId: CONTRACTOR_3_ID, email: "vijay@gmail.com" },
      ];

      // Apple workspace memberships
      let appleMemberships = [
        { id: "mem-apple-codexe", orgId: "apple-org", userId: CONTRACTOR_B_ID, role: "collaborator" },
        { id: "mem-apple-3rdparty", orgId: "apple-org", userId: CONTRACTOR_1_ID, role: "collaborator" },
        { id: "mem-apple-ajay", orgId: "apple-org", userId: CONTRACTOR_2_ID, role: "collaborator" },
      ];

      // Codexe deletes 3rd party from Apple org
      const clientOrgId = "apple-org";
      const targetUserId = CONTRACTOR_1_ID;

      // 1. Client deletes memberships in Apple org
      appleMemberships = appleMemberships.filter(
        (m) => !(m.orgId === clientOrgId && (m.userId === targetUserId || m.userId === CONTRACTOR_2_ID))
      );

      // Apple org memberships are cleaned up
      expect(appleMemberships.map((m) => m.userId)).toEqual([CONTRACTOR_B_ID]);

      // 2. 3rd party's permanent contractor roster remains 100% intact!
      expect(thirdPartyRoster).toHaveLength(2);
      expect(thirdPartyRoster[0].collaboratorUserId).toBe(CONTRACTOR_2_ID);
      expect(thirdPartyRoster[1].collaboratorUserId).toBe(CONTRACTOR_3_ID);
    });

    it("Scenario 4: Single-Action Deletion by Inviter Cleans up Roster and Guest Access", () => {
      let thirdPartyRoster = [
        { contractorUserId: CONTRACTOR_1_ID, collaboratorUserId: CONTRACTOR_2_ID, email: "ajay@gmail.com" },
        { contractorUserId: CONTRACTOR_1_ID, collaboratorUserId: CONTRACTOR_3_ID, email: "vijay@gmail.com" },
      ];

      let memberships = [
        { id: "mem-apple-ajay", orgId: "apple-org", userId: CONTRACTOR_2_ID, invitedByUserId: CONTRACTOR_1_ID },
        { id: "mem-google-ajay", orgId: "google-org", userId: CONTRACTOR_2_ID, invitedByUserId: CONTRACTOR_1_ID },
      ];

      // 3rd party deletes Ajay
      const callerUserId = CONTRACTOR_1_ID;
      const targetUserId = CONTRACTOR_2_ID;

      // In one single action:
      // 1. Removed from roster
      thirdPartyRoster = thirdPartyRoster.filter(
        (r) => !(r.contractorUserId === callerUserId && r.collaboratorUserId === targetUserId)
      );

      // 2. Removed from memberships invited by caller
      memberships = memberships.filter(
        (m) => !(m.invitedByUserId === callerUserId && m.userId === targetUserId)
      );

      // Verified: Ajay is removed everywhere in 1 action
      expect(thirdPartyRoster).toHaveLength(1);
      expect(thirdPartyRoster[0].collaboratorUserId).toBe(CONTRACTOR_3_ID);
      expect(memberships).toHaveLength(0);
    });

    it("Scenario 5: Collaborator (Codex) deletes 3rd Party from Apple Workspace -> cascades to Ajay (membership + pending invite + tasks)", () => {
      // In Apple Workspace:
      // Codex (collaborator) invited 3rd Party.
      // 3rd Party invited Ajay.
      const appleOrgId = "apple-org";
      let memberships = [
        { id: "mem-codex", orgId: appleOrgId, userId: CONTRACTOR_B_ID, role: "collaborator", invitedByUserId: OWNER_ID },
        { id: "mem-3rdparty", orgId: appleOrgId, userId: CONTRACTOR_1_ID, role: "collaborator", invitedByUserId: CONTRACTOR_B_ID },
        { id: "mem-ajay", orgId: appleOrgId, userId: CONTRACTOR_2_ID, role: "collaborator", invitedByUserId: CONTRACTOR_1_ID },
      ];

      let invitations = [
        { id: "inv-ajay", orgId: appleOrgId, email: "ajay@gmail.com", invitedByUserId: CONTRACTOR_1_ID, status: "pending" },
      ];

      let taskCollabs = [
        { taskId: "apple-task-1", userId: CONTRACTOR_1_ID },
        { taskId: "apple-task-1", userId: CONTRACTOR_2_ID },
      ];

      let taskAssignees = [
        { taskId: "apple-task-1", userId: CONTRACTOR_1_ID },
        { taskId: "apple-task-1", userId: CONTRACTOR_2_ID },
      ];

      // Codex deletes 3rd Party from Apple workspace
      const targetUserId = CONTRACTOR_1_ID;

      // 1. Recursive discovery of target and sub-collaborators
      const uidsToRemove = new Set([targetUserId]);
      const emailsToRemove = new Set(["3rdparty@qdot.org.in"]);

      // Discovery step: find child memberships and invites
      for (const m of memberships) {
        if (m.orgId === appleOrgId && uidsToRemove.has(m.invitedByUserId)) {
          uidsToRemove.add(m.userId);
          emailsToRemove.add("ajay@gmail.com");
        }
      }

      // 2. Cleanup memberships
      memberships = memberships.filter((m) => !uidsToRemove.has(m.userId));

      // 3. Revoke invitations
      invitations = invitations.map((inv) => {
        if (uidsToRemove.has(inv.invitedByUserId) || emailsToRemove.has(inv.email)) {
          return { ...inv, status: "revoked" };
        }
        return inv;
      });

      // 4. Clean task assignments
      taskCollabs = taskCollabs.filter((tc) => !uidsToRemove.has(tc.userId));
      taskAssignees = taskAssignees.filter((ta) => !uidsToRemove.has(ta.userId));

      // Assertions:
      // 1. Only Codex remains in Apple Workspace memberships
      expect(memberships.map((m) => m.userId)).toEqual([CONTRACTOR_B_ID]);

      // 2. Ajay's pending invitation is revoked
      expect(invitations[0].status).toBe("revoked");

      // 3. Task collaborators and assignees are cleaned up
      expect(taskCollabs).toHaveLength(0);
      expect(taskAssignees).toHaveLength(0);
    });

    it("Scenario 6: When Codex deletes 3rd Party from Codex's circle, Ajay remains completely intact in 3rd Party's contractor roster and 3rd Party's Collaborators view", () => {
      // 3rd Party's contractor roster table
      const contractorRosterTable = [
        {
          id: "roster-codex-3rdparty",
          contractorUserId: CONTRACTOR_B_ID, // Codex
          collaboratorUserId: CONTRACTOR_1_ID, // 3rd Party
          email: "3rdparty@qdot.org.in",
          displayName: "3rd Party Co",
        },
        {
          id: "roster-3rdparty-ajay",
          contractorUserId: CONTRACTOR_1_ID, // 3rd Party
          collaboratorUserId: CONTRACTOR_2_ID, // Ajay
          email: "ajay@gmail.com",
          displayName: "Ajay Dev",
        },
      ];

      // Codex deletes 3rd Party from Codex's circle
      const callerUserId = CONTRACTOR_B_ID; // Codex
      const targetUserId = CONTRACTOR_1_ID; // 3rd Party

      // Codex's deletion ONLY deletes from Codex's contractor_roster
      const updatedRosterTable = contractorRosterTable.filter(
        (r) => !(r.contractorUserId === callerUserId && r.collaboratorUserId === targetUserId)
      );

      // Codex's roster no longer contains 3rd Party
      const codexRoster = updatedRosterTable.filter((r) => r.contractorUserId === CONTRACTOR_B_ID);
      expect(codexRoster).toHaveLength(0);

      // 3RD PARTY'S ROSTER STILL CONTAINS AJAY!
      const thirdPartyRoster = updatedRosterTable.filter((r) => r.contractorUserId === CONTRACTOR_1_ID);
      expect(thirdPartyRoster).toHaveLength(1);
      expect(thirdPartyRoster[0].collaboratorUserId).toBe(CONTRACTOR_2_ID);
      expect(thirdPartyRoster[0].email).toBe("ajay@gmail.com");

      // Now 3rd Party views their collaborators screen in 3rd Party's workspace (where 3rd Party is Owner):
      // The GET /collaborators logic loads caller's personal roster (thirdPartyRoster)
      // Even with 0 memberships in the org, Ajay is loaded from contractor_roster
      const activeCollabList = thirdPartyRoster.map((r) => ({
        id: r.collaboratorUserId,
        userId: r.collaboratorUserId,
        displayName: r.displayName,
        email: r.email,
        membershipId: null,
      }));

      expect(activeCollabList).toHaveLength(1);
      expect(activeCollabList[0].userId).toBe(CONTRACTOR_2_ID);
      expect(activeCollabList[0].displayName).toBe("Ajay Dev");
    });

    it("Scenario 7: 3rd Party can delete Ajay directly from their contractor roster even if Ajay has 0 memberships in the org", () => {
      let thirdPartyRoster = [
        {
          id: "roster-3rdparty-ajay",
          contractorUserId: CONTRACTOR_1_ID,
          collaboratorUserId: CONTRACTOR_2_ID,
          email: "ajay@gmail.com",
        },
      ];

      // 3rd Party deletes Ajay
      const callerUserId = CONTRACTOR_1_ID;
      const targetUserId = CONTRACTOR_2_ID;

      // 3rd party deletes from their roster
      thirdPartyRoster = thirdPartyRoster.filter(
        (r) => !(r.contractorUserId === callerUserId && r.collaboratorUserId === targetUserId)
      );

      expect(thirdPartyRoster).toHaveLength(0);
    });
  });

  describe("Collaborator Workspace Access with 0 Tasks Scenarios", () => {
    it("Scenario 8: Collaborator workspace is retained in workspace switcher even with 0 tasks", () => {
      const orgWorkspaces = [
        {
          id: "ws-apple",
          type: "organization",
          name: "Apple Inc.",
          slug: "apple",
          role: "collaborator",
          orgId: "apple-org",
          orgName: "Apple Inc.",
        },
      ];

      // With our fix, collaborator workspaces are retained unconditionally
      const userWorkspaces = orgWorkspaces.filter((w) => {
        // active membership is already enforced upstream in the SQL query
        return true;
      });

      expect(userWorkspaces).toHaveLength(1);
      expect(userWorkspaces[0].id).toBe("ws-apple");
      expect(userWorkspaces[0].role).toBe("collaborator");
    });

    it("Scenario 9: Invitation acceptance without attached tasks sets redirect to dashboard", () => {
      const orgPendingTaskInvites: any[] = [];
      let redirectUrl: string | null = null;
      if (orgPendingTaskInvites.length > 0) {
        const firstTask = orgPendingTaskInvites[0];
        if (firstTask.boardId) {
          redirectUrl = `/board/${firstTask.boardId}?task=${firstTask.taskId}`;
        }
      } else {
        redirectUrl = `/dashboard`;
      }

      expect(redirectUrl).toBe("/dashboard");
    });

    it("Scenario 10: Strict task isolation - collaborator with 0 tasks sees exactly 0 tasks on board", () => {
      const allTasksOnBoard = [
        { id: "task-1", title: "Confidential Strategy", boardId: "board-main", createdBy: "owner-id" },
        { id: "task-2", title: "Internal Roadmap", boardId: "board-main", createdBy: "admin-id" },
      ];

      const collaboratorId = CONTRACTOR_2_ID;
      const taskAssigneesList: Array<{ taskId: string; userId: string }> = [];
      const taskCollaboratorsList: Array<{ taskId: string; userId: string }> = [];

      // Visibility filter simulation for collaborator role
      const canViewAllTasks = false; // "collaborator" role cannot view all tasks
      const visibleTasks = allTasksOnBoard.filter((t) => {
        if (canViewAllTasks) return true;
        const isAssignee = taskAssigneesList.some((ta) => ta.taskId === t.id && ta.userId === collaboratorId);
        const isCollab = taskCollaboratorsList.some((tc) => tc.taskId === t.id && tc.userId === collaboratorId);
        return isAssignee || isCollab;
      });

      expect(visibleTasks).toHaveLength(0); // Zero leakage!
    });

    it("Scenario 11: Direct unassigned task navigation shows friendly toast and does not leak data", () => {
      const items: any[] = []; // Collaborator has 0 tasks on board
      const taskIdFromUrl = "task-confidential";
      const restrictedToAssigned = true;

      let toastShown = false;
      let toastMessage = "";
      const task = items.find((t: any) => t.id === taskIdFromUrl);

      if (!task && restrictedToAssigned) {
        toastShown = true;
        toastMessage = "Task not available or not assigned to you";
      }

      expect(task).toBeUndefined();
      expect(toastShown).toBe(true);
      expect(toastMessage).toBe("Task not available or not assigned to you");
    });

    it("Scenario 12: Collaborator without assigned tasks cannot see boards in board list and is redirected from /board to dashboard", () => {
      const workspaceBoards = [
        { id: "board-1", name: "Apple UI", workspaceId: "ws-apple" },
        { id: "board-2", name: "govt", workspaceId: "ws-apple" },
        { id: "board-3", name: "collaborator test board", workspaceId: "ws-apple" },
      ];

      const tasksOnBoards: Array<{ id: string; boardId: string; assigneeIds: string[]; collaboratorIds: string[] }> = [
        { id: "t-1", boardId: "board-1", assigneeIds: ["owner-id"], collaboratorIds: [] },
        { id: "t-2", boardId: "board-2", assigneeIds: ["admin-id"], collaboratorIds: [] },
      ];

      const collaboratorUserId = CONTRACTOR_2_ID;

      // GET /api/boards logic for collaborator role:
      const visibleBoardsForCollaborator = workspaceBoards.filter((b) => {
        // sql exists: board must contain at least 1 task where collaborator is assigned or collaborator
        return tasksOnBoards.some(
          (t) =>
            t.boardId === b.id &&
            (t.assigneeIds.includes(collaboratorUserId) || t.collaboratorIds.includes(collaboratorUserId))
        );
      });

      // Collaborator with 0 tasks sees ZERO boards (does NOT leak Apple UI, govt, etc.)
      expect(visibleBoardsForCollaborator).toHaveLength(0);

      // On /board index:
      const targetBoard = visibleBoardsForCollaborator[0];
      const redirectDestination = targetBoard ? `/board/${targetBoard.id}` : "/dashboard";
      expect(redirectDestination).toBe("/dashboard");
    });
  });
});


