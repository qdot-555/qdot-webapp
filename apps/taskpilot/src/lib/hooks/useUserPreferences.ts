/**
 * Hook for managing user preferences (credential manager layout, etc.)
 * Preferences are stored in DB and persist across sessions.
 */

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

// ============================================================================
// Types
// ============================================================================

/** Credential Manager preferences */
export interface CredentialManagerPreferences {
  nav_layout?: "sidebar" | "dropdown";
}

/** Full preferences structure - extensible for future customizations */
export interface UserPreferences {
  credential_manager?: CredentialManagerPreferences;
  /** App IDs pinned as shortcuts in the navbar */
  app_shortcuts?: string[];
}

export interface PatchPreferencesInput {
  credential_manager?: Partial<CredentialManagerPreferences>;
  app_shortcuts?: string[];
}

// ============================================================================
// Query Keys
// ============================================================================

export const userPreferencesKeys = {
  all: ["user-preferences"] as const,
};

// ============================================================================
// Hooks
// ============================================================================

/**
 * Fetch user preferences
 */
export function useUserPreferences() {
  return useQuery({
    queryKey: userPreferencesKeys.all,
    queryFn: async () => {
      const res = await fetch("/api/preferences");
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to fetch preferences");
      }
      const data = await res.json();
      return (data.preferences ?? {}) as UserPreferences;
    },
    staleTime: 1000 * 60 * 5, // 5 minutes
  });
}

export interface UpdatePreferencesOptions {
  /** When true, skip success toast (e.g. for shortcut toggles) */
  silent?: boolean;
}

type MutateArg = PatchPreferencesInput | ({ patch: PatchPreferencesInput } & UpdatePreferencesOptions);

function normalizeMutateArg(arg: MutateArg): { patch: PatchPreferencesInput; silent?: boolean } {
  if (arg && typeof arg === "object" && "patch" in arg && typeof (arg as { patch: unknown }).patch === "object") {
    const { patch, silent } = arg as { patch: PatchPreferencesInput; silent?: boolean };
    return { patch, silent };
  }
  return { patch: arg as PatchPreferencesInput };
}

/**
 * Update user preferences (merges with existing)
 * @param arg - Patch object, or { patch, silent } for silent updates
 */
export function useUpdateUserPreferences() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (arg: MutateArg) => {
      const { patch, silent } = normalizeMutateArg(arg);
      const res = await fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to update preferences");
      }
      const data = await res.json();
      return { preferences: data.preferences as UserPreferences, silent };
    },
    onMutate: async (arg: MutateArg) => {
      const { patch } = normalizeMutateArg(arg);
      if (patch.app_shortcuts === undefined) return undefined;

      await queryClient.cancelQueries({ queryKey: userPreferencesKeys.all });

      const previous = queryClient.getQueryData<UserPreferences>(userPreferencesKeys.all);

      queryClient.setQueryData<UserPreferences>(userPreferencesKeys.all, (old) => ({
        ...(old ?? {}),
        app_shortcuts: patch.app_shortcuts,
      }));

      return { previous };
    },
    onSuccess: ({ preferences, silent }) => {
      queryClient.setQueryData(userPreferencesKeys.all, preferences);
      if (!silent) toast.success("Preferences saved");
    },
    onError: (error: Error, _arg, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(userPreferencesKeys.all, context.previous);
      }
      toast.error(error.message);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: userPreferencesKeys.all });
    },
  });
}
