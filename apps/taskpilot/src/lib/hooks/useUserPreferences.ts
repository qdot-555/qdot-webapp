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
}

export interface PatchPreferencesInput {
  credential_manager?: Partial<CredentialManagerPreferences>;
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

/**
 * Update user preferences (merges with existing)
 */
export function useUpdateUserPreferences() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (patch: PatchPreferencesInput) => {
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
      return data.preferences as UserPreferences;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(userPreferencesKeys.all, data);
      toast.success("Preferences saved");
    },
    onError: (error: Error) => toast.error(error.message),
  });
}
