export function canRemoveOrganizationMember(input: {
  actorUserId: string;
  actorRole: string | null;
  targetUserId: string;
  targetRole: string;
  invitedByUserId: string | null;
}): boolean {
  if (input.targetRole === "owner") return false;
  if (input.actorUserId === input.targetUserId) return true;

  const isActiveAdministrator =
    input.actorRole === "owner" || input.actorRole === "admin";
  const isActiveInviter =
    input.actorRole !== null &&
    input.targetRole === "collaborator" &&
    input.invitedByUserId === input.actorUserId;

  return isActiveAdministrator || isActiveInviter;
}
