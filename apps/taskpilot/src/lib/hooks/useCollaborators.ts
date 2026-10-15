"use client";

import { useQuery } from "@tanstack/react-query";
import type { CollaboratorOption } from "@/components/collaborators/MultiCollaboratorPicker";

export const collaboratorKeys = {
  all: ["collaborators"] as const,
  list: (orgId: string | null | undefined) => [...collaboratorKeys.all, orgId] as const,
};

export function useCollaborators(
  orgId: string | null | undefined,
  options?: { enabled?: boolean }
) {
  const enabled = options?.enabled ?? true;

  return useQuery({
    queryKey: collaboratorKeys.list(orgId),
    queryFn: async (): Promise<CollaboratorOption[]> => {
      if (!orgId) return [];
      const res = await fetch(`/api/organizations/${orgId}/collaborators`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to fetch collaborators");
      }
      return data.collaborators || [];
    },
    enabled: Boolean(orgId) && enabled,
    staleTime: 60 * 1000,
  });
}
