"use client";

/**
 * What the person looking at the catalogue is allowed to do with it.
 *
 * The server works this out from the org role and the allowlist
 * (`goodsServicesPermissions()`); this carries it down to the tabs so a row's
 * own menu can decide for itself, instead of every component in between passing
 * a flag it does not use.
 *
 * The default is full rights. That keeps a bare `<ItemsTab />` — in a test, or a
 * personal workspace with nobody to keep out — working as it always did, and the
 * page that has a real answer always supplies it.
 */

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { GoodsServicesPermissions } from "@/lib/marketplace/access";

const FULL: GoodsServicesPermissions = {
  view: true,
  edit: true,
  purge: true,
  manageAccess: false,
};

const PermissionsContext = createContext<GoodsServicesPermissions>(FULL);

export function PermissionsProvider({
  permissions,
  children,
}: {
  permissions?: Partial<GoodsServicesPermissions>;
  children: ReactNode;
}) {
  const value = useMemo(
    () => ({ ...FULL, ...permissions }),
    [permissions]
  );
  return (
    <PermissionsContext.Provider value={value}>{children}</PermissionsContext.Provider>
  );
}

export function usePermissions(): GoodsServicesPermissions {
  return useContext(PermissionsContext);
}

/** Shorthand for the common case: may this person change the catalogue? */
export function useCanEdit(): boolean {
  return useContext(PermissionsContext).edit;
}
