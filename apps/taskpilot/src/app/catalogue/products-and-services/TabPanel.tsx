"use client";

import type { ComponentType, ReactNode } from "react";

interface TabPanelProps {
  title: string;
  /** One line saying what the tab is for, so no tab needs a manual. */
  hint: string;
  /** The add form, kept in the header where it is the first thing reached. */
  action?: ReactNode;
  children: ReactNode;
}

/** The card every tab beside Items sits in, so the four of them match. */
export default function TabPanel({ title, hint, action, children }: TabPanelProps) {
  return (
    <section className="space-y-4 rounded-2xl border bg-card p-4 shadow-elevation-1 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold tracking-[-0.02em]">{title}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

interface TabEmptyProps {
  icon: ComponentType<{ className?: string }>;
  title: string;
  hint: string;
}

/** Nothing here yet, said the same way in every tab. */
export function TabEmpty({ icon: Icon, title, hint }: TabEmptyProps) {
  return (
    <div className="grid place-items-center rounded-xl border border-dashed bg-card/50 px-6 py-12 text-center">
      <span className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-muted text-muted-foreground">
        <Icon className="h-5 w-5" />
      </span>
      <p className="font-display text-base font-semibold">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{hint}</p>
    </div>
  );
}
