"use client";

import { Suspense } from "react";
import SettingsLayoutClient from "../SettingsLayoutClient";
import OrganizationSettingsScope, {
  OrganizationSettingsGate,
} from "@/components/settings/OrganizationSettingsScope";
import { Skeleton } from "@/components/ui/skeleton";

type HeaderProps = {
  userId: string;
  userName: string;
  userEmail: string;
  avatarUrl?: string | null;
};

/**
 * Client shell: scopes org settings via ?workspace= around the full layout
 * (sidebar + content) without switching the active workspace.
 */
export default function OrganizationSettingsShell({
  children,
  ...header
}: HeaderProps & { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <SettingsLayoutClient shell="organization" {...header}>
          <div className="space-y-4">
            <Skeleton className="h-10 w-64" />
            <Skeleton className="h-40 w-full" />
          </div>
        </SettingsLayoutClient>
      }
    >
      <OrganizationSettingsScope>
        <SettingsLayoutClient shell="organization" {...header}>
          <OrganizationSettingsGate>{children}</OrganizationSettingsGate>
        </SettingsLayoutClient>
      </OrganizationSettingsScope>
    </Suspense>
  );
}
