"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Building2 } from "lucide-react";
import { setApiWorkspaceOverride } from "@/lib/api-client";
import {
  APP_ROUTES,
  ORG_SETTINGS_WORKSPACE_PARAM,
  orgSettingsHref,
} from "@/lib/app-routes";
import { useWorkspaces, type Workspace } from "@/lib/hooks/useWorkspaces";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export type OrganizationSettingsScopeValue = {
  workspaceId: string;
  orgId: string;
  organizationName: string;
  role?: Workspace["role"];
  /** Preserve workspace scope on in-shell links. */
  hrefFor: (path: string) => string;
};

const OrganizationSettingsContext =
  createContext<OrganizationSettingsScopeValue | null>(null);

export function useOrganizationSettingsScope(): OrganizationSettingsScopeValue {
  const ctx = useContext(OrganizationSettingsContext);
  if (!ctx) {
    throw new Error(
      "useOrganizationSettingsScope must be used within OrganizationSettingsScope with a resolved organization"
    );
  }
  return ctx;
}

/** Soft read — null when scope is unresolved or outside the provider. */
export function useOrganizationSettingsScopeOptional(): OrganizationSettingsScopeValue | null {
  return useContext(OrganizationSettingsContext);
}

/**
 * Resolves which organization settings are being edited from `?workspace=`,
 * falling back to the active organization workspace. Does not switch the
 * user's active workspace.
 */
export default function OrganizationSettingsScope({
  children,
}: {
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { data, isLoading } = useWorkspaces();

  const workspaces = data?.workspaces ?? [];
  const activeWorkspaceId = data?.activeWorkspaceId;
  const queryWorkspaceId = searchParams.get(ORG_SETTINGS_WORKSPACE_PARAM);

  const scopedWorkspace = useMemo(() => {
    if (queryWorkspaceId) {
      return workspaces.find(
        (w) => w.id === queryWorkspaceId && w.type === "organization"
      );
    }
    const active = workspaces.find((w) => w.id === activeWorkspaceId);
    return active?.type === "organization" ? active : undefined;
  }, [workspaces, queryWorkspaceId, activeWorkspaceId]);

  // Keep ?workspace= on the URL so sidebar links and reloads stay scoped.
  useEffect(() => {
    if (isLoading || queryWorkspaceId || !scopedWorkspace) return;
    router.replace(orgSettingsHref(pathname, scopedWorkspace.id));
  }, [isLoading, queryWorkspaceId, scopedWorkspace, pathname, router]);

  useEffect(() => {
    const id = scopedWorkspace?.id ?? null;
    setApiWorkspaceOverride(id);
    return () => setApiWorkspaceOverride(null);
  }, [scopedWorkspace?.id]);

  const hrefFor = useCallback(
    (path: string) => orgSettingsHref(path, scopedWorkspace?.id),
    [scopedWorkspace?.id]
  );

  const value = useMemo<OrganizationSettingsScopeValue | null>(() => {
    if (!scopedWorkspace?.orgId) return null;
    return {
      workspaceId: scopedWorkspace.id,
      orgId: scopedWorkspace.orgId,
      organizationName: scopedWorkspace.name,
      role: scopedWorkspace.role,
      hrefFor,
    };
  }, [scopedWorkspace, hrefFor]);

  return (
    <OrganizationSettingsContext.Provider value={value}>
      {children}
    </OrganizationSettingsContext.Provider>
  );
}

/** Renders page content only once the settings organization is resolved. */
export function OrganizationSettingsGate({ children }: { children: ReactNode }) {
  const scope = useOrganizationSettingsScopeOptional();
  const searchParams = useSearchParams();
  const { isLoading } = useWorkspaces();
  const queryWorkspaceId = searchParams.get(ORG_SETTINGS_WORKSPACE_PARAM);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (!scope) {
    return (
      <Alert>
        <Building2 className="h-4 w-4" />
        <AlertDescription className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span>
            {queryWorkspaceId
              ? "You do not have access to that organization, or it no longer exists."
              : "Open settings from an organization in the workspace switcher, or switch to an organization workspace first."}
          </span>
          <Button size="sm" variant="outline" asChild>
            <Link href={APP_ROUTES.SETTINGS}>Personal Settings</Link>
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  return children;
}
