import { describe, expect, it } from "vitest";
import {
  canManageCollaborators,
  canViewAllTasks,
  type OrgMembershipRole,
} from "@/lib/auth/roles";
import { canWriteInWorkspace } from "@/lib/auth";
import { escapeHtml } from "@/lib/email";
import { validateTaskCollaboratorIds, canInviteToTask } from "@/lib/tasks/collaborators";

describe("Collaborator Authorization & Role Matrix Tests", () => {
  describe("canManageCollaborators", () => {
    it("allows owner and admin to manage collaborators", () => {
      expect(canManageCollaborators("owner")).toBe(true);
      expect(canManageCollaborators("admin")).toBe(true);
    });

    it("forbids member, viewer, and collaborator from managing collaborators", () => {
      expect(canManageCollaborators("member")).toBe(false);
      expect(canManageCollaborators("viewer")).toBe(false);
      expect(canManageCollaborators("collaborator")).toBe(false);
      expect(canManageCollaborators(null as unknown as OrgMembershipRole)).toBe(false);
      expect(canManageCollaborators(undefined as unknown as OrgMembershipRole)).toBe(false);
    });
  });

  describe("canViewAllTasks & canWriteInWorkspace", () => {
    it("grants full view and write to owners and admins", () => {
      expect(canViewAllTasks("owner")).toBe(true);
      expect(canViewAllTasks("admin")).toBe(true);
      expect(canWriteInWorkspace("owner")).toBe(true);
      expect(canWriteInWorkspace("admin")).toBe(true);
    });

    it("restricts member, viewer, and collaborator roles", () => {
      expect(canViewAllTasks("member")).toBe(false);
      expect(canViewAllTasks("viewer")).toBe(false);
      expect(canViewAllTasks("collaborator")).toBe(false);

      expect(canWriteInWorkspace("member")).toBe(true);
      expect(canWriteInWorkspace("viewer")).toBe(false);
      expect(canWriteInWorkspace("collaborator" as any)).toBe(false);
    });
  });

  describe("validateTaskCollaboratorIds (Org Scoping)", () => {
    const ORG_A = "11111111-1111-4111-a111-111111111111";
    const USER_COLLAB_A = "33333333-3333-4333-a333-333333333333";
    const USER_COLLAB_B = "44444444-4444-4444-a444-444444444444";

    it("validates when collaborator belongs to the specified organization", async () => {
      const customDb = {
        select: () => ({
          from: () => ({
            where: () =>
              Promise.resolve([
                { userId: USER_COLLAB_A },
              ]),
          }),
        }),
      } as any;

      const err = await validateTaskCollaboratorIds(customDb, [USER_COLLAB_A], ORG_A);
      expect(err).toBeNull();
    });

    it("rejects when collaborator does not exist or is not a member of org", async () => {
      // First select (profiles) returns profile, second select (memberships) returns empty
      let callCount = 0;
      const customDb = {
        select: () => ({
          from: () => ({
            where: () => {
              callCount++;
              if (callCount === 1) {
                return Promise.resolve([{ userId: USER_COLLAB_B }]);
              }
              return Promise.resolve([]);
            },
          }),
        }),
      } as any;

      const err = await validateTaskCollaboratorIds(customDb, [USER_COLLAB_B], ORG_A);
      expect(err).not.toBeNull();
      expect(err).toContain("not members of this organization");
    });
  });

  describe("canManageOrgCollaborators & canInviteToTask Permission Matrix", () => {
    it("canManageOrgCollaborators allows only owner and admin", () => {
      expect(canManageCollaborators("owner")).toBe(true);
      expect(canManageCollaborators("admin")).toBe(true);
      expect(canManageCollaborators("member")).toBe(false);
      expect(canManageCollaborators("collaborator")).toBe(false);
      expect(canManageCollaborators("viewer")).toBe(false);
    });

    it("canInviteToTask allows owner and admin unconditionally", async () => {
      const mockDb = {} as any;
      expect(await canInviteToTask(mockDb, { taskId: "task-1", userId: "u1", role: "owner" })).toBe(true);
      expect(await canInviteToTask(mockDb, { taskId: "task-1", userId: "u1", role: "admin" })).toBe(true);
    });

    it("canInviteToTask strictly rejects viewer", async () => {
      const mockDb = {} as any;
      expect(await canInviteToTask(mockDb, { taskId: "task-1", userId: "u1", role: "viewer" })).toBe(false);
    });

    it("canInviteToTask allows member or collaborator only if they are on the task", async () => {
      const mockDbTrue = {
        select: () => ({
          from: () => ({
            where: () => ({
              limit: () => Promise.resolve([{ userId: "u1" }]),
            }),
          }),
        }),
      } as any;

      const mockDbFalse = {
        select: () => ({
          from: () => ({
            where: () => ({
              limit: () => Promise.resolve([]),
            }),
          }),
        }),
      } as any;

      expect(await canInviteToTask(mockDbTrue, { taskId: "task-1", userId: "u1", role: "member" })).toBe(true);
      expect(await canInviteToTask(mockDbFalse, { taskId: "task-1", userId: "u1", role: "member" })).toBe(false);

      expect(await canInviteToTask(mockDbTrue, { taskId: "task-1", userId: "u1", role: "collaborator" })).toBe(true);
      expect(await canInviteToTask(mockDbFalse, { taskId: "task-1", userId: "u1", role: "collaborator" })).toBe(false);
    });
  });

  describe("Collaborator Task PATCH Allowlist", () => {
    const COLLABORATOR_ALLOWED_FIELDS = new Set<string>([
      "columnId",
      "description",
      "descriptionAttachments",
      "collaboratorUserIds",
    ]);

    it("allows valid collaborator fields", () => {
      const payload = {
        columnId: "col-123",
        description: "Updated description",
        collaboratorUserIds: ["u-2"],
      };

      const forbidden = Object.entries(payload)
        .filter(([key, value]) => value !== undefined && !COLLABORATOR_ALLOWED_FIELDS.has(key))
        .map(([key]) => key);

      expect(forbidden).toHaveLength(0);
    });

    it("rejects forbidden fields like priority, customerIds: [], assigneeUserIds, title", () => {
      const invalidPayloads = [
        { priority: "urgent" },
        { customerIds: [] },
        { assigneeUserIds: ["u-99"] },
        { title: "New Title" },
        { dueDate: new Date() },
        { originalEstimateMinutes: 120 },
      ];

      for (const payload of invalidPayloads) {
        const forbidden = Object.entries(payload)
          .filter(([key, value]) => value !== undefined && !COLLABORATOR_ALLOWED_FIELDS.has(key))
          .map(([key]) => key);

        expect(forbidden.length).toBeGreaterThan(0);
      }
    });
  });

  describe("Cross-Org Delegation Link Consent Check", () => {
    const SOURCE_ORG = "11111111-1111-4111-a111-111111111111";
    const TARGET_ORG_A = "22222222-2222-4222-a222-222222222222";
    const TARGET_ORG_B = "33333333-3333-4333-a333-333333333333";

    it("identifies approved links and rejects pending or revoked links", () => {
      const links = [
        { sourceOrgId: SOURCE_ORG, targetOrgId: TARGET_ORG_A, status: "approved" },
        { sourceOrgId: SOURCE_ORG, targetOrgId: TARGET_ORG_B, status: "pending" },
      ];

      const approvedTargetOrgIds = new Set(
        links.filter((l) => l.status === "approved").map((l) => l.targetOrgId)
      );

      expect(approvedTargetOrgIds.has(TARGET_ORG_A)).toBe(true);
      expect(approvedTargetOrgIds.has(TARGET_ORG_B)).toBe(false);
    });
  });
});
