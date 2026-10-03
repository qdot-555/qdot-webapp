import { describe, expect, it } from "vitest";
import {
  canManageCollaborators,
  canViewAllTasks,
  type OrgMembershipRole,
} from "@/lib/auth/roles";
import { canWriteInWorkspace } from "@/lib/auth";
import { escapeHtml } from "@/lib/email";
import { validateTaskCollaboratorIds } from "@/lib/tasks/collaborators";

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

  describe("escapeHtml (Escalation Email Security)", () => {
    it("escapes special HTML and script injection characters", () => {
      const maliciousInput = '<script>alert("XSS")</script><a href="javascript:steal()">Click</a> & "quote" \'single\'';
      const escaped = escapeHtml(maliciousInput);

      expect(escaped).not.toContain("<script>");
      expect(escaped).not.toContain("</script>");
      expect(escaped).not.toContain("<a");
      expect(escaped).toContain("&lt;script&gt;");
      expect(escaped).toContain("&lt;/script&gt;");
      expect(escaped).toContain("&quot;quote&quot;");
      expect(escaped).toContain("&#039;single&#039;");
      expect(escaped).toContain("&amp;");
    });

    it("handles null, undefined, or empty values safely", () => {
      expect(escapeHtml("")).toBe("");
      expect(escapeHtml(null as unknown as string)).toBe("");
      expect(escapeHtml(undefined as unknown as string)).toBe("");
    });
  });
});
