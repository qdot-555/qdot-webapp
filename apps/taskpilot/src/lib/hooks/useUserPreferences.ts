/**
 * Hook for managing user preferences (credential manager layout, etc.)
 * Preferences are stored in DB and persist across sessions.
 */

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient, ApiError } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { API_ERRORS } from "@/lib/constants";
import type { NotificationPreferences } from "@/lib/notifications/categories";

// ============================================================================
// Types
// ============================================================================

/** Credential Manager preferences */
export interface CredentialManagerPreferences {
  nav_layout?: "sidebar" | "dropdown";
  view_mode?: "by_customer" | "by_type";
}

/** Product tour completion state */
export interface ProductTourPreferences {
  /** Per-tour completion map (tourId → true). */
  completed?: Record<string, boolean>;
  /** Global opt-out from auto-starting tours. */
  dismissed?: boolean;
  /** @deprecated Legacy linear tour flag — migrated to `completed` map. */
  dashboard_completed?: boolean;
}

export interface BoardHandoffPreferences {
  skipBoardIds?: string[];
}

export type AppThemePreference = "system" | "light" | "dark";

/** Which tasks this user shows the Collaboration section on (taskId → on). Off by default. */
export interface TaskCollaborationPreferences {
  enabled?: Record<string, boolean>;
}

/** Full preferences structure - extensible for future customizations */
export interface UserPreferences {
  credential_manager?: CredentialManagerPreferences;
  /** App IDs pinned as shortcuts in the navbar */
  app_shortcuts?: string[];
  product_tour?: ProductTourPreferences;
  board_handoff?: BoardHandoffPreferences;
  /** Color theme. Omit to follow OS / next-themes default. */
  theme?: AppThemePreference;
  /** Browser push categories and related notification prefs. */
  notifications?: NotificationPreferences;
  task_collaboration?: TaskCollaborationPreferences;
}

export interface PatchPreferencesInput {
  credential_manager?: Partial<CredentialManagerPreferences>;
  app_shortcuts?: string[];
  product_tour?: Partial<ProductTourPreferences>;
  board_handoff?: BoardHandoffPreferences;
  theme?: AppThemePreference;
  notifications?: NotificationPreferences;
  task_collaboration?: TaskCollaborationPreferences;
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
export function useUserPreferences(options?: {
  enabled?: boolean;
  retry?: boolean | number | ((failureCount: number, error: Error) => boolean);
}) {
  return useQuery({
    queryKey: userPreferencesKeys.all,
    queryFn: async () => {
      const data = await apiClient.get<{ preferences?: UserPreferences }>(
        API.PREFERENCES,
        API_ERRORS.PREFERENCES_LOAD
      );
      return (data?.preferences ?? {}) as UserPreferences;
    },
    staleTime: 1000 * 60 * 5, // 5 minutes
    enabled: options?.enabled ?? true,
    retry: options?.retry,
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
      const data = await apiClient.patch<{ preferences: UserPreferences }>(
        API.PREFERENCES,
        patch,
        API_ERRORS.PREFERENCES_UPDATE
      );
      return { preferences: data.preferences, silent };
    },
    onMutate: async (arg: MutateArg) => {
      const { patch } = normalizeMutateArg(arg);
      if (
        patch.app_shortcuts === undefined &&
        patch.product_tour === undefined &&
        patch.board_handoff === undefined &&
        patch.theme === undefined &&
        patch.notifications === undefined &&
        patch.task_collaboration === undefined
      ) {
        return undefined;
      }

      await queryClient.cancelQueries({ queryKey: userPreferencesKeys.all });

      const previous = queryClient.getQueryData<UserPreferences>(userPreferencesKeys.all);

      queryClient.setQueryData<UserPreferences>(userPreferencesKeys.all, (old) => ({
        ...(old ?? {}),
        ...(patch.theme !== undefined ? { theme: patch.theme } : {}),
        ...(patch.app_shortcuts !== undefined ? { app_shortcuts: patch.app_shortcuts } : {}),
        ...(patch.board_handoff !== undefined
          ? {
              board_handoff: {
                ...(old?.board_handoff ?? {}),
                ...patch.board_handoff,
              },
            }
          : {}),
        ...(patch.product_tour !== undefined
          ? {
              product_tour: {
                ...(old?.product_tour ?? {}),
                ...patch.product_tour,
                ...(patch.product_tour.completed
                  ? {
                      completed: {
                        ...(old?.product_tour?.completed ?? {}),
                        ...patch.product_tour.completed,
                      },
                    }
                  : {}),
              },
            }
          : {}),
        ...(patch.task_collaboration !== undefined
          ? {
              task_collaboration: {
                enabled: {
                  ...(old?.task_collaboration?.enabled ?? {}),
                  ...(patch.task_collaboration.enabled ?? {}),
                },
              },
            }
          : {}),
        ...(patch.notifications !== undefined
          ? {
              notifications: {
                ...(old?.notifications ?? {}),
                ...patch.notifications,
                browserPush: {
                  ...(old?.notifications?.browserPush ?? {}),
                  ...(patch.notifications.browserPush ?? {}),
                },
              },
            }
          : {}),
      }));

      return { previous };
    },
    onSuccess: ({ preferences, silent }) => {
      queryClient.setQueryData(userPreferencesKeys.all, preferences);
      if (!silent) toast.success("Preferences saved");
    },
    onError: (error: Error, arg, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(userPreferencesKeys.all, context.previous);
      }
      const { silent } = normalizeMutateArg(arg);
      if (
        silent &&
        error instanceof ApiError &&
        (error.status === 401 || error.status === 403)
      ) {
        return;
      }
      toast.error(error.message);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: userPreferencesKeys.all });
    },
  });
}
