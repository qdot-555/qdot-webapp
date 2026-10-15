import { describe, expect, it } from "vitest";
import {
  computeAllowedAudienceOptions,
  computeAllowedConversationAuthorIds,
  isConversationMessageVisible,
  visibleAuthorsByAudience,
  type ConversationViewerContext,
} from "@/lib/conversation/boundaries";

describe("Conversation Multi-Tier Boundaries Tests", () => {
  // Test User IDs
  const OWNER_ID = "11111111-1111-4111-a111-111111111111"; // Tier 1: Project Lead / Creator
  const ADMIN_ID = "22222222-2222-4222-a222-222222222222"; // Tier 1: Org Admin
  const CONTRACTOR_1_ID = "33333333-3333-4333-a333-333333333333"; // Tier 2: 3rd Party Contractor
  const CONTRACTOR_2_ID = "44444444-4444-4444-a444-444444444444"; // Tier 3: Ajay (invited by 3rd Party)
  const CONTRACTOR_3_ID = "55555555-5555-4555-a555-555555555555"; // Tier 4: Vijay (invited by Ajay)
  const CUSTOMER_USER_ID = "77777777-7777-4777-a777-777777777777"; // Tier 0: Customer

  const regularOrgMemberIds = new Set([OWNER_ID, ADMIN_ID]);
  const customerUserIds = [CUSTOMER_USER_ID];
  const taskCollaboratorUserIds = [CONTRACTOR_1_ID, CONTRACTOR_2_ID, CONTRACTOR_3_ID];

  // Inviter hierarchy map
  const inviterMap = new Map<string, string>([
    [CONTRACTOR_1_ID, OWNER_ID], // 3rd party invited by Owner
    [CONTRACTOR_2_ID, CONTRACTOR_1_ID], // Ajay invited by 3rd party
    [CONTRACTOR_3_ID, CONTRACTOR_2_ID], // Vijay invited by Ajay
  ]);

  describe("Customer (Tier 0) Conversation Boundary", () => {
    it("allows Customer to see only Project Leads / Org Members and fellow Customers", () => {
      const allowed = computeAllowedConversationAuthorIds({
        callerUserId: CUSTOMER_USER_ID,
        isCustomer: true,
        isCollaboratorRole: false,
        regularOrgMemberIds,
        inviterMap,
        taskCollaboratorUserIds,
        customerUserIds,
      });

      expect(allowed.has(CUSTOMER_USER_ID)).toBe(true);
      expect(allowed.has(OWNER_ID)).toBe(true);
      expect(allowed.has(ADMIN_ID)).toBe(true);

      // Contractors and sub-contractors are strictly hidden from Customer
      expect(allowed.has(CONTRACTOR_1_ID)).toBe(false);
      expect(allowed.has(CONTRACTOR_2_ID)).toBe(false);
      expect(allowed.has(CONTRACTOR_3_ID)).toBe(false);
    });
  });

  describe("Task Creator / Owner (Tier 1) Conversation Boundary", () => {
    it("allows Owner to see Org Members, Direct Collaborators (3rd Party), and Customer; hides Sub-collaborators (Ajay, Vijay)", () => {
      const allowed = computeAllowedConversationAuthorIds({
        callerUserId: OWNER_ID,
        isCustomer: false,
        isCollaboratorRole: false,
        regularOrgMemberIds,
        inviterMap,
        taskCollaboratorUserIds,
        customerUserIds,
      });

      expect(allowed.has(OWNER_ID)).toBe(true);
      expect(allowed.has(ADMIN_ID)).toBe(true);
      expect(allowed.has(CUSTOMER_USER_ID)).toBe(true);
      expect(allowed.has(CONTRACTOR_1_ID)).toBe(true);

      // Sub-collaborators (Ajay & Vijay) are strictly hidden from Tier 1 Owner
      expect(allowed.has(CONTRACTOR_2_ID)).toBe(false);
      expect(allowed.has(CONTRACTOR_3_ID)).toBe(false);
    });
  });

  describe("Direct Collaborator / 3rd Party (Tier 2) Conversation Boundary", () => {
    it("allows 3rd Party to see Delegators (Owner/Admin), Self, and Direct Sub-collaborators (Ajay); hides Customer & Deeper Sub-collaborators (Vijay)", () => {
      const allowed = computeAllowedConversationAuthorIds({
        callerUserId: CONTRACTOR_1_ID,
        isCustomer: false,
        isCollaboratorRole: true,
        isSubCollaborator: false,
        delegatorUserId: OWNER_ID,
        regularOrgMemberIds,
        inviterMap,
        taskCollaboratorUserIds,
        customerUserIds,
      });

      expect(allowed.has(CONTRACTOR_1_ID)).toBe(true);
      expect(allowed.has(OWNER_ID)).toBe(true);
      expect(allowed.has(ADMIN_ID)).toBe(true);
      expect(allowed.has(CONTRACTOR_2_ID)).toBe(true); // Ajay is visible to 3rd Party

      // Customer and deeper Vijay are hidden from Tier 2
      expect(allowed.has(CUSTOMER_USER_ID)).toBe(false);
      expect(allowed.has(CONTRACTOR_3_ID)).toBe(false);
    });
  });

  describe("Sub-collaborator / Ajay (Tier 3) Conversation Boundary", () => {
    it("allows Ajay to see Direct Delegator (3rd Party), Self, and Sub-collaborators invited by Ajay (Vijay); hides Root Owner and Customer", () => {
      const allowed = computeAllowedConversationAuthorIds({
        callerUserId: CONTRACTOR_2_ID,
        isCustomer: false,
        isCollaboratorRole: true,
        isSubCollaborator: true,
        delegatorUserId: CONTRACTOR_1_ID,
        regularOrgMemberIds,
        inviterMap,
        taskCollaboratorUserIds,
        customerUserIds,
      });

      expect(allowed.has(CONTRACTOR_2_ID)).toBe(true);
      expect(allowed.has(CONTRACTOR_1_ID)).toBe(true); // Direct delegator (3rd Party) is visible
      expect(allowed.has(CONTRACTOR_3_ID)).toBe(true); // Vijay (invited by Ajay) is visible

      // Root Owner, Org Admin, and Customer are strictly hidden from Tier 3 Ajay
      expect(allowed.has(OWNER_ID)).toBe(false);
      expect(allowed.has(ADMIN_ID)).toBe(false);
      expect(allowed.has(CUSTOMER_USER_ID)).toBe(false);
    });
  });

  describe("Sub-sub-collaborator / Vijay (Tier 4) Conversation Boundary", () => {
    it("allows Vijay to see Direct Delegator (Ajay) and Self; hides 3rd Party, Owner, and Customer", () => {
      const allowed = computeAllowedConversationAuthorIds({
        callerUserId: CONTRACTOR_3_ID,
        isCustomer: false,
        isCollaboratorRole: true,
        isSubCollaborator: true,
        delegatorUserId: CONTRACTOR_2_ID,
        regularOrgMemberIds,
        inviterMap,
        taskCollaboratorUserIds,
        customerUserIds,
      });

      expect(allowed.has(CONTRACTOR_3_ID)).toBe(true);
      expect(allowed.has(CONTRACTOR_2_ID)).toBe(true); // Direct delegator (Ajay) is visible

      // Upstream 3rd Party, Owner, Admin, and Customer are hidden from Tier 4
      expect(allowed.has(CONTRACTOR_1_ID)).toBe(false);
      expect(allowed.has(OWNER_ID)).toBe(false);
      expect(allowed.has(ADMIN_ID)).toBe(false);
      expect(allowed.has(CUSTOMER_USER_ID)).toBe(false);
    });
  });

  describe("Targeted Audience Message Visibility & Channel Isolation", () => {
    const baseParams = {
      regularOrgMemberIds,
      customerUserIds,
      inviterMap,
    };

    it("handles Customer Channel: Owner posts to customer, visible to Customer and Owner, hidden from 3rd Party and Ajay", () => {
      const msg = {
        authorUserId: OWNER_ID,
        targetAudience: "customer",
      };

      // Customer can see
      expect(
        isConversationMessageVisible({
          ...baseParams,
          viewerUserId: CUSTOMER_USER_ID,
          viewerIsCustomer: true,
          viewerIsCollaborator: false,
          message: msg,
        })
      ).toBe(true);

      // Org Admin can see
      expect(
        isConversationMessageVisible({
          ...baseParams,
          viewerUserId: ADMIN_ID,
          viewerIsCustomer: false,
          viewerIsCollaborator: false,
          message: msg,
        })
      ).toBe(true);

      // 3rd Party Contractor CANNOT see customer channel
      expect(
        isConversationMessageVisible({
          ...baseParams,
          viewerUserId: CONTRACTOR_1_ID,
          viewerIsCustomer: false,
          viewerIsCollaborator: true,
          viewerIsSubCollaborator: false,
          viewerDelegatorUserId: OWNER_ID,
          message: msg,
        })
      ).toBe(false);

      // Ajay CANNOT see customer channel
      expect(
        isConversationMessageVisible({
          ...baseParams,
          viewerUserId: CONTRACTOR_2_ID,
          viewerIsCustomer: false,
          viewerIsCollaborator: true,
          viewerIsSubCollaborator: true,
          viewerDelegatorUserId: CONTRACTOR_1_ID,
          message: msg,
        })
      ).toBe(false);
    });

    it("handles Internal Team: Owner posts internal message, visible to 3rd Party & Org Members, hidden from Customer", () => {
      const msg = {
        authorUserId: OWNER_ID,
        targetAudience: "internal",
      };

      // Customer CANNOT see internal messages
      expect(
        isConversationMessageVisible({
          ...baseParams,
          viewerUserId: CUSTOMER_USER_ID,
          viewerIsCustomer: true,
          viewerIsCollaborator: false,
          message: msg,
        })
      ).toBe(false);

      // Org Admin can see
      expect(
        isConversationMessageVisible({
          ...baseParams,
          viewerUserId: ADMIN_ID,
          viewerIsCustomer: false,
          viewerIsCollaborator: false,
          message: msg,
        })
      ).toBe(true);

      // 3rd Party (Direct Collaborator) can see
      expect(
        isConversationMessageVisible({
          ...baseParams,
          viewerUserId: CONTRACTOR_1_ID,
          viewerIsCustomer: false,
          viewerIsCollaborator: true,
          viewerIsSubCollaborator: false,
          viewerDelegatorUserId: OWNER_ID,
          message: msg,
        })
      ).toBe(true);
    });

    it("handles Upstream Target: 3rd Party posts 'To Project Lead' (upstream), visible to Owner, hidden from Ajay & Customer", () => {
      const msg = {
        authorUserId: CONTRACTOR_1_ID,
        targetAudience: "upstream",
      };

      // Author (3rd party) sees own message
      expect(
        isConversationMessageVisible({
          ...baseParams,
          viewerUserId: CONTRACTOR_1_ID,
          viewerIsCustomer: false,
          viewerIsCollaborator: true,
          message: msg,
        })
      ).toBe(true);

      // Owner (Project Lead) can see upstream message
      expect(
        isConversationMessageVisible({
          ...baseParams,
          viewerUserId: OWNER_ID,
          viewerIsCustomer: false,
          viewerIsCollaborator: false,
          message: msg,
        })
      ).toBe(true);

      // Ajay (Downstream) CANNOT see upstream message to Owner
      expect(
        isConversationMessageVisible({
          ...baseParams,
          viewerUserId: CONTRACTOR_2_ID,
          viewerIsCustomer: false,
          viewerIsCollaborator: true,
          viewerIsSubCollaborator: true,
          viewerDelegatorUserId: CONTRACTOR_1_ID,
          message: msg,
        })
      ).toBe(false);

      // Customer CANNOT see
      expect(
        isConversationMessageVisible({
          ...baseParams,
          viewerUserId: CUSTOMER_USER_ID,
          viewerIsCustomer: true,
          viewerIsCollaborator: false,
          message: msg,
        })
      ).toBe(false);
    });

    it("handles Downstream Target: 3rd Party posts 'To Sub-contractor' (downstream), visible to Ajay, hidden from Owner & Customer", () => {
      const msg = {
        authorUserId: CONTRACTOR_1_ID,
        targetAudience: "downstream",
      };

      // Ajay (invited by 3rd party) can see
      expect(
        isConversationMessageVisible({
          ...baseParams,
          viewerUserId: CONTRACTOR_2_ID,
          viewerIsCustomer: false,
          viewerIsCollaborator: true,
          viewerIsSubCollaborator: true,
          viewerDelegatorUserId: CONTRACTOR_1_ID,
          message: msg,
        })
      ).toBe(true);

      // Owner (Upstream) CANNOT see downstream message to Ajay
      expect(
        isConversationMessageVisible({
          ...baseParams,
          viewerUserId: OWNER_ID,
          viewerIsCustomer: false,
          viewerIsCollaborator: false,
          message: msg,
        })
      ).toBe(false);

      // Vijay (invited by Ajay, not 3rd party directly) CANNOT see
      expect(
        isConversationMessageVisible({
          ...baseParams,
          viewerUserId: CONTRACTOR_3_ID,
          viewerIsCustomer: false,
          viewerIsCollaborator: true,
          viewerIsSubCollaborator: true,
          viewerDelegatorUserId: CONTRACTOR_2_ID,
          message: msg,
        })
      ).toBe(false);
    });

    it("handles Ajay posting 'To Delegator' (upstream): visible to 3rd Party, hidden from Owner & Vijay", () => {
      const msg = {
        authorUserId: CONTRACTOR_2_ID,
        targetAudience: "upstream",
      };

      // 3rd Party (Delegator of Ajay) can see
      expect(
        isConversationMessageVisible({
          ...baseParams,
          viewerUserId: CONTRACTOR_1_ID,
          viewerIsCustomer: false,
          viewerIsCollaborator: true,
          viewerIsSubCollaborator: false,
          viewerDelegatorUserId: OWNER_ID,
          message: msg,
        })
      ).toBe(true);

      // Root Owner CANNOT see Ajay's message
      expect(
        isConversationMessageVisible({
          ...baseParams,
          viewerUserId: OWNER_ID,
          viewerIsCustomer: false,
          viewerIsCollaborator: false,
          message: msg,
        })
      ).toBe(false);

      // Vijay (downstream of Ajay) CANNOT see
      expect(
        isConversationMessageVisible({
          ...baseParams,
          viewerUserId: CONTRACTOR_3_ID,
          viewerIsCustomer: false,
          viewerIsCollaborator: true,
          viewerIsSubCollaborator: true,
          viewerDelegatorUserId: CONTRACTOR_2_ID,
          message: msg,
        })
      ).toBe(false);
    });
  });

  describe("Audience Options Calculation", () => {
    it("returns correct audience options for Customer", () => {
      const options = computeAllowedAudienceOptions({
        isCustomer: true,
        isCollaboratorRole: false,
      });
      expect(options.map((o) => o.value)).toEqual(["all", "customer"]);
    });

    it("returns correct audience options for Task Owner / Org Member", () => {
      const options = computeAllowedAudienceOptions({
        isCustomer: false,
        isCollaboratorRole: false,
      });
      expect(options.map((o) => o.value)).toEqual(["all", "internal", "customer", "downstream"]);
    });

    it("returns correct audience options for Direct Collaborator (3rd Party)", () => {
      const options = computeAllowedAudienceOptions({
        isCustomer: false,
        isCollaboratorRole: true,
        isSubCollaborator: false,
      });
      expect(options.map((o) => o.value)).toEqual(["all", "upstream", "downstream"]);
    });

    it("returns correct audience options for Sub-collaborator (Ajay)", () => {
      const options = computeAllowedAudienceOptions({
        isCustomer: false,
        isCollaboratorRole: true,
        isSubCollaborator: true,
      });
      expect(options.map((o) => o.value)).toEqual(["all", "upstream", "downstream"]);
    });
  });

  describe("visibleAuthorsByAudience (SQL Pre-Filtering Support)", () => {
    it("computes allowed authors for each audience category for Tier 1 Owner", () => {
      const ctx: ConversationViewerContext = {
        callerUserId: OWNER_ID,
        isCustomer: false,
        isCollaboratorRole: false,
        isSubCollaborator: false,
        delegatorUserId: null,
        regularOrgMemberIds,
        customerUserIds,
        inviterMap,
        allowedAuthorUserIds: new Set([OWNER_ID, ADMIN_ID, CUSTOMER_USER_ID, CONTRACTOR_1_ID]),
        audienceOptions: [],
      };

      const byAudience = visibleAuthorsByAudience(ctx);

      expect(byAudience.all).toContain(OWNER_ID);
      expect(byAudience.all).toContain(ADMIN_ID);
      expect(byAudience.all).toContain(CUSTOMER_USER_ID);
      expect(byAudience.all).toContain(CONTRACTOR_1_ID);
      expect(byAudience.all).not.toContain(CONTRACTOR_2_ID); // Ajay excluded from Owner's 'all' view

      expect(byAudience.customer).toContain(OWNER_ID);
      expect(byAudience.customer).toContain(CUSTOMER_USER_ID);

      expect(byAudience.internal).toContain(OWNER_ID);
      expect(byAudience.internal).toContain(ADMIN_ID);
    });

    it("ensures pagination with pre-filtering yields full pages rather than dropping after limit", () => {
      // Simulation of 10 messages total (6 hidden sub-collab messages, 4 visible messages)
      const allMessages = [
        { id: "m1", authorUserId: CONTRACTOR_2_ID, targetAudience: "all", body: "msg 1 (hidden)" },
        { id: "m2", authorUserId: CONTRACTOR_2_ID, targetAudience: "all", body: "msg 2 (hidden)" },
        { id: "m3", authorUserId: OWNER_ID, targetAudience: "all", body: "msg 3 (visible)" },
        { id: "m4", authorUserId: CONTRACTOR_2_ID, targetAudience: "all", body: "msg 4 (hidden)" },
        { id: "m5", authorUserId: CONTRACTOR_1_ID, targetAudience: "all", body: "msg 5 (visible)" },
        { id: "m6", authorUserId: CONTRACTOR_2_ID, targetAudience: "all", body: "msg 6 (hidden)" },
        { id: "m7", authorUserId: ADMIN_ID, targetAudience: "all", body: "msg 7 (visible)" },
        { id: "m8", authorUserId: CONTRACTOR_2_ID, targetAudience: "all", body: "msg 8 (hidden)" },
        { id: "m9", authorUserId: OWNER_ID, targetAudience: "all", body: "msg 9 (visible)" },
        { id: "m10", authorUserId: CONTRACTOR_2_ID, targetAudience: "all", body: "msg 10 (hidden)" },
      ];

      const ctx: ConversationViewerContext = {
        callerUserId: OWNER_ID,
        isCustomer: false,
        isCollaboratorRole: false,
        isSubCollaborator: false,
        delegatorUserId: null,
        regularOrgMemberIds,
        customerUserIds,
        inviterMap,
        allowedAuthorUserIds: new Set([OWNER_ID, ADMIN_ID, CUSTOMER_USER_ID, CONTRACTOR_1_ID]),
        audienceOptions: [],
      };

      const byAudience = visibleAuthorsByAudience(ctx);
      const allowedAllAuthors = new Set(byAudience.all);

      // In SQL, we query WHERE author IN (allowedAuthors) with LIMIT 3
      const sqlFiltered = allMessages.filter((m) => allowedAllAuthors.has(m.authorUserId));
      const limit = 3;
      const fetchLimit = limit + 1; // 4
      const sqlRows = sqlFiltered.slice(0, fetchLimit);

      const hasMore = sqlRows.length > limit;
      const page = hasMore ? sqlRows.slice(0, limit) : sqlRows;

      expect(page).toHaveLength(limit); // Exactly 3 visible messages on page
      expect(hasMore).toBe(true); // Correctly indicates more visible messages exist
      expect(page.map((m) => m.id)).toEqual(["m3", "m5", "m7"]);
    });
  });
});
